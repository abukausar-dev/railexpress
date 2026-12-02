"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeftRight, Calendar, MapPin, Search, Sparkles } from "lucide-react";
import { BANGLADESH_STATIONS } from "@/lib/stations";
import { SeatClassSchema, type SeatClass } from "@/types/api";
import {
  SEAT_CLASS_META,
  TrainSearchQuerySchema,
  type TrainSearchQuery,
} from "@/types/railway";

interface SearchWidgetProps {
  onSearchPreview?: (query: TrainSearchQuery) => void;
}

function getDefaultTomorrowDate(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return tomorrow.toISOString().slice(0, 10);
}

export function SearchWidget({ onSearchPreview }: SearchWidgetProps) {
  const [from, setFrom] = useState("DAC");
  const [to, setTo] = useState("CGP");
  const [date, setDate] = useState(getDefaultTomorrowDate);
  const [seatClass, setSeatClass] = useState<SeatClass | "">("");
  const [error, setError] = useState<string | null>(null);
  const [submittedQuery, setSubmittedQuery] = useState<TrainSearchQuery | null>(null);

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
    setSubmittedQuery(parsed.data);
    onSearchPreview?.(parsed.data);
  }

  return (
    <section id="search" className="glass-panel rounded-2xl p-5 shadow-2xl sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">
            Multi-Stop Route Search
          </h2>
          <p className="text-xs text-slate-400">
            Book full corridors or intermediate stations (e.g., Dhaka → Brahmanbaria → Chattogram)
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-400/20">
          <Sparkles className="h-3 w-3" />
          Segment-Aware Pricing
        </span>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-3">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <MapPin className="h-3.5 w-3.5 text-emerald-400" />
            From Station
          </label>
          <select
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#091017] px-3 py-2.5 text-sm text-white outline-none transition focus:border-emerald-400"
          >
            {BANGLADESH_STATIONS.map((station) => (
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
            className="flex h-[42px] w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 transition hover:border-emerald-400/50 hover:text-emerald-300 md:w-[42px]"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        <div className="md:col-span-3">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <MapPin className="h-3.5 w-3.5 text-amber-400" />
            To Station
          </label>
          <select
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#091017] px-3 py-2.5 text-sm text-white outline-none transition focus:border-emerald-400"
          >
            {BANGLADESH_STATIONS.map((station) => (
              <option key={station.code} value={station.code}>
                {station.name} ({station.code})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Calendar className="h-3.5 w-3.5 text-emerald-400" />
            Journey Date
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#091017] px-3 py-2.5 text-sm text-white outline-none transition focus:border-emerald-400"
          />
        </div>

        <div className="md:col-span-2">
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Seat Class
          </label>
          <select
            value={seatClass}
            onChange={(e) => setSeatClass(e.target.value as SeatClass | "")}
            className="w-full rounded-xl border border-white/15 bg-[#091017] px-3 py-2.5 text-sm text-white outline-none transition focus:border-emerald-400"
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
            className="flex h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Search className="h-4 w-4" />
            <span className="md:hidden">Search Trains</span>
          </button>
        </div>
      </form>

      {error && (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300">
          {error}
        </p>
      )}

      {submittedQuery && !error && (
        <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          Search validated for{" "}
          <span className="font-semibold text-white">
            {submittedQuery.from} → {submittedQuery.to}
          </span>{" "}
          on <span className="font-semibold text-white">{submittedQuery.date}</span>
          {submittedQuery.seatClass
            ? ` (${SEAT_CLASS_META[submittedQuery.seatClass].label})`
            : ""}
          . Live MongoDB trip inventory & 3D seat selection connect in Phases 3–5.
        </div>
      )}
    </section>
  );
}
