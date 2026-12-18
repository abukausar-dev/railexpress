"use client";

import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  Ticket,
  Trash2,
  TrainFront,
} from "lucide-react";
import { formatHoldCountdown } from "@/lib/bookingApi";
import {
  formatDhakaDateLabel,
  formatTimeUntilDeparture,
  getBookingRefundPreview,
  type BookingFilterTab,
  type PassengerDashboardStats,
} from "@/lib/bookingsHelpers";
import { formatDhakaTime } from "@/lib/searchApi";
import type { BookingDto, HoldDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

interface ActiveHoldBannerProps {
  hold: HoldDto;
  nowMs: number;
  releasing: boolean;
  onRelease: () => void;
}

export function ActiveHoldBanner({
  hold,
  nowMs,
  releasing,
  onRelease,
}: ActiveHoldBannerProps) {
  const countdown = formatHoldCountdown(hold.expiresAt, nowMs);
  if (countdown.expired) {
    return null;
  }

  return (
    <div className="mt-6 rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 dark:border-amber-400/35 dark:bg-amber-500/12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-200">
                Active Seat Hold
              </span>
              <span className="font-mono rounded-full bg-amber-600 px-2.5 py-0.5 text-xs font-bold text-white tabular-nums">
                {countdown.label} left
              </span>
            </div>
            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              #{hold.trainNumber} {hold.trainName} · {hold.fromStationCode} →{" "}
              {hold.toStationCode}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              Seats{" "}
              <span className="font-mono font-semibold">
                {hold.seatIds.join(", ")}
              </span>{" "}
              · Payable{" "}
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                {formatBDT(hold.totalAmountBDT)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRelease}
            disabled={releasing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-rose-400 hover:text-rose-700 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
          >
            {releasing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            Release Hold
          </button>
          <Link
            href="/checkout"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-500"
          >
            Resume Checkout
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

interface PassengerSummaryStripProps {
  stats: PassengerDashboardStats<BookingDto>;
  activeTab: BookingFilterTab;
  onSelectTab: (tab: BookingFilterTab) => void;
}

export function PassengerSummaryStrip({
  stats,
  activeTab,
  onSelectTab,
}: PassengerSummaryStripProps) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <button
        type="button"
        onClick={() => onSelectTab("UPCOMING")}
        className={`surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45 ${
          activeTab === "UPCOMING" ? "ring-2 ring-emerald-500/40" : ""
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>Upcoming</span>
          <TrainFront className="h-4 w-4 text-emerald-500" />
        </div>
        <div className="font-mono mt-2 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
          {stats.upcomingCount}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Active journeys
        </div>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab("PAST")}
        className={`surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45 ${
          activeTab === "PAST" ? "ring-2 ring-emerald-500/40" : ""
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>Completed</span>
          <CheckCircle2 className="h-4 w-4 text-sky-500" />
        </div>
        <div className="font-mono mt-2 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
          {stats.pastCount}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Past trips
        </div>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab("ALL")}
        className="surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45"
      >
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>Total Paid</span>
          <Banknote className="h-4 w-4 text-emerald-500" />
        </div>
        <div className="font-mono mt-2 text-xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-300">
          {formatBDT(stats.totalSpentBDT)}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Active & completed fares
        </div>
      </button>

      <button
        type="button"
        onClick={() => onSelectTab("CANCELLED")}
        className={`surface-card rounded-2xl p-4 text-left transition hover:border-amber-500/45 ${
          activeTab === "CANCELLED" ? "ring-2 ring-amber-500/40" : ""
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span>Refunded</span>
          <RotateCcw className="h-4 w-4 text-amber-500" />
        </div>
        <div className="font-mono mt-2 text-xl font-extrabold text-amber-600 tabular-nums dark:text-amber-300">
          {formatBDT(stats.totalRefundedBDT)}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          {stats.cancelledCount} cancelled PNR(s)
        </div>
      </button>
    </div>
  );
}

interface NextDepartureCardProps {
  booking: BookingDto;
  nowMs: number;
  onReschedule: (booking: BookingDto) => void;
}

export function NextDepartureCard({
  booking,
  nowMs,
  onReschedule,
}: NextDepartureCardProps) {
  const timeLeft = formatTimeUntilDeparture(booking.boardingDepartureAt, nowMs);
  const preview = getBookingRefundPreview(booking, nowMs);

  return (
    <div className="mt-6 rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/10 via-white to-teal-500/5 p-5 shadow-xs dark:border-emerald-400/30 dark:from-emerald-500/15 dark:via-slate-900/80 dark:to-teal-500/10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950">
              <CalendarClock className="h-3 w-3" />
              Next Departure in {timeLeft}
            </span>
            <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
              {booking.pnr}
            </span>
          </div>

          <h2 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
            #{booking.trainNumber} {booking.trainName} ·{" "}
            {booking.fromStationCode} → {booking.toStationCode}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            {formatDhakaDateLabel(booking.boardingDepartureAt)} at{" "}
            <span className="font-mono font-bold">
              {formatDhakaTime(booking.boardingDepartureAt)} BST
            </span>{" "}
            · Seats{" "}
            <span className="font-mono font-bold">
              {booking.seatIds.join(", ")}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {preview.eligible && (
            <button
              type="button"
              onClick={() => onReschedule(booking)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-white px-3.5 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-50 dark:border-sky-400/30 dark:bg-white/5 dark:text-sky-300"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Reschedule
            </button>
          )}
          <Link
            href={`/bookings/${encodeURIComponent(booking.pnr)}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Ticket className="h-3.5 w-3.5" />
            Open QR Ticket
          </Link>
        </div>
      </div>
    </div>
  );
}
