import { milesBetween, type Place } from "@/lib/geo";
import type { Offer, TimeWindow } from "@/lib/types";

const NEARBY_MILES = 50;
const MAX_COURSES = 6;
const MAX_TIMES_PER_COURSE = 8;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const WINDOWS: Record<TimeWindow, [string, string]> = {
  any: ["00:00", "23:59"],
  morning: ["05:00", "11:00"],
  afternoon: ["11:00", "15:00"],
  twilight: ["15:00", "21:00"],
};

type PublicCourse = {
  host: string;
  name: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
};

const COURSES: PublicCourse[] = [
  {
    host: "papago",
    name: "Papago Golf Course",
    city: "Phoenix",
    region: "AZ",
    lat: 33.45779,
    lng: -111.96028,
  },
  {
    host: "grayhawk",
    name: "Grayhawk Golf Club",
    city: "Scottsdale",
    region: "AZ",
    lat: 33.66426,
    lng: -111.90016,
  },
  {
    host: "wekopa",
    name: "We-Ko-Pa Golf Club",
    city: "Fort McDowell",
    region: "AZ",
    lat: 33.58803,
    lng: -111.6888,
  },
  {
    host: "angelpark",
    name: "Angel Park Golf Club",
    city: "Las Vegas",
    region: "NV",
    lat: 36.17365,
    lng: -115.28284,
  },
  {
    host: "desertpines",
    name: "Desert Pines Golf Club",
    city: "Las Vegas",
    region: "NV",
    lat: 36.17172,
    lng: -115.10198,
  },
  {
    host: "painteddesert",
    name: "Painted Desert Golf Club",
    city: "Las Vegas",
    region: "NV",
    lat: 36.25541,
    lng: -115.24956,
  },
  {
    host: "desertwillow",
    name: "Desert Willow Golf Resort",
    city: "Palm Desert",
    region: "CA",
    lat: 33.76657,
    lng: -116.36901,
  },
  {
    host: "pechanga",
    name: "Journey at Pechanga",
    city: "Temecula",
    region: "CA",
    lat: 33.4472,
    lng: -117.1094,
  },
];

export type Quick18Result = {
  name: "Quick18";
  offers: Offer[];
  coursesSearched: number;
  note?: string;
};

function inWindow(startTime: string, window: TimeWindow) {
  const [from, to] = WINDOWS[window];
  if (window === "any") return startTime >= from && startTime <= to;
  return startTime >= from && startTime < to;
}

