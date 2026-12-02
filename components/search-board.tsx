"use client";

import { useEffect, useMemo, useState } from "react";
import type { Offer, SearchResponse, SortKey, TimeWindow } from "@/lib/types";

const EXAMPLES = ["Miami", "Scottsdale", "San Diego", "Phoenix"];

function isoDate(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function formatTime(value: string) {
  const [hourText, minute] = value.split(":");
  const hour = Number(hourText);
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(year, month - 1, day));
}

export function SearchBoard() {
  const [query, setQuery] = useState("Miami");
  const [date, setDate] = useState("");
  const [minDate, setMinDate] = useState("");

  useEffect(() => {
    setMinDate(isoDate(0));
    setDate((current) => current || isoDate(1));
  }, []);
  const [players, setPlayers] = useState(2);
  const [window, setWindow] = useState<TimeWindow>("any");
  const [holes, setHoles] = useState<"any" | "9" | "18">("any");
  const [sort, setSort] = useState<SortKey>("price");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SearchResponse | null>(null);

  async function runSearch(overrides?: {
    query?: string;
    point?: { lat: number; lng: number } | null;
  }) {
    const nextQuery = overrides?.query ?? query;
    const nextPoint = overrides && "point" in overrides ? overrides.point : point;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      q: nextQuery,
      date,
      players: String(players),
      window,
    });
    if (nextPoint) {
      params.set("lat", String(nextPoint.lat));
      params.set("lng", String(nextPoint.lng));
    }
    try {
      const response = await fetch(`/api/search?${params.toString()}`);
      const body = (await response.json()) as SearchResponse & { error?: string };
      if (!response.ok) {
        throw new Error(body.error || "Search failed");
      }
      setResult(body);
      setSort("price");
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setError("This browser cannot share your location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setPoint(next);
        setQuery("Near me");
        setLocating(false);
        void runSearch({ query: "Near me", point: next });
      },
      () => {
        setLocating(false);
        setError("Location permission was denied.");
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  const visible = useMemo(() => {
    const offers = (result?.offers ?? []).filter((offer) => {
      if (holes === "any") return true;
      return offer.holes === Number(holes);
    });
    const sorted = [...offers];
    sorted.sort((a, b) => compareOffers(a, b, sort));
    return sorted;
  }, [holes, result, sort]);

  const lowest = visible.reduce<Offer | null>((cheapest, offer) => {
    if (!cheapest || offer.price < cheapest.price) return offer;
    return cheapest;
  }, null);

  return (
    <div className="min-h-full bg-[var(--paper)] text-[var(--ink)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-baseline gap-3">
            <span className="font-[family-name:var(--font-display)] text-2xl tracking-tight text-[var(--fairway)]">
              Fairway
            </span>
            <span className="hidden text-sm text-[var(--muted)] sm:inline">
              Tee times, side by side
            </span>
          </div>
          <p className="text-xs text-[var(--muted)]">Live sheets from Chronogolf</p>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <section className="rounded-3xl bg-[var(--fairway)] px-4 py-6 text-white shadow-[0_20px_50px_-30px_rgba(8,71,52,0.8)] sm:px-6">
          <p className="font-[family-name:var(--font-display)] text-3xl leading-tight sm:text-4xl">
            Find an open tee time nearby.
          </p>
          <p className="mt-2 max-w-2xl text-sm text-white/80">
            One list of bookable times, the way flight search puts every airline
            on a single page. Prices are the published green fee per player.
          </p>

          <form
            className="mt-5 grid gap-3 rounded-2xl bg-white p-3 text-[var(--ink)] sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.7fr_0.9fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              void runSearch();
            }}
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                Where
              </span>
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPoint(null);
                }}
                placeholder="City or course"
                className="h-11 w-full rounded-xl border border-[var(--line)] px-3 outline-none focus:border-[var(--fairway)]"
                required={!point}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                When
              </span>
              <input
                type="date"
                value={date}
                min={minDate || undefined}
                onChange={(event) => setDate(event.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--line)] px-3 outline-none focus:border-[var(--fairway)]"
                required
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                Players
              </span>
              <select
                value={players}
                onChange={(event) => setPlayers(Number(event.target.value))}
                className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3 outline-none focus:border-[var(--fairway)]"
              >
                {[1, 2, 3, 4].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                Time
              </span>
              <select
                value={window}
                onChange={(event) => setWindow(event.target.value as TimeWindow)}
                className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3 outline-none focus:border-[var(--fairway)]"
              >
                <option value="any">Any time</option>
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
                <option value="twilight">Twilight</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="h-11 self-end rounded-xl bg-[var(--fairway-deep)] px-5 font-medium text-white disabled:opacity-60"
            >
              {loading ? "Searching" : "Search"}
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={useMyLocation}
              disabled={locating || loading}
              className="rounded-full bg-white/15 px-3 py-1 text-sm hover:bg-white/25 disabled:opacity-60"
            >
              {locating ? "Finding you" : "Use my location"}
            </button>
            {EXAMPLES.map((city) => (
              <button
                key={city}
                type="button"
                className="rounded-full bg-white/15 px-3 py-1 text-sm hover:bg-white/25"
                onClick={() => {
                  setQuery(city);
                  setPoint(null);
                  void runSearch({ query: city, point: null });
                }}
              >
                {city}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-6" aria-live="polite">
          {error ? (
            <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          ) : null}

          {loading ? <ResultSkeleton /> : null}

          {!loading && result ? (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">
                    {visible.length === 0
                      ? "No open tee times"
                      : `${visible.length} open tee time${visible.length === 1 ? "" : "s"}`}
                  </h2>
                  <p className="text-sm text-[var(--muted)]">
                    {result.placeLabel || result.query} · {formatDate(result.date)} ·{" "}
                    {result.players === 1 ? "1 player" : `${result.players} players`}
                    {lowest
                      ? ` · from ${formatMoney(lowest.price, lowest.currency)}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Filter
                    label="Sort"
                    value={sort}
                    onChange={(value) => setSort(value as SortKey)}
                    options={[
                      ["price", "Cheapest"],
                      ["time", "Earliest"],
                      ["distance", "Nearest"],
                    ]}
                  />
                  <Filter
                    label="Holes"
                    value={holes}
                    onChange={(value) => setHoles(value as "any" | "9" | "18")}
                    options={[
                      ["any", "Any"],
                      ["18", "18"],
                      ["9", "9"],
                    ]}
                  />
                </div>
              </div>

              <ul className="mt-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
                {visible.length === 0 ? (
                  <li className="px-4 py-8 text-sm text-[var(--muted)]">
                    Nothing open on this date. Try another day, or a city that is
                    still in season. Northern courses often close their sheets in
                    winter.
                  </li>
                ) : (
                  visible.map((offer) => <ResultRow key={offer.id} offer={offer} />)
                )}
              </ul>

              <p className="mt-3 text-xs text-[var(--muted)]">
                {result.providers
                  .map((provider) =>
                    provider.status === "ok"
                      ? `${provider.name}: ${provider.message}`
                      : `${provider.name} unavailable`,
                  )
                  .join(" · ")}
                . Booking opens on the course&apos;s Chronogolf page. GolfNow and
                other tee sheets can be added beside these results when their
                partner access is connected.
              </p>
            </>
          ) : null}

          {!loading && !result && !error ? (
            <p className="mt-2 text-sm text-[var(--muted)]">
              Search a city to compare open times across nearby courses.
            </p>
          ) : null}
        </section>
      </main>
    </div>
  );
}

function compareOffers(a: Offer, b: Offer, sort: SortKey) {
  if (sort === "time") {
    return a.startTime.localeCompare(b.startTime) || a.price - b.price;
  }
  if (sort === "distance") {
    return (
      (a.distanceMiles ?? 9_999) - (b.distanceMiles ?? 9_999) || a.price - b.price
    );
  }
  return a.price - b.price || a.startTime.localeCompare(b.startTime);
}

function Filter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<[string, string]>;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-[var(--muted)]">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 rounded-full border border-[var(--line)] bg-white px-3"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}

function ResultRow({ offer }: { offer: Offer }) {
  const place = [offer.city, offer.region].filter(Boolean).join(", ");
  return (
    <li className="grid grid-cols-1 gap-3 border-b border-[var(--line)] px-4 py-4 last:border-b-0 md:grid-cols-[6.5rem_1fr_auto] md:items-center">
      <p className="font-[family-name:var(--font-display)] text-2xl tabular-nums">
        {formatTime(offer.startTime)}
      </p>
      <div>
        <p className="font-medium">{offer.course}</p>
        <p className="text-sm text-[var(--muted)]">
          {offer.club !== offer.course ? `${offer.club} · ` : ""}
          {place}
          {offer.holes ? ` · ${offer.holes} holes` : ""}
          {offer.distanceMiles != null ? ` · ${offer.distanceMiles} mi` : ""}
        </p>
        <p className="mt-1 inline-flex rounded-full bg-[var(--fairway-soft)] px-2 py-0.5 text-xs font-medium text-[var(--fairway-deep)]">
          {offer.provider}
        </p>
      </div>
      <div className="flex items-center justify-between gap-4 md:flex-col md:items-end">
        <div className="text-right">
          <p className="text-xl font-semibold tabular-nums">
            {formatMoney(offer.price, offer.currency)}
          </p>
          <p className="text-xs text-[var(--muted)]">per player</p>
        </div>
        <a
          href={offer.bookingUrl}
          target="_blank"
          rel="noreferrer"
          className="rounded-full bg-[var(--fairway)] px-4 py-2 text-sm font-medium text-white"
        >
          View
        </a>
      </div>
    </li>
  );
}

function ResultSkeleton() {
  return (
    <div className="mt-4 space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="h-20 animate-pulse rounded-2xl bg-white"
        />
      ))}
    </div>
  );
}
