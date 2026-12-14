"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown } from "lucide-react";
import {
  CLIENT_ADVANCE_BOOKING_DAYS,
  getDhakaBookingHorizonDates,
  type DhakaDateOption,
} from "@/lib/searchApi";

interface JourneyDatePickerProps {
  value: string;
  onChange: (ymd: string) => void;
}

export function JourneyDatePicker({ value, onChange }: JourneyDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState<DhakaDateOption[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDates(getDhakaBookingHorizonDates(CLIENT_ADVANCE_BOOKING_DAYS));
  }, []);

  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const selectedOption = useMemo(
    () => dates.find((d) => d.ymd === value),
    [dates, value]
  );

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
        <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        Journey Date
      </label>

      <button
        type="button"
        aria-label="Journey Date"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="rail-input flex items-center justify-between gap-2 text-left"
      >
        <div className="min-w-0 truncate">
          {selectedOption ? (
            <span className="flex items-center gap-1.5 truncate">
              <span className="font-semibold text-slate-900 dark:text-white">
                {selectedOption.weekdayShort}, {selectedOption.monthShort}{" "}
                {selectedOption.dayNumber}
              </span>
              {selectedOption.relativeLabel && (
                <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  {selectedOption.relativeLabel}
                </span>
              )}
            </span>
          ) : (
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {value}
            </span>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="surface-card absolute left-0 right-0 top-[calc(100%+6px)] z-50 min-w-[290px] rounded-2xl p-3 shadow-xl sm:left-auto sm:right-0 sm:w-[320px]">
          <div className="mb-2.5 flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              10-Day Advance Window
            </span>
            <span className="font-mono text-emerald-600 dark:text-emerald-400">
              Asia/Dhaka BST
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {dates.map((opt) => {
              const isSelected = opt.ymd === value;
              return (
                <button
                  key={opt.ymd}
                  type="button"
                  onClick={() => {
                    onChange(opt.ymd);
                    setOpen(false);
                  }}
                  className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                      : "border-slate-200/80 bg-white/80 text-slate-700 hover:border-emerald-500/50 hover:bg-emerald-500/10 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
                  }`}
                >
                  <span className="flex w-full items-center justify-between text-[10px] font-semibold opacity-80">
                    <span>{opt.weekdayShort}</span>
                    {opt.relativeLabel && (
                      <span
                        className={`rounded px-1 text-[9px] font-bold ${
                          isSelected
                            ? "bg-white/20 text-white dark:bg-slate-950/20 dark:text-slate-950"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {opt.relativeLabel === "Today" ? "Today" : "Tmrw"}
                      </span>
                    )}
                  </span>
                  <span className="font-mono mt-0.5 text-xs font-bold">
                    {opt.monthShort} {opt.dayNumber}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
