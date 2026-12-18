"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Loader2,
  Lock,
  Unlock,
  XCircle,
} from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import {
  cancelAdminTrip,
  fetchAdminTripDetail,
  generateAdminTrips,
  toggleAdminSeatBlocks,
} from "@/lib/adminApi";
import { getDhakaDatePlusDays, getDhakaYmd } from "@/lib/searchApi";
import type { AdminTripDetailDto, AdminTripSummaryDto } from "@/types/admin";

interface AdminTripsTabProps {
  trips: AdminTripSummaryDto[];
  onRefresh: () => Promise<void>;
}

export function AdminTripsTab({ trips, onRefresh }: AdminTripsTabProps) {
  const toast = useToast();
  const [startDate, setStartDate] = useState(() => getDhakaYmd());
  const [endDate, setEndDate] = useState(() => getDhakaDatePlusDays(10));
  const [generating, setGenerating] = useState(false);

  const [selectedTrip, setSelectedTrip] = useState<AdminTripDetailDto | null>(null);
  const [selectedCoachCode, setSelectedCoachCode] = useState<string>("");
  const [loadingTripId, setLoadingTripId] = useState<string | null>(null);
  const [togglingSeatId, setTogglingSeatId] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<AdminTripSummaryDto | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancellingTripId, setCancellingTripId] = useState<string | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await generateAdminTrips({ startDate, endDate });
      if (!res.success) {
        toast.error("Trip generation failed", res.error.message);
        return;
      }
      toast.success(
        `Generated ${res.data.createdCount} trip(s)`,
        `Skipped ${res.data.skippedCount} existing snapshot(s) safely.`,
      );
      await onRefresh();
    } catch {
      toast.error("Trip generation failed", "Network error while generating trips.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleInspectSeats(tripId: string) {
    setLoadingTripId(tripId);
    try {
      const res = await fetchAdminTripDetail(tripId);
      if (!res.success) {
        toast.error("Could not load trip seats", res.error.message);
        return;
      }
      setSelectedTrip(res.data.trip);
      setSelectedCoachCode((prev) =>
        res.data.trip.seats.some((s) => s.coachCode === prev)
          ? prev
          : (res.data.trip.seats[0]?.coachCode ?? ""),
      );
    } catch {
      toast.error("Could not load trip seats", "Network error.");
    } finally {
      setLoadingTripId(null);
    }
  }

  async function handleToggleSeatBlock(seatId: string, nextBlocked: boolean) {
    if (!selectedTrip) return;
    setTogglingSeatId(seatId);
    try {
      const res = await toggleAdminSeatBlocks(selectedTrip.id, [seatId], nextBlocked);
      if (!res.success) {
        toast.error("Seat update blocked", res.error.message);
        return;
      }
      toast.success(
        nextBlocked ? `Seat ${seatId} blocked` : `Seat ${seatId} unblocked`,
        nextBlocked
          ? "Maintenance block applied; holds cannot select this seat."
          : "Seat returned to active saleable inventory.",
      );
      await Promise.all([handleInspectSeats(selectedTrip.id), onRefresh()]);
    } catch {
      toast.error("Seat update failed", "Network error.");
    } finally {
      setTogglingSeatId(null);
    }
  }

  async function handleCancelTrip() {
    if (!cancelTarget) return;
    setCancellingTripId(cancelTarget.id);
    try {
      const res = await cancelAdminTrip(cancelTarget.id, cancelReason.trim() || undefined);
      if (!res.success) {
        toast.error("Trip cancellation failed", res.error.message);
        return;
      }
      toast.success(
        `Trip #${res.data.trainNumber} cancelled`,
        `100% refunded ${res.data.cancelledBookingCount} booking(s) (৳${res.data.totalRefundedBDT}) & cleared ${res.data.clearedHoldCount} hold(s).`,
      );
      setCancelTarget(null);
      setCancelReason("");
      if (selectedTrip?.id === cancelTarget.id) {
        setSelectedTrip(null);
      }
      await onRefresh();
    } catch {
      toast.error("Trip cancellation failed", "Network error.");
    } finally {
      setCancellingTripId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Generate Daily Trips Bar */}
      <form
        onSubmit={(e) => void handleGenerate(e)}
        className="surface-card flex flex-wrap items-end justify-between gap-4 rounded-3xl p-5"
      >
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Idempotent Trip Schedule Generator
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Creates missing daily trips across active trains without overwriting existing bookings.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rail-input rounded-xl px-3 py-2 text-xs font-mono"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rail-input rounded-xl px-3 py-2 text-xs font-mono"
              required
            />
          </div>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CalendarPlus className="h-3.5 w-3.5" />
            )}
            Generate Trips
          </button>
        </div>
      </form>

      {/* Trips List */}
      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Train & Route</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Seats (Booked / Blocked)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {trips.map((trip) => (
                <tr key={trip.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <td className="font-mono px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    {trip.journeyDate}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-bold text-slate-900 dark:text-white">
                      #{trip.trainNumber} {trip.trainName}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {trip.routeLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {trip.status === "SCHEDULED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        SCHEDULED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        <XCircle className="h-3 w-3" />
                        CANCELLED
                      </span>
                    )}
                  </td>
                  <td className="font-mono px-4 py-3 text-slate-700 dark:text-slate-300">
                    {trip.bookedSeatInstances}/{trip.totalSeats} booked · {trip.blockedSeats} blocked
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => void handleInspectSeats(trip.id)}
                        disabled={loadingTripId === trip.id || trip.status !== "SCHEDULED"}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-emerald-500/40 disabled:opacity-45 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                      >
                        {loadingTripId === trip.id ? "Loading..." : "Manage Seats"}
                      </button>
                      {trip.status === "SCHEDULED" && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(trip)}
                          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-500/20 dark:border-rose-400/30 dark:text-rose-300"
                        >
                          Cancel Trip
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Seat Maintenance Panel */}
      {selectedTrip && (
        <div className="surface-card rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Seat Maintenance Inspector — #{selectedTrip.trainNumber} ({selectedTrip.journeyDate})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any unbooked seat to toggle maintenance lock. Booked seats cannot be blocked.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTrip(null)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/15 dark:text-slate-300"
            >
              Close Inspector
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {Array.from(new Set(selectedTrip.seats.map((s) => s.coachCode))).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedCoachCode(code)}
                className={`rounded-xl border px-3 py-1 font-mono text-xs font-bold transition ${
                  selectedCoachCode === code
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-600 hover:border-emerald-500/30 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                }`}
              >
                Coach {code}
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-8 md:grid-cols-10">
            {selectedTrip.seats
              .filter((seat) => !selectedCoachCode || seat.coachCode === selectedCoachCode)
              .map((seat) => {
              const disabled =
                seat.hasBookedReservation ||
                seat.hasActiveLock ||
                togglingSeatId === seat.seatId;
              return (
                <button
                  key={seat.seatId}
                  type="button"
                  disabled={disabled}
                  onClick={() => void handleToggleSeatBlock(seat.seatId, !seat.blocked)}
                  title={
                    seat.hasBookedReservation
                      ? "Confirmed booking active"
                      : seat.hasActiveLock
                        ? "Passenger hold active"
                        : seat.blocked
                          ? "Click to unblock"
                          : "Click to block for maintenance"
                  }
                  className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2 font-mono text-[11px] font-bold transition ${
                    seat.hasBookedReservation || seat.hasActiveLock
                      ? "cursor-not-allowed border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300"
                      : seat.blocked
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  }`}
                >
                  {seat.blocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3 opacity-60" />}
                  {seat.seatId}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Cancel Trip Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-card w-full max-w-md rounded-3xl p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Cancel Trip #{cancelTarget.trainNumber}?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {cancelTarget.journeyDate} · {cancelTarget.routeLabel}
                </p>
              </div>
            </div>

            <p className="mt-4 text-xs text-slate-600 dark:text-slate-300">
              All confirmed PNRs on this trip will transition to{" "}
              <strong>CANCELLED_BY_ADMIN</strong> with an automatic <strong>100% refund</strong>{" "}
              and all active seat holds will be cleared inside an ACID transaction.
            </p>

            <div className="mt-4">
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Cancellation Reason (logged in audit_logs)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Track maintenance / cyclone advisory"
                className="rail-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                disabled={cancellingTripId !== null}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => void handleCancelTrip()}
                disabled={cancellingTripId !== null}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {cancellingTripId === cancelTarget.id ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Cancelling Trip...
                  </>
                ) : (
                  <>Confirm 100% Refund Cancel</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
