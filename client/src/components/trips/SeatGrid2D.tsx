"use client";

import { ArrowUp } from "lucide-react";
import type { TripCoachDto, TripSeatDto } from "@/types/search";

interface SeatGrid2DProps {
  coach: TripCoachDto;
  selectedSeatIds: string[];
  onToggleSeat: (seat: TripSeatDto) => void;
  bookable: boolean;
}

export function SeatGrid2D({
  coach,
  selectedSeatIds,
  onToggleSeat,
  bookable,
}: SeatGrid2DProps) {
  const selectedSet = new Set(selectedSeatIds);

  const rows = Array.from({ length: coach.rows }, (_, rowIdx) => {
    const rowSeats = coach.seats
      .filter((s) => s.row === rowIdx)
      .sort((a, b) => a.col - b.col);
    return { rowIdx, rowSeats };
  });

  const leftColLimit = Math.floor(coach.cols / 2);

  return (
    <div className="flex h-full w-full flex-col items-center overflow-y-auto px-4 py-6">
      <div className="mb-4 flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
        <ArrowUp className="h-3.5 w-3.5" />
        Direction of Travel (Locomotive Ahead)
      </div>

      <div className="w-full max-w-md space-y-2.5 rounded-3xl border border-slate-200/80 bg-white/85 p-5 shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
        {rows.map(({ rowIdx, rowSeats }) => {
          const leftSeats = rowSeats.filter((s) => s.col < leftColLimit);
          const rightSeats = rowSeats.filter((s) => s.col >= leftColLimit);

          const renderSeatButton = (seat: TripSeatDto) => {
            const isSelected = selectedSet.has(seat.seatId);
            const isAvailable = seat.status === "AVAILABLE";
            const disabled = !isAvailable || (!bookable && !isSelected);

            let stateClasses =
              "border-emerald-600/35 bg-emerald-50 text-emerald-900 hover:border-emerald-600 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-100 dark:hover:bg-emerald-500/20";

            if (isSelected) {
              stateClasses =
                "border-emerald-600 bg-emerald-600 text-white shadow-sm shadow-emerald-600/25 dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950";
            } else if (seat.status === "LOCKED") {
              stateClasses =
                "cursor-not-allowed border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300";
            } else if (seat.status === "BOOKED") {
              stateClasses =
                "cursor-not-allowed border-slate-300 bg-slate-200/80 text-slate-500 dark:border-white/10 dark:bg-white/10 dark:text-slate-500";
            } else if (seat.status === "BLOCKED") {
              stateClasses =
                "cursor-not-allowed border-slate-400/50 bg-slate-300/70 text-slate-600 line-through dark:border-white/10 dark:bg-slate-800 dark:text-slate-500";
            }

            return (
              <button
                key={seat.seatId}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                aria-label={`Seat ${seat.seatId}${seat.isWindow ? " Window" : ""}, ${isSelected ? "Selected" : seat.status}`}
                onClick={() => onToggleSeat(seat)}
                className={`relative flex h-11 min-w-[66px] flex-1 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition ${stateClasses}`}
              >
                <span className="font-mono text-[11px] font-bold">
                  {seat.seatId.split("-")[1] ?? seat.seatId}
                </span>
                {seat.isWindow && (
                  <span className="text-[9px] font-medium opacity-75">Win</span>
                )}
              </button>
            );
          };

          return (
            <div key={rowIdx} className="flex items-center gap-2">
              <span className="font-mono w-6 text-right text-[10px] font-semibold text-slate-400">
                R{rowIdx + 1}
              </span>
              <div className="flex flex-1 gap-2">{leftSeats.map(renderSeatButton)}</div>
              <div className="w-6 text-center text-[10px] font-medium text-slate-300 dark:text-slate-600">
                |
              </div>
              <div className="flex flex-1 gap-2">{rightSeats.map(renderSeatButton)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
