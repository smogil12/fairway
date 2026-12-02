import { milesBetween, type Place } from "@/lib/geo";
import type { Offer, TimeWindow } from "@/lib/types";

const BASE = "https://www.chronogolf.com";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const NEARBY_MILES = 45;
const MAX_CLUBS = 6;
const MAX_TIMES_PER_CLUB = 8;

const WINDOWS: Record<TimeWindow, [string, string]> = {
  any: ["00:00", "23:59"],
  morning: ["05:00", "11:00"],
  afternoon: ["11:00", "15:00"],
  twilight: ["15:00", "21:00"],
};

type ClubSummary = {
  id: number;
  name: string;
  city: string;
  slug: string;
  online_booking_enabled?: boolean;
  courses_holes?: number[];
  location?: { lat: number; lon: number };
  province?: { name?: string; code?: string };
  currency?: { code?: string };
  settings?: { default_affiliation_type_id?: string | number };
};

type Course = {
  id: number;
  name: string;
  holes: number;
  club_id: number;
};

type GreenFee = {
  price?: number;
  green_fee?: number;
  subtotal?: number;
};

type TeeTime = {
  id: number;
  course_id: number;
  start_time: string;
  date: string;
  out_of_capacity?: boolean;
  frozen?: boolean;
  green_fees?: GreenFee[];
};

export type ProviderResult = {
  name: "Chronogolf";
  offers: Offer[];
  clubsSearched: number;
  note?: string;
};

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      Referer: "https://www.chronogolf.com/",
    },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) {
    const path = new URL(url).pathname;
    throw new Error(`Chronogolf returned ${response.status} for ${path}`);
  }
  return (await response.json()) as T;
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => run()));
  return results;
}

function inWindow(startTime: string, window: TimeWindow) {
  const [from, to] = WINDOWS[window];
  if (window === "any") return startTime >= from && startTime <= to;
  return startTime >= from && startTime < to;
}

function money(fee: GreenFee | undefined) {
  const value = fee?.price ?? fee?.green_fee ?? fee?.subtotal;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function affiliationFor(club: ClubSummary) {
  const url = new URL(`${BASE}/marketplace/clubs`);
  url.searchParams.set("name", club.name.trim());
  url.searchParams.set("per_page", "8");
  const clubs = await getJson<ClubSummary[]>(url.toString());
  const match = clubs.find((candidate) => candidate.id === club.id) ?? clubs[0];
  const raw = match?.settings?.default_affiliation_type_id;
  const id = typeof raw === "string" ? Number(raw) : raw;
  return typeof id === "number" && Number.isFinite(id) ? id : null;
}

function chooseClubs(clubs: ClubSummary[], place: Place | null, query: string) {
  const needle = query.trim().toLowerCase();
  const ranked = clubs
    .map((club) => {
      const point = club.location
        ? { lat: club.location.lat, lng: club.location.lon }
        : null;
      const distanceMiles =
        place && point ? milesBetween(place, point) : null;
      const nameHit = club.name.toLowerCase().includes(needle);
      const cityHit = club.city?.toLowerCase().includes(needle) ?? false;
      return { club, distanceMiles, nameHit, cityHit };
    })
    .filter((entry) => entry.club.location);

  const nearby = ranked.filter(
    (entry) =>
      entry.distanceMiles != null && entry.distanceMiles <= NEARBY_MILES,
  );
  const pool =
    nearby.length > 0
      ? nearby
      : ranked.filter((entry) => entry.nameHit || entry.cityHit);

  return pool
    .sort((a, b) => {
      const booking =
        Number(b.club.online_booking_enabled) -
        Number(a.club.online_booking_enabled);
      if (booking !== 0) return booking;
      return (a.distanceMiles ?? 9_999) - (b.distanceMiles ?? 9_999);
    })
    .slice(0, MAX_CLUBS);
}

async function offersForClub(
  club: ClubSummary,
  date: string,
  window: TimeWindow,
  distanceMiles: number | null,
) {
  const affiliationId = await affiliationFor(club);
  if (!affiliationId) throw new Error("no public player type");

  const [courses, teeTimes] = await Promise.all([
    getJson<Course[]>(`${BASE}/marketplace/clubs/${club.id}/courses?per_page=20`),
    getJson<TeeTime[]>(
      `${BASE}/marketplace/clubs/${club.id}/teetimes?date=${encodeURIComponent(date)}&affiliation_type_ids[]=${affiliationId}`,
    ),
  ]);

  const holesByCourse = new Map(courses.map((course) => [course.id, course.holes]));
  const courseName = new Map(courses.map((course) => [course.id, course.name]));
  const currency = club.currency?.code || "USD";
  const region = club.province?.code || club.province?.name || "";

  return teeTimes
    .filter((teeTime) => !teeTime.out_of_capacity && !teeTime.frozen)
    .filter((teeTime) => inWindow(teeTime.start_time, window))
    .map((teeTime) => {
      const price = money(teeTime.green_fees?.[0]);
      if (price == null) return null;
      const holes =
        holesByCourse.get(teeTime.course_id) ??
        club.courses_holes?.[0] ??
        null;
      const offer: Offer = {
        id: `chronogolf-${teeTime.id}`,
        provider: "Chronogolf",
        course: courseName.get(teeTime.course_id) || club.name.trim(),
        club: club.name.trim(),
        city: club.city,
        region,
        holes,
        startTime: teeTime.start_time,
        price,
        currency,
        distanceMiles:
          distanceMiles == null ? null : Math.round(distanceMiles * 10) / 10,
        bookingUrl: `${BASE}/club/${club.slug}`,
      };
      return offer;
    })
    .filter((offer): offer is Offer => offer != null)
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.price - b.price)
    .slice(0, MAX_TIMES_PER_CLUB);
}

export async function searchChronogolf(input: {
  query: string;
  date: string;
  window: TimeWindow;
  place: Place | null;
}): Promise<ProviderResult> {
  const searchTerm = input.place?.label.split(",")[0] || input.query;
  const url = new URL(`${BASE}/marketplace/clubs/search`);
  url.searchParams.set("q", searchTerm);
  url.searchParams.set("per_page", "25");
  const clubs = await getJson<ClubSummary[]>(url.toString());
  const chosen = chooseClubs(clubs, input.place, input.query);

  const notes: string[] = [];
  const grouped = await mapPool(chosen, 3, async (entry) => {
    try {
      const offers = await offersForClub(
        entry.club,
        input.date,
        input.window,
        entry.distanceMiles,
      );
      if (offers.length === 0) notes.push(`${entry.club.name.trim()}: no open times`);
      return offers;
    } catch (error) {
      notes.push(
        `${entry.club.name.trim()}: ${error instanceof Error ? error.message : "tee sheet failed"}`,
      );
      return [];
    }
  });

  const blocked = notes.filter((note) => note.includes("403")).length;
  const note =
    notes.length > 0 && blocked === notes.length
      ? "Chronogolf refused tee sheet reads from this server"
      : notes.slice(0, 3).join("; ");

  return {
    name: "Chronogolf",
    clubsSearched: chosen.length,
    note,
    offers: grouped.flat(),
  };
}
