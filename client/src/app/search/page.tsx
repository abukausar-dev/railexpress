"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  RefreshCw,
  Route,
  TrainFront,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { SearchWidget } from "@/components/SearchWidget";
import {
  CLIENT_ADVANCE_BOOKING_DAYS,
  buildSearchPath,
  fetchStations,
  formatDhakaTime,
  formatDurationLabel,
  getDhakaBookingHorizonDates,
  getDhakaDatePlusDays,
  searchTrains,
  type DhakaDateOption,
} from "@/lib/searchApi";
import { BANGLADESH_STATIONS } from "@/lib/stations";
import { BOOKING_CUTOFF_MINUTES, type SeatClass } from "@/types/api";
import {
  SEAT_CLASS_META,
  TrainSearchQuerySchema,
  formatBDT,
} from "@/types/railway";
import type { SearchTripDto, StationDto } from "@/types/search";

function TrainResultCard({ trip }: { trip: SearchTripDto }) {
  const [timelineOpen, setTimelineOpen] = useState(false);

  const boardingTime = formatDhakaTime(trip.boardingDepartureAt);
  const alightingTime = formatDhakaTime(trip.alightingArrivalAt);
  const intermediateStops = Math.max(0, trip.toStopIndex - trip.fromStopIndex - 1);

  return (
    <article className="surface-card overflow-hidden rounded-3xl transition-all hover:border-emerald-500/40">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <TrainFront className="h-3.5 w-3.5" />
                #{trip.trainNumber}
              </span>
              <span className="font-mono rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                {trip.distanceKm} km
              </span>
              {!trip.bookable && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Booking Closed (&lt;{BOOKING_CUTOFF_MINUTES}m cutoff)
                </span>
              )}
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {trip.trainName}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setTimelineOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:text-emerald-300"
          >
            <Route className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {timelineOpen ? "Hide" : "Stop"} Timeline ({trip.stops.length} stops)
            {timelineOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Departure -> Arrival Visual Arc */}
        <div className="surface-subtle mt-5 grid grid-cols-1 items-center gap-4 rounded-2xl p-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <span className="font-mono block text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
              {boardingTime}
            </span>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {trip.fromStationName}{" "}
              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                ({trip.fromStationCode})
              </span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Boarding Stop #{trip.fromStopIndex + 1}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center sm:col-span-4">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              {formatDurationLabel(trip.durationMinutes)}
            </span>
            <div className="my-2 flex w-full items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span className="h-[2px] flex-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-500" />
              <span className="h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400" />
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {intermediateStops === 0
                ? "Direct leg"
                : `${intermediateStops} intermediate stop${intermediateStops > 1 ? "s" : ""}`}
            </span>
          </div>

          <div className="sm:col-span-4 sm:text-right">
            <span className="font-mono block text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
              {alightingTime}
            </span>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {trip.toStationName}{" "}
              <span className="font-mono text-amber-600 dark:text-amber-400">
                ({trip.toStationCode})
              </span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Alighting Stop #{trip.toStopIndex + 1}
            </span>
          </div>
        </div>

        {/* Class Availability & Fare Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {trip.classes.map((cls) => {
            const meta = SEAT_CLASS_META[cls.seatClass];
            const canSelect = trip.bookable && cls.availableSeats > 0;
            const seatHref = `/trips/${trip.tripId}?fromStop=${trip.fromStopIndex}&toStop=${trip.toStopIndex}&seatClass=${cls.seatClass}`;

            return (
              <div
                key={cls.seatClass}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  canSelect
                    ? "border-slate-200 bg-white/90 hover:border-emerald-500/45 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-emerald-400/45"
                    : "border-slate-200/70 bg-slate-100/60 opacity-75 dark:border-white/5 dark:bg-white/[0.015]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      {meta.shortLabel}
                    </span>
                    <span className="font-mono text-base font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
                      {formatBDT(cls.fareBDT)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {cls.availableSeats > 0
                      ? `${cls.availableSeats} seats available`
                      : "Sold out on this leg"}
                  </p>
                </div>

                {canSelect ? (
                  <Link
                    href={seatHref}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                  >
                    Select Seats
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="mt-3 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-500"
                  >
                    {!trip.bookable ? "Cutoff Passed" : "Unavailable"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Expandable Ordered Stop Timeline */}
      {timelineOpen && (
        <div className="border-t border-slate-200/80 bg-slate-50/70 px-5 py-4 sm:px-6 dark:border-white/10 dark:bg-white/[0.02]">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Ordered Route Timeline (Asia/Dhaka BST)
          </p>
          <ol className="space-y-2.5 border-l-2 border-emerald-500/35 pl-4">
            {trip.stops.map((stop) => (
              <li
                key={`${trip.tripId}-${stop.stopIndex}`}
                className="relative flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span
                  className={`absolute -left-[21px] h-2.5 w-2.5 rounded-full ring-4 ring-slate-50 dark:ring-[#0c131b] ${
                    stop.isBoardingStop
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : stop.isAlightingStop
                        ? "bg-amber-500 dark:bg-amber-400"
                        : stop.inSegment
                          ? "bg-teal-500"
                          : "bg-slate-300 dark:bg-slate-600"
                  }`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-semibold ${
                      stop.inSegment
                        ? "text-slate-900 dark:text-white"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {stop.stationName}{" "}
                    <span className="font-mono text-[11px]">({stop.stationCode})</span>
                  </span>
                  {stop.isBoardingStop && (
                    <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      Board
                    </span>
                  )}
                  {stop.isAlightingStop && (
                    <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      Alight
                    </span>
                  )}
                </div>

                <div className="font-mono flex items-center gap-3 text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                  <span>Arr {formatDhakaTime(stop.arrivalAt)}</span>
                  <span>Dep {formatDhakaTime(stop.departureAt)}</span>
                  <span>{stop.distanceKm} km</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}

function SearchPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fallbackDate = getDhakaDatePlusDays(1);

  const rawFrom = (searchParams.get("from") ?? "DAC").toUpperCase();
  const rawTo = (searchParams.get("to") ?? "CGP").toUpperCase();
  const rawDate = searchParams.get("date") ?? fallbackDate;
  const rawClass = searchParams.get("seatClass") ?? "";

  const [horizonDates, setHorizonDates] = useState<DhakaDateOption[]>([]);
  useEffect(() => {
    setHorizonDates(getDhakaBookingHorizonDates(CLIENT_ADVANCE_BOOKING_DAYS));
  }, []);

  const parsedQuery = useMemo(() => {
    return TrainSearchQuerySchema.safeParse({
      from: rawFrom,
      to: rawTo,
      date: rawDate,
      seatClass: rawClass ? (rawClass as SeatClass) : undefined,
    });
  }, [rawFrom, rawTo, rawDate, rawClass]);

  const [stations, setStations] = useState<StationDto[]>(() =>
    BANGLADESH_STATIONS.map((s) => ({ id: s.code, ...s }))
  );
  const [trips, setTrips] = useState<SearchTripDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchStations()
      .then((res) => {
        if (!active || !res.success || res.data.stations.length === 0) return;
        setStations(res.data.stations);
      })
      .catch(() => {
        // Fallback already populated
      });
    return () => {
      active = false;
    };
  }, []);

  const runSearch = useCallback(async () => {
    if (!parsedQuery.success) {
      setTrips([]);
      setError(parsedQuery.error.issues[0]?.message ?? "Invalid search query.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await searchTrains(parsedQuery.data);
      if (res.success) {
        setTrips(res.data.trips);
      } else {
        setTrips([]);
        setError(res.error.message);
      }
    } catch {
      setTrips([]);
      setError("Unable to reach the RailExpress search API.");
    } finally {
      setLoading(false);
    }
  }, [parsedQuery]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const stationNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of stations) {
      map.set(s.code, s.name);
    }
    return map;
  }, [stations]);

  const fromLabel = stationNameMap.get(rawFrom) ?? rawFrom;
  const toLabel = stationNameMap.get(rawTo) ?? rawTo;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="relative">
        <div className="rail-grid-bg pointer-events-none absolute inset-0 opacity-60" />

        <div className="relative mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
          <SearchWidget
            compact
            initialQuery={{
              from: rawFrom,
              to: rawTo,
              date: rawDate,
              seatClass: rawClass ? (rawClass as SeatClass) : undefined,
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-white/10">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <MapPin className="h-3.5 w-3.5" />
                <span>Asia/Dhaka (BST)</span>
                <span>·</span>
                <span>{rawDate}</span>
              </div>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {fromLabel} ({rawFrom}) → {toLabel} ({rawTo})
              </h1>
            </div>

            {!loading && !error && (
              <span className="surface-subtle rounded-full px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                {trips.length} train{trips.length === 1 ? "" : "s"} found
              </span>
            )}
          </div>

          {/* 10-Day Quick-Switch Date Ribbon */}
          {horizonDates.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {horizonDates.map((d) => {
                const isActive = d.ymd === rawDate;
                return (
                  <button
                    key={d.ymd}
                    type="button"
                    onClick={() =>
                      router.push(
                        buildSearchPath({
                          from: rawFrom,
                          to: rawTo,
                          date: d.ymd,
                          seatClass: rawClass ? (rawClass as SeatClass) : undefined,
                        })
                      )
                    }
                    className={`shrink-0 rounded-2xl border px-3.5 py-2 text-left transition ${
                      isActive
                        ? "border-emerald-600 bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                        : "border-slate-200/80 bg-white/80 text-slate-700 hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
                    }`}
                  >
                    <span className="block text-[10px] font-semibold uppercase opacity-80">
                      {d.relativeLabel ?? d.weekdayShort}
                    </span>
                    <span className="font-mono text-xs font-bold">
                      {d.monthShort} {d.dayNumber}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((item) => (
                <div
                  key={item}
                  className="surface-card h-56 animate-pulse rounded-3xl p-6"
                />
              ))}
            </div>
          ) : error ? (
            <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-3xl border-amber-500/35 p-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 text-amber-600 dark:text-amber-400" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Could not load search results
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {error}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void runSearch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Search
              </button>
            </div>
          ) : trips.length === 0 ? (
            <div className="surface-card rounded-3xl p-10 text-center">
              <TrainFront className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
              <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                No scheduled trains found for this leg
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Try another date within the 10-day window or swap stations. Currently seeded
                express corridors run Dhaka (DAC) → Brahmanbaria (BB) → Cumilla (CML) → Chattogram
                (CGP) → Cox&apos;s Bazar (CXB), Sylhet (SYL), and Rajshahi (RAJ).
              </p>
              <Link
                href="/"
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:bg-white/5 dark:text-white"
              >
                ← Return Home
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              {trips.map((trip) => (
                <TrainResultCard key={trip.tripId} trip={trip} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-xs text-slate-500 dark:text-slate-400">
          Loading search results...
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
