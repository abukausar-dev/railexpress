"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeftRight, Search, Sparkles } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import { JourneyDatePicker } from "@/components/search/JourneyDatePicker";
import { StationCombobox } from "@/components/search/StationCombobox";
import {
  buildSearchPath,
  fetchStations,
  getDhakaBookingHorizonDates,
  getDhakaDatePlusDays,
  type DhakaDateOption,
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
  const toast = useToast();

  const [stations, setStations] = useState<StationOption[]>(BANGLADESH_STATIONS);
  const [from, setFrom] = useState(initialQuery?.from ?? "DAC");
  const [to, setTo] = useState(initialQuery?.to ?? "CGP");
  const [date, setDate] = useState(initialQuery?.date ?? "");
  const [quickDates, setQuickDates] = useState<DhakaDateOption[]>([]);
  const [seatClass, setSeatClass] = useState<SeatClass | "">(
    initialQuery?.seatClass ?? ""
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const horizon = getDhakaBookingHorizonDates(4);
    setQuickDates(horizon);
    if (!initialQuery?.date) {
      setDate((prev) => prev || getDhakaDatePlusDays(1));
    }
  }, [initialQuery?.date]);

  useEffect(() => {
    if (initialQuery?.from) setFrom(initialQuery.from);
    if (initialQuery?.to) setTo(initialQuery.to);
    if (initialQuery?.date) setDate(initialQuery.date);
    if (initialQuery?.seatClass !== undefined) {
      setSeatClass(initialQuery.seatClass ?? "");
    }
  }, [
    initialQuery?.from,
    initialQuery?.to,
    initialQuery?.date,
    initialQuery?.seatClass,
  ]);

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
        // Retain static Bangladesh stations fallback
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
    const effectiveDate = date || getDhakaDatePlusDays(1);
    const parsed = TrainSearchQuerySchema.safeParse({
      from,
      to,
      date: effectiveDate,
      seatClass: seatClass || undefined,
    });

    if (!parsed.success) {
      const firstError =
        parsed.error.issues[0]?.message ?? "Please check your search inputs.";
      setError(firstError);
      toast.warning("Check search inputs", firstError);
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
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Multi-Stop Route Search
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Search full corridors or intermediate legs (e.g., Dhaka → Brahmanbaria → Chattogram)
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Segment-Aware BDT Pricing
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
          <div className="md:col-span-3">
            <StationCombobox
              label="From Station"
              value={from}
              stations={stations}
              otherStationCode={to}
              accent="emerald"
              onChange={(code) => {
                setFrom(code);
                setError(null);
              }}
            />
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
            <StationCombobox
              label="To Station"
              value={to}
              stations={stations}
              otherStationCode={from}
              accent="amber"
              onChange={(code) => {
                setTo(code);
                setError(null);
              }}
            />
          </div>

          <div className="md:col-span-3">
            <JourneyDatePicker
              value={date || "..."}
              onChange={(ymd) => {
                setDate(ymd);
                setError(null);
              }}
            />
          </div>

          <div className="flex items-end md:col-span-2">
            <button
              type="submit"
              aria-label="Search Trains"
              className="flex h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <Search className="h-4 w-4" />
              <span>Search Trains</span>
            </button>
          </div>
        </div>

        {/* Quick-Pick Date Pills + Seat Class Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3.5 dark:border-white/10">
          {quickDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Quick date:
              </span>
              {quickDates.map((d) => {
                const active = d.ymd === date;
                return (
                  <button
                    key={d.ymd}
                    type="button"
                    onClick={() => setDate(d.ymd)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300"
                        : "border-slate-200/80 bg-white/70 text-slate-600 hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                    }`}
                  >
                    {d.relativeLabel ?? `${d.weekdayShort} ${d.dayNumber}`}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSeatClass("")}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                seatClass === ""
                  ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                  : "border-slate-200/80 bg-white/70 text-slate-600 hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
              }`}
            >
              All Classes
            </button>
            {SeatClassSchema.options.map((sc) => {
              const active = seatClass === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setSeatClass(sc)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                      : "border-slate-200/80 bg-white/70 text-slate-600 hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                  }`}
                >
                  {SEAT_CLASS_META[sc].shortLabel}
                </button>
              );
            })}
          </div>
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
