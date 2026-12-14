"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Clock, Route, TrainFront } from "lucide-react";
import { getDhakaDatePlusDays } from "@/lib/searchApi";
import { FEATURED_CORRIDORS } from "@/lib/stations";
import { formatBDT, SEAT_CLASS_META } from "@/types/railway";

export function FeaturedCorridors() {
  const [defaultDate, setDefaultDate] = useState<string | null>(null);

  useEffect(() => {
    setDefaultDate(getDhakaDatePlusDays(1));
  }, []);

  return (
    <section id="corridors" className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">
            Intercity Network
          </span>
          <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Multi-Stop Express Corridors
          </h2>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Seats are tracked per route segment—allowing intermediate passengers to share non-overlapping legs on the same train.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {FEATURED_CORRIDORS.map((corridor) => (
          <article
            key={corridor.id}
            className="surface-card group flex flex-col justify-between rounded-3xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/45"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <TrainFront className="h-3.5 w-3.5" />
                    Train #{corridor.trainNumber}
                  </span>
                  <h3 className="mt-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                    {corridor.trainName}
                  </h3>
                </div>
                <div className="text-right">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    From
                  </span>
                  <span className="font-mono text-xl font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
                    {formatBDT(corridor.startingFareBDT)}
                  </span>
                </div>
              </div>

              <div className="surface-subtle mt-4 flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <Route className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-mono">{corridor.fromCode}</span>
                  <span className="text-slate-400">→</span>
                  <span className="font-mono">{corridor.toCode}</span>
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  {corridor.durationLabel}
                </span>
              </div>

              <ol className="mt-5 space-y-2.5 border-l-2 border-emerald-500/35 pl-4">
                {corridor.stops.map((stop, idx) => (
                  <li
                    key={stop.code}
                    className="relative flex items-center justify-between text-xs"
                  >
                    <span
                      className={`absolute -left-[21px] h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-[#0c131b] ${
                        idx === 0 || idx === corridor.stops.length - 1
                          ? "bg-emerald-600 dark:bg-emerald-400"
                          : "bg-amber-500 dark:bg-amber-400"
                      }`}
                    />
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {stop.name}{" "}
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        ({stop.code})
                      </span>
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {stop.timeOffsetLabel}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="mt-6 space-y-4 border-t border-slate-200/80 pt-4 dark:border-white/10">
              <div className="flex flex-wrap gap-1.5">
                {corridor.classes.map((sc) => (
                  <span
                    key={sc}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                  >
                    {SEAT_CLASS_META[sc].shortLabel}
                  </span>
                ))}
              </div>

              <Link
                href={`/search?from=${corridor.fromCode}&to=${corridor.toCode}${defaultDate ? `&date=${defaultDate}` : ""}`}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-600/25 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-400/25 dark:text-emerald-300 dark:hover:bg-emerald-500 dark:hover:text-slate-950"
              >
                Check Live Schedule
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
