"use client";

import { Check } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";

interface BookingProgressBarProps {
  currentStep: 1 | 2 | 3 | 4;
}

export function BookingProgressBar({ currentStep }: BookingProgressBarProps) {
  const { t } = useLocale();
  const steps = [
    { num: 1, label: t.steps.search },
    { num: 2, label: t.steps.seats },
    { num: 3, label: t.steps.checkout },
    { num: 4, label: t.steps.ticket },
  ] as const;

  return (
    <nav
      aria-label="Booking progress"
      className="surface-card mb-6 rounded-2xl px-4 py-3 print:hidden"
    >
      <ol className="grid grid-cols-4 gap-2">
        {steps.map((step) => {
          const done = step.num < currentStep;
          const active = step.num === currentStep;
          return (
            <li
              key={step.num}
              className="flex items-center gap-2 text-xs font-semibold"
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition ${
                  done
                    ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950"
                    : active
                      ? "border-2 border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300"
                      : "border border-slate-300 bg-slate-100 text-slate-500 dark:border-white/15 dark:bg-white/5 dark:text-slate-400"
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : step.num}
              </span>
              <span
                className={`truncate ${
                  active
                    ? "font-bold text-slate-900 dark:text-white"
                    : done
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
