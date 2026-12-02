import { milesBetween, type Place } from "@/lib/geo";
import type { Offer, TimeWindow } from "@/lib/types";

const NEARBY_MILES = 25;
const MAX_COURSES = 8;
const MAX_TIMES_PER_COURSE = 6;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const WINDOWS: Record<TimeWindow, [string, string]> = {
  any: ["00:00", "23:59"],
  morning: ["05:00", "11:00"],
  afternoon: ["11:00", "15:00"],
  twilight: ["15:00", "21:00"],
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type TeeOffCourse = {
  id: number;
  slug: string;
  name: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
};

// Outdoor courses from TeeOff's Boca Raton market. Simulators are left out.
const COURSES: TeeOffCourse[] = [
  {
    id: 6887,
    slug: "6887-boca-dunes-executive-golf-course",
    name: "Boca Dunes Executive Golf Course",
    city: "Boca Raton",
    region: "FL",
    lat: 26.3545132,
    lng: -80.1971054,
  },
  {
    id: 664,
    slug: "664-lakeview-golf-club",
    name: "Lakeview Golf Club",
    city: "Delray Beach",
    region: "FL",
    lat: 26.4432163,
    lng: -80.10707,
  },
  {
    id: 6726,
    slug: "6726-boca-delray-executive-golf-country-club",
    name: "Boca Delray Executive Golf & Country Club",
    city: "Delray Beach",
    region: "FL",
    lat: 26.4571781,
    lng: -80.13477,
  },
  {
    id: 4479,
    slug: "4479-palms-at-palm-aire",
    name: "Palms at Palm Aire",
    city: "Pompano Beach",
    region: "FL",
    lat: 26.2333641,
    lng: -80.1568451,
  },
  {
    id: 4478,
    slug: "4478-palm-aire-country-club-cypress",
    name: "Palm Aire Country Club Cypress",
    city: "Pompano Beach",
    region: "FL",
    lat: 26.2333641,
    lng: -80.1568451,
  },
  {
    id: 4476,
    slug: "4476-palm-aire-country-club-oaks",
    name: "Palm Aire Country Club - Oaks",
    city: "Pompano Beach",
    region: "FL",
    lat: 26.2235222,
    lng: -80.15743,
  },
  {
    id: 4572,
    slug: "4572-the-country-club-of-coral-springs",
    name: "The Country Club of Coral Springs",
    city: "Coral Springs",
    region: "FL",
    lat: 26.2705975,
    lng: -80.2706451,
  },
  {
    id: 6838,
    slug: "6838-westchester-country-club",
    name: "Westchester Country Club",
    city: "Boynton Beach",
    region: "FL",
    lat: 26.52585,
    lng: -80.1749,
  },
  {
    id: 6786,
    slug: "6786-eagle-trace-golf-club",
    name: "Eagle Trace Golf Club",
    city: "Coral Springs",
    region: "FL",
    lat: 26.2446175,
    lng: -80.29356,
  },
  {
    id: 3630,
    slug: "3630-woodmont-country-club",
    name: "Woodmont Country Club",
    city: "Fort Lauderdale",
    region: "FL",
    lat: 26.2227879,
    lng: -80.25924,
  },
  {
    id: 5744,
    slug: "5744-colony-west-golf-club-glades-course",
    name: "Colony West Golf Club - Glades Course",
    city: "Fort Lauderdale",
    region: "FL",
    lat: 26.207016,
    lng: -80.26587,
  },
  {
    id: 2852,
    slug: "2852-colony-west-golf-club-champ-course",
    name: "Colony West Golf Club - Champ Course",
    city: "Tamarac",
    region: "FL",
    lat: 26.2055588,
    lng: -80.2683,
  },
  {
    id: 3495,
    slug: "3495-atlantic-national-golf-club",
    name: "Atlantic National Golf Club",
    city: "Lake Worth Beach",
    region: "FL",
    lat: 26.5881824,
    lng: -80.17704,
  },
  {
    id: 4416,
    slug: "4416-winston-trails-golf-club",
    name: "Winston Trails Golf Club",
    city: "Lake Worth Beach",
    region: "FL",
    lat: 26.5806789,
    lng: -80.14108,
  },
  {
    id: 448,
    slug: "448-atlantis-country-club",
    name: "Atlantis Country Club",
    city: "Atlantis",
    region: "FL",
    lat: 26.6008415,
    lng: -80.09895,
  },
  {
    id: 6442,
    slug: "6442-the-bridges-at-springtree-golf-club",
    name: "The Bridges at Springtree Golf Club",
    city: "Fort Lauderdale",
    region: "FL",
    lat: 26.1707973,
    lng: -80.2563,
  },
  {
    id: 9857,
    slug: "9857-city-of-lauderhill-golf-course",
    name: "City of Lauderhill Golf Course",
    city: "Fort Lauderdale",
    region: "FL",
    lat: 26.14813,
    lng: -80.22706,
  },
  {
    id: 4087,
    slug: "4087-poinciana-golf-club",
    name: "Poinciana Golf Club",
    city: "Lake Worth Beach",
    region: "FL",
    lat: 26.6249256,
    lng: -80.1532,
  },
  {
    id: 4442,
    slug: "4442-lake-worth-beach-golf-club",
    name: "Lake Worth Beach Golf Club",
    city: "Lake Worth Beach",
    region: "FL",
    lat: 26.62135,
    lng: -80.0573959,
  },
];

type Money = { value?: number };

type TeeTimeRate = {
  holeCount?: number;
  playerRule?: number | string;
  rateName?: string;
  singlePlayerPrice?: {
    greensFees?: Money;
    transactionFeesTotal?: Money;
  };
};

type TeeTimeResult = {
  teeTimeRates?: TeeTimeRate[];
  playerRule?: number | string;
  formattedTime?: string;
  formattedTimeMeridian?: string;
};

type TeeSheet = {
  token: string;
  cookie: string;
};

export type TeeOffResult = {
  name: "TeeOff";
  offers: Offer[];
  coursesSearched: number;
  note?: string;
};

function inWindow(startTime: string, window: TimeWindow) {
  const [from, to] = WINDOWS[window];
  if (window === "any") return startTime >= from && startTime <= to;
  return startTime >= from && startTime < to;
}

function fitsPlayers(rule: number | string | undefined, players: number) {
  if (typeof rule === "number" && rule > 0) {
    const bit = 1 << (players - 1);
    return (rule & bit) !== 0;
  }
  return true;
}

function to24(formatted: string, suffix?: string) {
  const clock = suffix && !/AM|PM/i.test(formatted) ? `${formatted} ${suffix}` : formatted;
  const match = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(clock);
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

function teeOffDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const label = MONTHS[month - 1];
  if (!label || !year || !day) return date;
  return `${label} ${String(day).padStart(2, "0")} ${year}`;
}

function layoutName(rateName: string | undefined, facility: string) {
  const name = rateName?.trim() ?? "";
  if (!name || name.toLowerCase() === facility.toLowerCase() || /\s/.test(name)) return facility;
  if (/hole|deal|save|fee|cart|public|rack|special|member|pay/i.test(name)) return facility;
  return name;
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
    const haystack = `${course.name} ${course.city}`.toLowerCase();
    return words.some((word) => haystack.includes(word));
  })
    .slice(0, MAX_COURSES)
    .map((course) => ({ course, distanceMiles: null as number | null }));
}

