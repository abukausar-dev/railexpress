"use client";

import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Info,
  TrainFront,
} from "lucide-react";
import type {
  AdminAttentionItem,
  TrainOccupancyRow,
} from "@/lib/adminHelpers";
import type { AdminAnalyticsDto } from "@/types/admin";
import { formatBDT } from "@/types/railway";

interface AdminAttentionStripProps {
  items: readonly AdminAttentionItem[];
  onNavigateTab: (tab: "TRIPS" | "BOOKINGS" | "AUDIT") => void;
}

export function AdminAttentionStrip({
  items,
  onNavigateTab,
}: AdminAttentionStripProps) {
  if (items.length === 0) {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        All scheduled trips are operating normally — no maintenance seat blocks or urgent alerts.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {items.map((item) => {
        const isWarn = item.severity === "warning";
        return (
          <div
            key={item.id}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
              isWarn
                ? "border-amber-500/35 bg-amber-500/10 dark:border-amber-400/30"
                : "border-sky-500/30 bg-sky-500/8 dark:border-sky-400/25"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {isWarn ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              )}
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {item.title}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {item.detail}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab(item.targetTab)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
            >
              {item.actionLabel}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

interface AdminVisualAnalyticsProps {
  analytics: AdminAnalyticsDto;
  occupancyRows: readonly TrainOccupancyRow[];
  onJumpToTrips: () => void;
}

export function AdminVisualAnalytics({
  analytics,
  occupancyRows,
  onJumpToTrips,
}: AdminVisualAnalyticsProps) {
  const gross = Math.max(0, analytics.grossRevenueBDT);
  const netPct =
    gross > 0 ? Math.min(100, Math.round((analytics.netRevenueBDT / gross) * 100)) : 100;
  const refundPct = gross > 0 ? Math.max(0, 100 - netPct) : 0;

  const totalBookings =
    analytics.bookingsByStatus.CONFIRMED +
    analytics.bookingsByStatus.CANCELLED_BY_USER +
    analytics.bookingsByStatus.CANCELLED_BY_ADMIN;
  const confirmedPct =
    totalBookings > 0
      ? Math.round((analytics.bookingsByStatus.CONFIRMED / totalBookings) * 100)
      : 0;
  const userCancelPct =
    totalBookings > 0
      ? Math.round(
          (analytics.bookingsByStatus.CANCELLED_BY_USER / totalBookings) * 100,
        )
      : 0;
  const adminCancelPct = Math.max(0, 100 - confirmedPct - userCancelPct);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Revenue & Booking Status Mix */}
      <div className="surface-card rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <BarChart3 className="h-4 w-4 text-emerald-500" />
            Revenue Retention & Booking Mix
          </h2>
          <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-300">
            {netPct}% Retained
          </span>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <div className="mb-1.5 flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Net {formatBDT(analytics.netRevenueBDT)}</span>
              <span>Refunded {formatBDT(analytics.totalRefundedBDT)}</span>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div
                style={{ width: `${netPct}%` }}
                className="bg-emerald-500 transition-all"
              />
              {refundPct > 0 && (
                <div
                  style={{ width: `${refundPct}%` }}
                  className="bg-amber-500 transition-all"
                />
              )}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Confirmed ({analytics.bookingsByStatus.CONFIRMED})</span>
              <span>User Cancel ({analytics.bookingsByStatus.CANCELLED_BY_USER})</span>
              <span>Admin Cancel ({analytics.bookingsByStatus.CANCELLED_BY_ADMIN})</span>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              {totalBookings > 0 && (
                <>
                  <div
                    style={{ width: `${confirmedPct}%` }}
                    className="bg-emerald-500 transition-all"
                  />
                  <div
                    style={{ width: `${userCancelPct}%` }}
                    className="bg-amber-400 transition-all"
                  />
                  <div
                    style={{ width: `${adminCancelPct}%` }}
                    className="bg-rose-500 transition-all"
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fleet Occupancy by Train */}
      <div className="surface-card rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <TrainFront className="h-4 w-4 text-emerald-500" />
            Scheduled Occupancy by Train
          </h2>
          <button
            type="button"
            onClick={onJumpToTrips}
            className="text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Manage Trips →
          </button>
        </div>

        {occupancyRows.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            No scheduled trips found in the current window.
          </p>
        ) : (
          <div className="mt-3.5 space-y-3">
            {occupancyRows.slice(0, 5).map((row) => (
              <div key={row.trainNumber}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    #{row.trainNumber} {row.trainName}
                    <span className="ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      ({row.scheduledTrips} trips
                      {row.blockedSeats > 0 ? ` · ${row.blockedSeats} blocked` : ""})
                    </span>
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                    {row.occupancyPct}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                  <div
                    style={{ width: `${row.occupancyPct}%` }}
                    className={`h-full rounded-full transition-all ${
                      row.occupancyPct >= 75
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
