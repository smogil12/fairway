import { milesBetween, type Place } from "@/lib/geo";
import type { Offer, TimeWindow } from "@/lib/types";

const NEARBY_MILES = 25;
const MAX_COURSES = 6;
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

const PLAYER_RANGES: Record<string, [number, number]> = {
  Any: [1, 4],
  One: [1, 1],
  Two: [2, 2],
  Three: [3, 3],
  Four: [4, 4],
  OneToTwo: [1, 2],
  OneToThree: [1, 3],
  OneToFour: [1, 4],
  TwoToThree: [2, 3],
  TwoToFour: [2, 4],
  ThreeToFour: [3, 4],
  OneOrTwo: [1, 2],
  TwoOrFour: [2, 4],
};

type GolfNowCourse = {
  id: number;
  slug: string;
  name: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
};

const COURSES: GolfNowCourse[] = [
  {
    id: 16653,
    slug: "16653-boca-lago-country-club",
    name: "Boca Lago Country Club",
    city: "Boca Raton",
    region: "FL",
    lat: 26.355757,
    lng: -80.18243,
  },
  {
    id: 6887,
    slug: "6887-boca-dunes-executive-golf-course",
    name: "Boca Dunes Executive Golf Course",
    city: "Boca Raton",
    region: "FL",
    lat: 26.354513,
    lng: -80.197105,
  },
  {
    id: 664,
    slug: "664-lakeview-golf-club",
    name: "Lakeview Golf Club",
    city: "Delray Beach",
    region: "FL",
    lat: 26.443216,
    lng: -80.10707,
  },
  {
    id: 6726,
    slug: "6726-boca-delray-executive-golf-country-club",
    name: "Boca Delray Executive Golf & Country Club",
    city: "Delray Beach",
    region: "FL",
    lat: 26.457178,
    lng: -80.13477,
  },
  {
    id: 4478,
    slug: "4478-palm-aire-country-club-cypress",
    name: "Palm Aire Country Club Cypress",
    city: "Pompano Beach",
    region: "FL",
    lat: 26.233364,
    lng: -80.156845,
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
    id: 4416,
    slug: "4416-winston-trails-golf-club",
    name: "Winston Trails Golf Club",
    city: "Lake Worth Beach",
    region: "FL",
    lat: 26.580679,
    lng: -80.14108,
  },
  {
    id: 448,
    slug: "448-atlantis-country-club",
    name: "Atlantis Country Club",
    city: "Atlantis",
    region: "FL",
    lat: 26.600842,
    lng: -80.09895,
  },
];

type Money = { value?: number };

type TeeTimeRate = {
  holeCount?: number;
  teeTimeRateId?: number;
  playerRule?: string;
  rateName?: string;
  singlePlayerPrice?: {
    greensFees?: Money;
    transactionFeesTotal?: Money;
  };
};

type TeeTimeResult = {
  facility?: { name?: string };
  teeTimeRates?: TeeTimeRate[];
  playerRule?: string;
  time?: { formatted?: string; formattedTimeMeridian?: string };
  displayRate?: Money;
};

export type GolfNowResult = {
  name: "GolfNow";
  offers: Offer[];
  coursesSearched: number;
  note?: string;
};

function inWindow(startTime: string, window: TimeWindow) {
  const [from, to] = WINDOWS[window];
  if (window === "any") return startTime >= from && startTime <= to;
  return startTime >= from && startTime < to;
}

function fitsPlayers(rule: string | undefined, players: number) {
  if (!rule) return true;
  const range = PLAYER_RANGES[rule];
  if (!range) return true;
  return players >= range[0] && players <= range[1];
}

function to24(formatted: string, meridian: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(formatted);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2];
  if (meridian === "AM") {
    if (hour === 12) hour = 0;
  } else if (hour !== 12) {
    hour += 12;
  }
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

function golfNowDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const label = MONTHS[month - 1];
  if (!label || !year || !day) return date;
  return `${label} ${String(day).padStart(2, "0")} ${year}`;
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