function cookieHeader(response: Response) {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""];
  return cookies
    .map((cookie) => cookie.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

async function openSheet(): Promise<TeeSheet> {
  const response = await fetch(
    "https://www.teeoff.com/tee-times/golf-courses-near-boca-raton-fl/search",
    {
      headers: { Accept: "text/html", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error(`TeeOff search page returned ${response.status}`);
  const html = await response.text();
  const token = /__RequestVerificationToken" type="hidden" value="([^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error("TeeOff did not share a search token");
  return { token, cookie: cookieHeader(response) };
}

async function timesFor(
  course: TeeOffCourse,
  sheet: TeeSheet,
  date: string,
  window: TimeWindow,
  players: number,
  distanceMiles: number | null,
) {
  const response = await fetch("https://www.teeoff.com/api/tee-times/tee-time-results", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json; charset=utf-8",
      "User-Agent": USER_AGENT,
      Origin: "https://www.teeoff.com",
      Referer: "https://www.teeoff.com/tee-times/golf-courses-near-boca-raton-fl/search",
      __RequestVerificationToken: sheet.token,
      Cookie: sheet.cookie,
    },
    body: JSON.stringify({
      SearchType: 1,
      FacilityId: course.id,
      Latitude: course.lat,
      Longitude: course.lng,
      Date: teeOffDate(date),
      Players: 0,
      Holes: 3,
      TimeMin: 10,
      TimeMax: 42,
      PriceMin: 0,
      PriceMax: 10000,
      RateType: "all",
      PageNumber: 0,
      View: "Grouping",
      SortBy: "Date",
      SortDirection: 0,
      HotDealsOnly: false,
      CurrentClientDate: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`${course.name}: tee sheet returned ${response.status}`);
  const payload = (await response.json()) as {
    ttResults?: { teeTimes?: TeeTimeResult[] };
  };
  const offers: Offer[] = [];
  for (const item of payload.ttResults?.teeTimes ?? []) {
    const startTime = to24(item.formattedTime ?? "", item.formattedTimeMeridian);
    if (!startTime || !inWindow(startTime, window)) continue;
    const rate = item.teeTimeRates?.[0];
    if (!rate) continue;
    if (!fitsPlayers(rate.playerRule ?? item.playerRule, players)) continue;
    const greens = rate.singlePlayerPrice?.greensFees?.value;
    const fee = rate.singlePlayerPrice?.transactionFeesTotal?.value ?? 0;
    if (typeof greens !== "number" || !Number.isFinite(greens)) continue;
    const price = Math.round((greens + fee) * 100) / 100;
    const courseName = layoutName(rate.rateName, course.name);
    offers.push({
      id: `teeoff-${course.id}-${date}-${startTime}-${courseName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      provider: "TeeOff",
      course: courseName,
      club: course.name,
      city: course.city,
      region: course.region,
      holes: rate.holeCount ?? null,
      startTime,
      price,
      currency: "USD",
      distanceMiles: distanceMiles == null ? null : Math.round(distanceMiles * 10) / 10,
      bookingUrl: `https://www.teeoff.com/tee-times/facility/${course.slug}/search#date=${date}`,
    });
  }
  return offers
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.price - b.price)
    .slice(0, MAX_TIMES_PER_COURSE);
}

export async function searchTeeOff(input: {
  date: string;
  window: TimeWindow;
  players: number;
  place: Place | null;
  query: string;
}): Promise<TeeOffResult> {
  const chosen = nearbyCourses(input.place, input.query);
  if (chosen.length === 0) {
    return { name: "TeeOff", offers: [], coursesSearched: 0 };
  }
  const sheet = await openSheet();
  const notes: string[] = [];
  const grouped = await Promise.all(
    chosen.map(async (entry) => {
      try {
        const offers = await timesFor(
          entry.course,
          sheet,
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
    name: "TeeOff",
    coursesSearched: chosen.length,
    note: notes.slice(0, 3).join("; "),
    offers: grouped.flat(),
  };
}
