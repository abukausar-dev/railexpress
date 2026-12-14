"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Sparkles, Users } from "lucide-react";
import { buildSearchPath, getDhakaDatePlusDays } from "@/lib/searchApi";
import { SeatClassSchema, type SeatClass } from "@/types/api";
import { SEAT_CLASS_META, formatBDT } from "@/types/railway";

const CLASS_EXPERIENCE: Record<
  SeatClass,
  {
    coachCode: string;
    layout: string;
    capacity: string;
    highlights: string[];
  }
> = {
  AC_BERTH: {
    coachCode: "Coach KA",
    layout: "2+2 Sleeper Cabins",
    capacity: "24 Berths / Coach",
    highlights: [
      "Private air-conditioned sleeper berths",
      "Clean linen, pillow & personal reading lamp",
      "Best for overnight DAC → CXB or CGP corridors",
    ],
  },
  AC_CHAIR: {
    coachCode: "Coach KHA",
    layout: "2+2 Executive Recline",
    capacity: "40 Seats / Coach",
    highlights: [
      "Wide panoramic windows & tinted glass",
      "Climate-controlled executive cushioning",
      "Reclining backrest with generous legroom",
    ],
  },
  FIRST_CHAIR: {
    coachCode: "Coach GA",
    layout: "2+2 Comfort Seating",
    capacity: "40 Seats / Coach",
    highlights: [
      "Balanced intercity comfort & fare value",
      "Dedicated overhead luggage racks & outlets",
      "Ideal for medium-distance intermediate stops",
    ],
  },
  SHOVAN_CHAIR: {
    coachCode: "Coach GHA",
    layout: "2+2 Intercity Seating",
    capacity: "48 Seats / Coach",
    highlights: [
      "Most affordable integer BDT fares",
      "High capacity with frequent window seats",
      "Fast boarding for regional commuter legs",
    ],
  },
};

export function CoachFleetShowcase() {
  const [selectedClass, setSelectedClass] = useState<SeatClass>("AC_CHAIR");
  const [defaultDate, setDefaultDate] = useState<string | null>(null);

  useEffect(() => {
    setDefaultDate(getDhakaDatePlusDays(1));
  }, []);

  const meta = SEAT_CLASS_META[selectedClass];
  const experience = CLASS_EXPERIENCE[selectedClass];
  const sampleFare320Km = Math.round((320 * meta.perKmRateBDT) / 5) * 5;
  const searchHref = defaultDate
    ? buildSearchPath({
        from: "DAC",
        to: "CGP",
        date: defaultDate,
        seatClass: selectedClass,
      })
    : `/search?from=DAC&to=CGP&seatClass=${selectedClass}`;

  return (
    <section id="classes" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">
            Interactive Coach Fleet
          </span>
          <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Explore Cabin Classes & Per-Km Rates
          </h2>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Inspect seat layouts and distance-based BDT pricing across all four coach classes before selecting seats in 3D.
        </p>
      </div>

      <div className="surface-card grid grid-cols-1 overflow-hidden rounded-3xl lg:grid-cols-12">
        {/* Left Class Tabs */}
        <div className="divide-y divide-slate-200/80 border-b border-slate-200/80 lg:col-span-5 lg:border-b-0 lg:border-r dark:divide-white/10 dark:border-white/10">
          {SeatClassSchema.options.map((sc) => {
            const itemMeta = SEAT_CLASS_META[sc];
            const itemExp = CLASS_EXPERIENCE[sc];
            const active = sc === selectedClass;

            return (
              <button
                key={sc}
                type="button"
                onClick={() => setSelectedClass(sc)}
                className={`flex w-full items-center justify-between gap-3 px-6 py-4 text-left transition ${
                  active
                    ? "bg-emerald-500/10 dark:bg-emerald-500/12"
                    : "hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      {itemExp.coachCode}
                    </span>
                    <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      {itemMeta.shortLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {itemExp.layout}
                  </p>
                </div>

                <span className="font-mono shrink-0 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {formatBDT(itemMeta.perKmRateBDT * 100)} / 100km
                </span>
              </button>
            );
          })}
        </div>

        {/* Right Cabin Preview Detail */}
        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                {experience.coachCode} · {meta.label}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {experience.capacity}
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {meta.description}
            </p>

            <ul className="mt-5 space-y-2.5">
              {experience.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80 pt-5 dark:border-white/10">
            <div>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Sample Dhaka → Chattogram (320 km)
              </span>
              <span className="font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
                {formatBDT(sampleFare320Km)}
              </span>
            </div>

            <Link
              href={searchHref}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              Search {meta.shortLabel} Trips
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
