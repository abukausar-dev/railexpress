"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeftRight, Calendar, MapPin, Search, Sparkles } from "lucide-react";
import {
  buildSearchPath,
  fetchStations,
  getDhakaDatePlusDays,
  getDhakaYmd,
} from "@/lib/searchApi";
import { BANGLADESH_STATIONS } from "@/lib/stations";
import { SeatClassSchema, type SeatClass } from "@/types/api";
import {
  SEAT_CLASS_META,
  TrainSearchQuerySchema,
  type StationOption,
  type TrainSearchQuery,
} from "@/types/railway";

interface SearchWidgetProps {
  initialQuery?: Partial<TrainSearchQuery>;
  compact?: boolean;
}

export function SearchWidget({ initialQuery, compact = false }: SearchWidgetProps) {
  const router = useRouter();
  const minDate = getDhakaYmd();
  const maxDate = getDhakaDatePlusDays(10);
  const defaultDate = getDhakaDatePlusDays(1);

  const [stations, setStations] = useState<StationOption[]>(BANGLADESH_STATIONS);
  const [from, setFrom] = useState(initialQuery?.from ?? "DAC");
  const [to, setTo] = useState(initialQuery?.to ?? "CGP");
  const [date, setDate] = useState(initialQuery?.date ?? defaultDate);
  const [seatClass, setSeatClass] = useState<SeatClass | "">(
    initialQuery?.seatClass ?? ""
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialQuery?.from) setFrom(initialQuery.from);
    if (initialQuery?.to) setTo(initialQuery.to);
    if (initialQuery?.date) setDate(initialQuery.date);
    if (initialQuery?.seatClass !== undefined) {
      setSeatClass(initialQuery.seatClass ?? "");
    }
  }, [initialQuery?.from, initialQuery?.to, initialQuery?.date, initialQuery?.seatClass]);

  useEffect(() => {
    let active = true;
    fetchStations()
      .then((res) => {
        if (!active || !res.success || res.data.stations.length === 0) return;
        setStations(
          res.data.stations.map((s) => ({
            code: s.code,
            name: s.name,
            city: s.city,
            division: s.division,
          }))
        );
      })
      .catch(() => {
        // Retain static Bangladesh stations fallback if API is momentarily unreachable
      });

    return () => {
      active = false;
    };
  }, []);

  function handleSwap() {
    setFrom(to);
    setTo(from);
    setError(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = TrainSearchQuerySchema.safeParse({
      from,
      to,
      date,
      seatClass: seatClass || undefined,
    });

    if (!parsed.success) {
      const firstError =
        parsed.error.issues[0]?.message ?? "Please check your search inputs.";
      setError(firstError);
      return;
    }

    setError(null);
    router.push(buildSearchPath(parsed.data));
  }

  return (
    <section
      id="search"
      className={`surface-card rounded-3xl ${compact ? "p-4 sm:p-5" : "p-5 sm:p-7"}`}
    >
      {!compact && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Multi-Stop Route Search
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Book full corridors or intermediate stations (e.g., Dhaka → Brahmanbaria → Chattogram)
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Segment-Aware BDT Pricing
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
        <div className="md:col-span-3">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            From Station
          </label>
          <select
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rail-input"
            aria-label="From Station"
          >
            {stations.map((station) => (
              <option key={station.code} value={station.code}>
                {station.name} ({station.code})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end justify-center md:col-span-1">
          <button
            type="button"
            onClick={handleSwap}
            title="Swap origin and destination"
            aria-label="Swap origin and destination"
            className="group flex h-[42px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-700 md:w-[42px] dark:border-white/15 dark:bg-white/5 dark:text-slate-300 dark:hover:border-emerald-400/50 dark:hover:text-emerald-300"
          >
            <ArrowLeftRight className="h-4 w-4 transition-transform duration-200 group-hover:rotate-180" />
          </button>
        </div>

        <div className="md:col-span-3">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <MapPin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            To Station
          </label>
          <select
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rail-input"
            aria-label="To Station"
          >
            {stations.map((station) => (
              <option key={station.code} value={station.code}>
                {station.name} ({station.code})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Journey Date
          </label>
          <input
            type="date"
            min={minDate}
            max={maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rail-input"
            aria-label="Journey Date"
          />
        </div>

        <div className="md:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Seat Class
          </label>
          <select
            value={seatClass}
            onChange={(e) => setSeatClass(e.target.value as SeatClass | "")}
            className="rail-input"
            aria-label="Seat Class"
          >
            <option value="">All Classes</option>
            {SeatClassSchema.options.map((sc) => (
              <option key={sc} value={sc}>
                {SEAT_CLASS_META[sc].shortLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end md:col-span-1">
          <button
            type="submit"
            aria-label="Search Trains"
            className="flex h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Search className="h-4 w-4" />
            <span className="md:hidden">Search Trains</span>
          </button>
        </div>
      </form>

      {error && (
        <p className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">
          {error}
        </p>
      )}
    </section>
  );
}
