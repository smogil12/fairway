import { milesBetween, type Place } from "@/lib/geo";
import type { Offer, TimeWindow } from "@/lib/types";

const NEARBY_MILES = 25;
const MAX_TIMES_PER_COURSE = 8;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const WINDOWS: Record<TimeWindow, [string, string]> = {
  any: ["00:00", "23:59"],
  morning: ["05:00", "11:00"],
  afternoon: ["11:00", "15:00"],
  twilight: ["15:00", "21:00"],
};

type ClubCourse = {
  view: string;
  courseId: number;
  name: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
};

const COURSES: ClubCourse[] = [
  {
    view: "ajedabab",
    courseId: 103391,
    name: "Boca Raton Golf & Racquet Club",
    city: "Boca Raton",
    region: "FL",
    lat: 26.4124113,
    lng: -80.1043462,
  },
  {
    view: "cjedabab",
    courseId: 103393,
    name: "Red Reef Golf Course",
    city: "Boca Raton",
    region: "FL",
    lat: 26.3593104,
    lng: -80.0696954,
  },
];

export type ClubCaddieResult = {
  name: "Club Caddie";
  offers: Offer[];
  coursesSearched: number;
  note?: string;
};

function inWindow(startTime: string, window: TimeWindow) {
  const [from, to] = WINDOWS[window];
  if (window === "any") return startTime >= from && startTime <= to;
  return startTime >= from && startTime < to;
}

function to24(formatted: string) {
  const match = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(formatted);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2];
  const meridian = match[3].toUpperCase();
  if (meridian === "AM") {
    if (hour === 12) hour = 0;
  } else if (hour !== 12) {
    hour += 12;
  }
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

function fitsPlayers(label: string, players: number) {
  const range = /(\d+)\s*-\s*(\d+)/.exec(label);
  if (!range) return true;
  return players >= Number(range[1]) && players <= Number(range[2]);
}

function usDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${month}/${day}/${year}`;
}

function nearbyCourses(place: Place | null, query: string) {
  if (place) {
    return COURSES.map((course) => ({
      course,
      distanceMiles: milesBetween(place, course),
    })).filter((entry) => entry.distanceMiles <= NEARBY_MILES);
  }
  const words = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
  return COURSES.filter((course) => {
    const haystack = `${course.name} ${course.city}`.toLowerCase();
    return words.some((word) => haystack.includes(word));
  }).map((course) => ({ course, distanceMiles: null as number | null }));
}

function parseSlots(html: string) {
  return html
    .split('class="card clearfix card-box-outer"')
    .slice(1)
    .map((block) => {
      const players = /golf-playercount">\s*([^<]+)/.exec(block)?.[1]?.trim() ?? "";
      const time = /tee-time-label">[\s\S]*?<\/span>\s*([^<]+)/.exec(block)?.[1]?.trim() ?? "";
      const price = /\$(\d+(?:\.\d{2})?)/.exec(block)?.[1];
      const holes = /(\d+)\s*Holes/i.exec(block)?.[1];
      return { players, time, price, holes };
    });
}

async function sessionId(view: string) {
  const response = await fetch(
    `https://apimanager-cc22.clubcaddie.com/webapi/view/${view}?SetSessionIdInLocalStorage=true`,
    {
      headers: { Accept: "text/html", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error(`Club Caddie session returned ${response.status}`);
  const id = response.headers.get("session-id");
  if (!id) throw new Error("Club Caddie did not start a booking session");
  return id;
}

async function timesFor(
  course: ClubCourse,
  date: string,
  window: TimeWindow,
  players: number,
  distanceMiles: number | null,
) {
  const interaction = await sessionId(course.view);
  const body = new URLSearchParams({
    date,
    player: String(players),
    holes: "any",
    fromtime: "0",
    totime: "23",
    minprice: "0",
    maxprice: "9999",
    ratetype: "any",
    HoleGroup: "front",
    CourseId: String(course.courseId),
    apikey: course.view,
    home_url: "webapi/view",
    Interaction: interaction,
  });
  const response = await fetch("https://apimanager-cc22.clubcaddie.com/webapi/TeeTimes", {
    method: "POST",
    headers: {
      Accept: "text/html",
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "User-Agent": USER_AGENT,
      "X-Requested-With": "XMLHttpRequest",
      Origin: "https://apimanager-cc22.clubcaddie.com",
      Referer: `https://apimanager-cc22.clubcaddie.com/webapi/view/${course.view}/slots`,
    },
    body,
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`${course.name}: tee sheet returned ${response.status}`);
  const html = await response.text();
  const offers: Offer[] = [];
  for (const slot of parseSlots(html)) {
    const startTime = to24(slot.time);
    if (!startTime || !inWindow(startTime, window)) continue;
    if (!fitsPlayers(slot.players, players)) continue;
    const price = slot.price == null ? null : Number(slot.price);
    if (price == null || !Number.isFinite(price)) continue;
    offers.push({
      id: `clubcaddie-${course.view}-${date}-${startTime}`,
      provider: "Club Caddie",
      course: course.name,
      club: course.name,
      city: course.city,
      region: course.region,
      holes: slot.holes == null ? null : Number(slot.holes),
      startTime,
      price,
      currency: "USD",
      distanceMiles: distanceMiles == null ? null : Math.round(distanceMiles * 10) / 10,
      bookingUrl: `https://apimanager-cc22.clubcaddie.com/webapi/view/${course.view}/slots?date=${encodeURIComponent(usDate(date))}&player=${players}&ratetype=any`,
    });
  }
  return offers
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.price - b.price)
    .slice(0, MAX_TIMES_PER_COURSE);
}

export async function searchClubCaddie(input: {
  date: string;
  window: TimeWindow;
  players: number;
  place: Place | null;
  query: string;
}): Promise<ClubCaddieResult> {
  const chosen = nearbyCourses(input.place, input.query);
  const notes: string[] = [];
  const grouped = await Promise.all(
    chosen.map(async (entry) => {
      try {
        const offers = await timesFor(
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
    name: "Club Caddie",
    coursesSearched: chosen.length,
    note: notes.slice(0, 3).join("; "),
    offers: grouped.flat(),
  };
}