function layoutName(rateName: string | undefined, facility: string) {
  const name = rateName?.trim() ?? "";
  if (!name || name.toLowerCase() === facility.toLowerCase() || /\s/.test(name)) return facility;
  if (/hole|deal|save|fee|cart|public|rack|special|member|pay/i.test(name)) return facility;
  return name;
}

function priceFor(rate: TeeTimeRate, displayRate: Money | undefined) {
  const greens = rate.singlePlayerPrice?.greensFees?.value;
  const fee = rate.singlePlayerPrice?.transactionFeesTotal?.value ?? 0;
  const base = typeof greens === "number" ? greens : displayRate?.value;
  if (typeof base !== "number" || !Number.isFinite(base)) return null;
  return Math.round((base + fee) * 100) / 100;
}

async function timesFor(
  course: GolfNowCourse,
  date: string,
  window: TimeWindow,
  players: number,
  distanceMiles: number | null,
) {
  const response = await fetch(
    "https://www.golfnow.com/api/tee-times/tee-time-search-results",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
        Origin: "https://www.golfnow.com",
        Referer: `https://www.golfnow.com/tee-times/facility/${course.slug}/search`,
      },
      body: JSON.stringify({
        pageSize: 30,
        teeTimeCount: 20,
        pageNumber: 0,
        date: golfNowDate(date),
        sortBy: "Date",
        sortByRollup: "Date.MinDate",
        sortDirection: 0,
        hotDealsOnly: false,
        golfPassPerksOnly: false,
        bestDealsOnly: false,
        promotedCampaignsOnly: false,
        priceMin: 0,
        priceMax: 10000,
        players: 0,
        timePeriod: "Any",
        timeMin: 10,
        timeMax: 42,
        holes: "Any",
        facilityType: "GolfCourse",
        latitude: course.lat,
        longitude: course.lng,
        radius: 10,
        facilityId: course.id,
        facilityIds: [],
        searchType: "Facility",
        view: "Grouping",
        excludeFeaturedFacilities: false,
        excludePrivateFacilities: false,
        rateType: "all",
        currentClientDate: new Date().toISOString(),
        trackmanOnly: false,
        fullSwingOnly: false,
        teeTimeId: 0,
        sortDisplay: "",
        location: course.name,
        offPlatformCourse: false,
        disableLocationChange: false,
        redirectOnSearch: false,
        exploreToggle: false,
        inventoryCategory: "courses",
        isTeeTimeSearchResultsPage: true,
        disableCourseView: true,
        disableMapView: true,
        disableViewChange: false,
        disableSearchResultActions: false,
      }),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw new Error(`${course.name}: tee sheet returned ${response.status}`);
  }
  const payload = (await response.json()) as { results?: TeeTimeResult[] };
  const offers: Offer[] = [];
  for (const item of payload.results ?? []) {
    const startTime = to24(
      item.time?.formatted ?? "",
      (item.time?.formattedTimeMeridian ?? "").toUpperCase(),
    );
    if (!startTime || !inWindow(startTime, window)) continue;
    const rate = item.teeTimeRates?.[0];
    if (!rate) continue;
    const rule = rate.playerRule || item.playerRule;
    if (!fitsPlayers(rule, players)) continue;
    const price = priceFor(rate, item.displayRate);
    if (price == null) continue;
    const courseName = layoutName(rate.rateName, course.name);
    offers.push({
      id: `golfnow-${course.id}-${date}-${startTime}-${courseName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      provider: "GolfNow",
      course: courseName,
      club: course.name,
      city: course.city,
      region: course.region,
      holes: rate.holeCount ?? null,
      startTime,
      price,
      currency: "USD",
      distanceMiles:
        distanceMiles == null ? null : Math.round(distanceMiles * 10) / 10,
      bookingUrl: `https://www.golfnow.com/tee-times/facility/${course.slug}/search#date=${date}`,
    });
  }
  return offers
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.price - b.price)
    .slice(0, MAX_TIMES_PER_COURSE);
}

export async function searchGolfNow(input: {
  date: string;
  window: TimeWindow;
  players: number;
  place: Place | null;
  query: string;
}): Promise<GolfNowResult> {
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
    name: "GolfNow",
    coursesSearched: chosen.length,
    note: notes.slice(0, 3).join("; "),
    offers: grouped.flat(),
  };
}
