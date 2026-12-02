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

type ForeUpCourse = {
  courseId: number;
  scheduleId: number;
  bookingClass: number;
  name: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
};

// Palm Beach County public courses whose tee sheets are the ForeUp booking widget.
const COURSES: ForeUpCourse[] = [
  {
    courseId: 21262,
    scheduleId: 7481,
    bookingClass: 94,
    name: "Osprey Point Golf Course",
    city: "Boca Raton",
    region: "FL",
    lat: 26.3708304,
    lng: -80.24387,
  },
  {
    courseId: 21261,
    scheduleId: 7476,
    bookingClass: 94,
    name: "Southwinds Golf Course",
    city: "Boca Raton",
    region: "FL",
    lat: 26.3872855,
    lng: -80.1917082,
  },
  {
    courseId: 21263,
    scheduleId: 7480,
    bookingClass: 94,
    name: "Okeeheelee Golf Course",
    city: "West Palm Beach",
    region: "FL",
    lat: 26.6591922,
    lng: -80.1561524,
  },
  {
    courseId: 21265,
    scheduleId: 7483,
    bookingClass: 94,
    name: "Park Ridge Golf Course",
    city: "Lake Worth",
    region: "FL",
    lat: 26.5974976,
    lng: -80.1935914,
  },
];

type ForeUpSlot = {
  time?: string;
  course_name?: string;
  teesheet_side_name?: string;
  holes?: number;
  available_spots?: number;
  available_spots_9?: number;
  available_spots_18?: number;
  minimum_players?: number;
  maximum_players_per_booking?: number;
  allowed_group_sizes?: string[];
  green_fee?: number | string;
  cart_fee?: number | string;
};

export type ForeUpResult = {
  name: "ForeUp";
  offers: Offer[];
  coursesSearched: number;
  note?: string;
};

function inWindow(startTime: string, window: TimeWindow) {
  const [from, to] = WINDOWS[window];
  if (window === "any") return startTime >= from && startTime <= to;
  return startTime >= from && startTime < to;
}

function foreupDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${month}-${day}-${year}`;
}

function money(value: number | string | undefined) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function fitsPlayers(slot: ForeUpSlot, players: number) {
  const min = slot.minimum_players ?? 1;
  const max = slot.maximum_players_per_booking ?? 4;
  if (players < min || players > max) return false;
  if (slot.allowed_group_sizes?.length && !slot.allowed_group_sizes.includes(String(players))) {
    return false;
  }
  const spots =
    slot.holes === 9
      ? (slot.available_spots_9 ?? slot.available_spots)
      : slot.holes === 18
        ? (slot.available_spots_18 ?? slot.available_spots)
        : slot.available_spots;
  return typeof spots === "number" && spots >= players;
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

async function timesFor(
  course: ForeUpCourse,
  date: string,
  window: TimeWindow,
  players: number,
  distanceMiles: number | null,
) {
  const params = new URLSearchParams({
    time: "all",
    date: foreupDate(date),
    holes: "all",
    players: "0",
    booking_class: String(course.bookingClass),
    schedule_id: String(course.scheduleId),
    specials_only: "0",
  });
  const response = await fetch(
    `https://foreupsoftware.com/index.php/api/booking/times?${params}`,
    {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        Referer: `https://foreupsoftware.com/index.php/booking/${course.courseId}/${course.scheduleId}`,
      },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error(`${course.name}: tee sheet returned ${response.status}`);
  const payload = (await response.json()) as ForeUpSlot[];
  if (!Array.isArray(payload)) throw new Error(`${course.name}: tee sheet was empty`);
  const offers: Offer[] = [];
  for (const slot of payload) {
    const startTime = /^\d{4}-\d{2}-\d{2} (\d{2}:\d{2})$/.exec(slot.time ?? "")?.[1];
    if (!startTime || !inWindow(startTime, window)) continue;
    if (!fitsPlayers(slot, players)) continue;
    const price = Math.round((money(slot.green_fee) + money(slot.cart_fee)) * 100) / 100;
    if (price <= 0) continue;
    const side = slot.teesheet_side_name?.trim();
    const courseName = side ? `${course.name} (${side})` : course.name;
    offers.push({
      id: `foreup-${course.courseId}-${date}-${startTime}-${(side ?? "course").toLowerCase()}`,
      provider: "ForeUp",
      course: courseName,
      club: course.name,
      city: course.city,
      region: course.region,
      holes: typeof slot.holes === "number" ? slot.holes : null,
      startTime,
      price,
      currency: "USD",
      distanceMiles: distanceMiles == null ? null : Math.round(distanceMiles * 10) / 10,
      bookingUrl: `https://foreupsoftware.com/index.php/booking/${course.courseId}/${course.scheduleId}#/teetimes`,
    });
  }
  return offers
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.price - b.price)
    .slice(0, MAX_TIMES_PER_COURSE);
}

export async function searchForeUp(input: {
  date: string;
  window: TimeWindow;
  players: number;
  place: Place | null;
  query: string;
}): Promise<ForeUpResult> {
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
    name: "ForeUp",
    coursesSearched: chosen.length,
    note: notes.slice(0, 3).join("; "),
    offers: grouped.flat(),
  };
}
