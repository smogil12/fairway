import { connection } from "next/server";
import { searchChronogolf } from "@/lib/chronogolf";
import { searchClubCaddie } from "@/lib/clubcaddie";
import { searchForeUp } from "@/lib/foreup";
import { searchGolfNow } from "@/lib/golfnow";
import { searchQuick18 } from "@/lib/quick18";
import { searchTeeOff } from "@/lib/teeoff";
import type { Place } from "@/lib/geo";
import type { Offer, SearchResponse, TimeWindow } from "@/lib/types";

const WINDOWS = new Set<TimeWindow>(["any", "morning", "afternoon", "twilight"]);

function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;
  const query = (params.get("q") ?? "").trim();
  const date = params.get("date") ?? "";
  const players = Number(params.get("players") ?? "2");
  const window = (params.get("window") ?? "any") as TimeWindow;
  const lat = params.has("lat") ? Number(params.get("lat")) : Number.NaN;
  const lng = params.has("lng") ? Number(params.get("lng")) : Number.NaN;
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng);

  if ((!query && !hasPoint) || !isDate(date) || !WINDOWS.has(window)) {
    return Response.json(
      { error: "Search needs a place or location, a date, and a time of day." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(players) || players < 1 || players > 4) {
    return Response.json({ error: "Players must be between 1 and 4." }, { status: 400 });
  }

  const place = hasPoint
    ? ((await locateCoordinates(lat, lng)) ?? (await locateQuery(query)))
    : await locateQuery(query);

  const searchQuery = query || place?.label || "nearby";
  const providers: SearchResponse["providers"] = [];
  const [chronogolf, quick18, golfnow, teeoff, clubcaddie, foreup] = await Promise.all([
    searchChronogolf({
      query: searchQuery,
      date,
      window,
      place,
    }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    searchQuick18({
      query: searchQuery,
      date,
      window,
      players,
      place,
    }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    searchGolfNow({
      query: searchQuery,
      date,
      window,
      players,
      place,
    }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    searchTeeOff({
      query: searchQuery,
      date,
      window,
      players,
      place,
    }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    searchClubCaddie({
      query: searchQuery,
      date,
      window,
      players,
      place,
    }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    searchForeUp({
      query: searchQuery,
      date,
      window,
      players,
      place,
    }).then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ]);

  let offers: Offer[] = [];
  if (chronogolf.ok) {
    offers = chronogolf.result.offers;
    providers.push({
      name: chronogolf.result.name,
      status: "ok",
      message:
        chronogolf.result.offers.length === 0 && chronogolf.result.note
          ? chronogolf.result.note
          : chronogolf.result.clubsSearched === 0
            ? "No courses matched this search."
            : `${chronogolf.result.clubsSearched} courses checked`,
    });
  } else {
    providers.push({
      name: "Chronogolf",
      status: "error",
      message:
        chronogolf.error instanceof Error
          ? chronogolf.error.message
          : "Tee sheet unavailable",
    });
  }

  if (quick18.ok && quick18.result.coursesSearched > 0) {
    offers = mergeOffers(offers, quick18.result.offers);
    providers.push({
      name: quick18.result.name,
      status: "ok",
      message:
        quick18.result.offers.length === 0 && quick18.result.note
          ? quick18.result.note
          : `${quick18.result.coursesSearched} public courses checked`,
    });
  } else if (!quick18.ok) {
    providers.push({
      name: "Quick18",
      status: "error",
      message:
        quick18.error instanceof Error
          ? quick18.error.message
          : "Tee sheet unavailable",
    });
  }

  if (golfnow.ok && golfnow.result.coursesSearched > 0) {
    offers = mergeOffers(offers, golfnow.result.offers);
    providers.push({
      name: golfnow.result.name,
      status: "ok",
      message:
        golfnow.result.offers.length === 0 && golfnow.result.note
          ? golfnow.result.note
          : `${golfnow.result.coursesSearched} courses checked`,
    });
  } else if (!golfnow.ok) {
    providers.push({
      name: "GolfNow",
      status: "error",
      message:
        golfnow.error instanceof Error
          ? golfnow.error.message
          : "Tee sheet unavailable",
    });
  }

  if (teeoff.ok && teeoff.result.coursesSearched > 0) {
    offers = mergeOffers(offers, teeoff.result.offers);
    providers.push({
      name: teeoff.result.name,
      status: "ok",
      message:
        teeoff.result.offers.length === 0 && teeoff.result.note
          ? teeoff.result.note
          : `${teeoff.result.coursesSearched} courses checked`,
    });
  } else if (!teeoff.ok) {
    providers.push({
      name: "TeeOff",
      status: "error",
      message: teeoff.error instanceof Error ? teeoff.error.message : "Tee sheet unavailable",
    });
  }

  if (clubcaddie.ok && clubcaddie.result.coursesSearched > 0) {
    offers = mergeOffers(offers, clubcaddie.result.offers);
    providers.push({
      name: clubcaddie.result.name,
      status: "ok",
      message:
        clubcaddie.result.offers.length === 0 && clubcaddie.result.note
          ? clubcaddie.result.note
          : `${clubcaddie.result.coursesSearched} courses checked`,
    });
  } else if (!clubcaddie.ok) {
    providers.push({
      name: "Club Caddie",
      status: "error",
      message:
        clubcaddie.error instanceof Error ? clubcaddie.error.message : "Tee sheet unavailable",
    });
  }

  if (foreup.ok && foreup.result.coursesSearched > 0) {
    offers = mergeOffers(offers, foreup.result.offers);
    providers.push({
      name: foreup.result.name,
      status: "ok",
      message:
        foreup.result.offers.length === 0 && foreup.result.note
          ? foreup.result.note
          : `${foreup.result.coursesSearched} courses checked`,
    });
  } else if (!foreup.ok) {
    providers.push({
      name: "ForeUp",
      status: "error",
      message: foreup.error instanceof Error ? foreup.error.message : "Tee sheet unavailable",
    });
  }

  offers.sort((a, b) => a.price - b.price || a.startTime.localeCompare(b.startTime));

  const body: SearchResponse = {
    query: searchQuery,
    placeLabel: place?.label ?? null,
    date,
    players,
    window,
    providers,
    offers,
  };

  return Response.json(body);
}

function mergeOffers(current: Offer[], incoming: Offer[]) {
  const bySlot = new Map<string, Offer>();
  for (const offer of [...current, ...incoming]) {
    const key = `${offer.course.trim().toLowerCase()}|${offer.startTime}`;
    const existing = bySlot.get(key);
    if (!existing || offer.price < existing.price) bySlot.set(key, offer);
  }
  return [...bySlot.values()];
}

const GEO_HEADERS = {
  Accept: "application/json",
  "User-Agent": "Fairway/1.0 (tee time search)",
};

type NominatimAddress = {
  city?: string;
  town?: string;
  village?: string;
  hamlet?: string;
  county?: string;
  state?: string;
};

function placeLabel(address: NominatimAddress | undefined, fallback: string) {
  const locality =
    address?.city ||
    address?.town ||
    address?.village ||
    address?.hamlet ||
    address?.county;
  return [locality, address?.state].filter(Boolean).join(", ") || fallback;
}

async function locateQuery(query: string): Promise<Place | null> {
  if (!query) return null;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "1");
  const response = await fetch(url, { headers: GEO_HEADERS });
  if (!response.ok) return null;
  const results = (await response.json()) as Array<{
    lat: string;
    lon: string;
    display_name?: string;
    address?: NominatimAddress;
  }>;
  const hit = results[0];
  if (!hit) return null;
  return {
    label: placeLabel(hit.address, hit.display_name ?? query),
    lat: Number(hit.lat),
    lng: Number(hit.lon),
  };
}

async function locateCoordinates(lat: number, lng: number): Promise<Place | null> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  const response = await fetch(url, { headers: GEO_HEADERS });
  if (!response.ok) return null;
  const hit = (await response.json()) as {
    display_name?: string;
    address?: NominatimAddress;
    error?: string;
  };
  if (hit.error) return { label: "Current location", lat, lng };
  return {
    label: placeLabel(hit.address, hit.display_name ?? "Current location"),
    lat,
    lng,
  };
}