function decode(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function text(html: string) {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function to24(clock: string, ampm: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2];
  if (ampm === "AM") {
    if (hour === 12) hour = 0;
  } else if (hour !== 12) {
    hour += 12;
  }
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

function fitsPlayers(label: string, players: number) {
  const numbers = [...label.matchAll(/\d+/g)].map((match) => Number(match[0]));
  if (numbers.length === 0) return true;
  if (/\bto\b/i.test(label) && numbers.length >= 2) {
    return players >= numbers[0] && players <= numbers[1];
  }
  return numbers.includes(players);
}

function holesFrom(label: string) {
  if (/\b9\b/.test(label) && /hole/i.test(label)) return 9;
  if (/\b18\b/.test(label) || /riding|walking|public/i.test(label)) return 18;
  return 18;
}

function nearbyCourses(place: Place | null, query: string) {
  if (place) {
    return COURSES.map((course) => ({
      course,
      distanceMiles: milesBetween(place, course),
    }))
      .filter((entry) => entry.distanceMiles <= NEARBY_MILES)
      .sort((a, b) => a.distanceMiles - b.distanceMiles)
      .slice(0, MAX_COURSES);
  }

  const words = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
  return COURSES.filter((course) => {
    const haystack = `${course.name} ${course.city} ${course.region}`.toLowerCase();
    return words.some((word) => haystack.includes(word));
  })
    .slice(0, MAX_COURSES)
    .map((course) => ({ course, distanceMiles: null as number | null }));
}

function offersFromSheet(
  html: string,
  course: PublicCourse,
  date: string,
  window: TimeWindow,
  players: number,
  distanceMiles: number | null,
) {
  const table = /<table class="matrixTable"[\s\S]*?<\/table>/i.exec(html)?.[0];
  if (!table) return [];
  const header = /<thead>[\s\S]*?<\/thead>/i.exec(table)?.[0] ?? "";
  const rateHeaders = [...header.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)]
    .map((match) => text(match[1]))
    .filter((label) => !/tee time|course|players/i.test(label));
  const body = /<tbody>[\s\S]*?<\/tbody>/i.exec(table)?.[0] ?? "";
  const offers: Offer[] = [];

  for (const match of body.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
    const row = match[1];
    const time = /class="mtrxTeeTimes"[^>]*>\s*(\d{1,2}:\d{2})\s*<div class="be_tee_time_ampm">\s*(AM|PM)/i.exec(
      row,
    );
    if (!time) continue;
    const startTime = to24(time[1], time[2].toUpperCase());
    if (!startTime || !inWindow(startTime, window)) continue;

    const playersLabel = text(
      /class="matrixPlayers"[^>]*>([\s\S]*?)<\/td>/i.exec(row)?.[1] ?? "",
    );
    if (playersLabel && !fitsPlayers(playersLabel, players)) continue;

    const courseName =
      text(/class="mtrxCourse"[^>]*>([\s\S]*?)<\/td>/i.exec(row)?.[1] ?? "") ||
      course.name;

    const cells = [...row.matchAll(/<td[^>]*class="[^"]*matrixsched[^"]*"[^>]*>([\s\S]*?)<\/td>/gi)];
    let best: { price: number; href: string; holes: number } | null = null;
    cells.forEach((cell, index) => {
      const markup = cell[1];
      if (/not available/i.test(markup)) return;
      const price = Number(
        /class="mtrxPrice"[^>]*>\s*\$(\d+(?:\.\d+)?)/i.exec(markup)?.[1],
      );
      const href = /href="([^"]+)"/i.exec(markup)?.[1];
      if (!Number.isFinite(price) || !href) return;
      const holes = holesFrom(rateHeaders[index] ?? "");
      if (!best || price < best.price) best = { price, href, holes };
    });
    if (!best) continue;

    const chosen = best as { price: number; href: string; holes: number };
    offers.push({
      id: `quick18-${course.host}-${date}-${startTime}-${courseName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      provider: "Quick18",
      course: courseName,
      club: course.name,
      city: course.city,
      region: course.region,
      holes: chosen.holes,
      startTime,
      price: chosen.price,
      currency: "USD",
      distanceMiles:
        distanceMiles == null ? null : Math.round(distanceMiles * 10) / 10,
      bookingUrl: new URL(
        decode(chosen.href),
        `https://${course.host}.quick18.com`,
      ).toString(),
    });
  }

  return offers
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.price - b.price)
    .slice(0, MAX_TIMES_PER_COURSE);
}

async function sheetFor(course: PublicCourse, date: string) {
  const teedate = date.replaceAll("-", "");
  const response = await fetch(
    `https://${course.host}.quick18.com/teetimes/searchmatrix?teedate=${teedate}`,
    {
      headers: {
        Accept: "text/html",
        "User-Agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw new Error(`${course.name}: tee sheet returned ${response.status}`);
  }
  const html = await response.text();
  if (!html.includes('id="be_coursename"')) {
    throw new Error(`${course.name}: tee sheet was not published`);
  }
  return html;
}

export async function searchQuick18(input: {
  date: string;
  window: TimeWindow;
  players: number;
  place: Place | null;
  query: string;
}): Promise<Quick18Result> {
  const chosen = nearbyCourses(input.place, input.query);
  const notes: string[] = [];
  const grouped = await Promise.all(
    chosen.map(async (entry) => {
      try {
        const html = await sheetFor(entry.course, input.date);
        const offers = offersFromSheet(
          html,
          entry.course,
          input.date,
          input.window,
          input.players,
          entry.distanceMiles,
        );
        if (offers.length === 0) notes.push(`${entry.course.name}: no open times`);
        return offers;
      } catch (error) {
        notes.push(
          error instanceof Error ? error.message : `${entry.course.name}: tee sheet failed`,
        );
        return [];
      }
    }),
  );

  return {
    name: "Quick18",
    coursesSearched: chosen.length,
    note: notes.slice(0, 3).join("; "),
    offers: grouped.flat(),
  };
}
