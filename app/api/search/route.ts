import { connection } from "next/server";
import { searchChronogolf } from "@/lib/chronogolf";
import type { Place } from "@/lib/geo";
import type { SearchResponse, TimeWindow } from "@/lib/types";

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
  let offers: SearchResponse["offers"] = [];

  try {
    const result = await searchChronogolf({
      query: searchQuery,
      date,
      window,
      place,
    });
    offers = result.offers;
    providers.push({
      name: result.name,
      status: "ok",
      message:
        result.offers.length === 0 && result.note
          ? result.note
          : result.clubsSearched === 0
            ? "No courses matched this search."
            : `${result.clubsSearched} courses checked`,
    });
  } catch (error) {
    providers.push({
      name: "Chronogolf",
      status: "error",
      message: error instanceof Error ? error.message : "Tee sheet unavailable",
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
