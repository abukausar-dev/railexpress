"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import { filterStations } from "@/lib/searchApi";
import type { StationOption } from "@/types/railway";

interface StationComboboxProps {
  label: string;
  value: string;
  stations: readonly StationOption[];
  otherStationCode?: string;
  accent?: "emerald" | "amber";
  onChange: (code: string) => void;
}

export function StationCombobox({
  label,
  value,
  stations,
  otherStationCode,
  accent = "emerald",
  onChange,
}: StationComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedStation = useMemo(
    () => stations.find((s) => s.code === value),
    [stations, value]
  );

  const filteredStations = useMemo(
    () => filterStations(stations, query),
    [stations, query]
  );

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

  useEffect(() => {
    if (open) {
      setQuery("");
      searchInputRef.current?.focus();
    }
  }, [open]);

  const pinColor =
    accent === "amber"
      ? "text-amber-600 dark:text-amber-400"
      : "text-emerald-600 dark:text-emerald-400";

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
        <MapPin className={`h-3.5 w-3.5 ${pinColor}`} />
        {label}
      </label>

      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
        className="rail-input flex items-center justify-between gap-2 text-left"
      >
        <div className="min-w-0 flex-1 truncate">
          {selectedStation ? (
            <span className="flex items-center gap-2">
              <span className="truncate font-semibold text-slate-900 dark:text-white">
                {selectedStation.name}
              </span>
              <span className="font-mono shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                {selectedStation.code}
              </span>
            </span>
          ) : (
            <span className="text-slate-400">Select station</span>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="surface-card absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-2xl p-2 shadow-xl">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search station or code..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>

          <ul
            role="listbox"
            aria-label={label}
            className="max-h-56 space-y-1 overflow-y-auto pr-0.5"
          >
            {filteredStations.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching station found.
              </li>
            ) : (
              filteredStations.map((station) => {
                const isSelected = station.code === value;
                const isOpposite = station.code === otherStationCode;

                return (
                  <li key={station.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={isOpposite}
                      onClick={() => {
                        onChange(station.code);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition ${
                        isSelected
                          ? "bg-emerald-500/12 font-semibold text-emerald-800 dark:text-emerald-200"
                          : isOpposite
                            ? "cursor-not-allowed opacity-45"
                            : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{station.name}</p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {station.city} · {station.division} Division
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {station.code}
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
