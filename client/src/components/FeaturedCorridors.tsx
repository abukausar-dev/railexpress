import { Clock, Route, TrainFront } from "lucide-react";
import { FEATURED_CORRIDORS } from "@/lib/stations";
import { formatBDT, SEAT_CLASS_META } from "@/types/railway";

export function FeaturedCorridors() {
  return (
    <section id="corridors" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
            Intercity Network
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Multi-Stop Express Corridors
          </h2>
        </div>
        <p className="max-w-md text-xs text-slate-400">
          Seats are tracked per route segment—allowing intermediate passengers to share non-overlapping legs on the same trip.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {FEATURED_CORRIDORS.map((corridor) => (
          <article
            key={corridor.id}
            className="glass-panel flex flex-col justify-between rounded-2xl p-5 transition hover:border-emerald-400/40"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <TrainFront className="h-3 w-3" />
                    Train #{corridor.trainNumber}
                  </span>
                  <h3 className="mt-2 text-lg font-bold text-white">
                    {corridor.trainName}
                  </h3>
                </div>
                <div className="text-right">
                  <span className="block text-[11px] text-slate-400">From</span>
                  <span className="text-lg font-bold text-emerald-300">
                    {formatBDT(corridor.startingFareBDT)}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-4 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Route className="h-3.5 w-3.5 text-emerald-400" />
                  {corridor.fromCode} → {corridor.toCode}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  {corridor.durationLabel}
                </span>
              </div>

              <ol className="mt-4 space-y-2 border-l border-emerald-500/30 pl-3.5">
                {corridor.stops.map((stop) => (
                  <li key={stop.code} className="relative flex items-center justify-between text-xs">
                    <span className="absolute -left-[19px] h-2 w-2 rounded-full bg-emerald-400" />
                    <span className="text-slate-200">
                      {stop.name}{" "}
                      <span className="text-slate-500">({stop.code})</span>
                    </span>
                    <span className="font-mono text-slate-400">{stop.timeOffsetLabel}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="mt-5 flex flex-wrap gap-1.5 border-t border-white/10 pt-4">
              {corridor.classes.map((sc) => (
                <span
                  key={sc}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300"
                >
                  {SEAT_CLASS_META[sc].shortLabel}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
