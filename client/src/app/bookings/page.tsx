"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Search,
  Ticket,
  TrainFront,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { cancelBookingByPnr, fetchMyBookings } from "@/lib/bookingApi";
import {
  categorizeBooking,
  filterBookingsByTab,
  formatDhakaDateLabel,
  getBookingRefundPreview,
  type BookingFilterTab,
} from "@/lib/bookingsHelpers";
import { formatDhakaTime } from "@/lib/searchApi";
import type { BookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

const FILTER_TABS: ReadonlyArray<{ id: BookingFilterTab; label: string }> = [
  { id: "ALL", label: "All Bookings" },
  { id: "UPCOMING", label: "Upcoming" },
  { id: "PAST", label: "Past Journeys" },
  { id: "CANCELLED", label: "Cancelled" },
];

export default function MyBookingsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();

  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<BookingFilterTab>("ALL");
  const [cancelTarget, setCancelTarget] = useState<BookingDto | null>(null);
  const [cancellingPnr, setCancellingPnr] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMyBookings();
      if (res.success) {
        setBookings(res.data.bookings);
        setNowMs(Date.now());
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Network error while loading your bookings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    void loadBookings();
  }, [authLoading, user, router, loadBookings]);

  const counts = useMemo(() => {
    let upcoming = 0;
    let past = 0;
    let cancelled = 0;
    for (const b of bookings) {
      const category = categorizeBooking(b, nowMs);
      if (category === "UPCOMING") upcoming += 1;
      else if (category === "PAST") past += 1;
      else cancelled += 1;
    }
    return {
      ALL: bookings.length,
      UPCOMING: upcoming,
      PAST: past,
      CANCELLED: cancelled,
    };
  }, [bookings, nowMs]);

  const visibleBookings = useMemo(
    () => filterBookingsByTab(bookings, activeTab, nowMs),
    [bookings, activeTab, nowMs],
  );

  const refundPreview = useMemo(() => {
    if (!cancelTarget) return null;
    return getBookingRefundPreview(cancelTarget, nowMs);
  }, [cancelTarget, nowMs]);

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setCancellingPnr(cancelTarget.pnr);
    try {
      const res = await cancelBookingByPnr(cancelTarget.pnr);
      if (!res.success) {
        toast.error("Cancellation failed", res.error.message);
        return;
      }

      const updated = res.data.booking;
      setBookings((prev) =>
        prev.map((item) => (item.pnr === updated.pnr ? updated : item)),
      );
      setCancelTarget(null);
      toast.success(
        `Ticket ${updated.pnr} cancelled`,
        `Refund of ${formatBDT(res.data.refundAmountBDT)} (${res.data.refundPercentage}%) processed & seats released.`,
      );
    } catch {
      toast.error(
        "Cancellation failed",
        "Network error while cancelling your booking.",
      );
    } finally {
      setCancellingPnr(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              <Ticket className="h-3.5 w-3.5" />
              Passenger Dashboard
            </span>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              My Bookings & E-Tickets
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Manage confirmed journeys, download tamper-proof QR tickets, or cancel for an instant tiered refund.
            </p>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Search className="h-3.5 w-3.5" />
            Book New Journey
          </Link>
        </div>

        {/* Summary & Filter Tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {FILTER_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  isActive
                    ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-700 shadow-xs dark:border-emerald-400/50 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-600 hover:border-emerald-500/30 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums dark:bg-white/10 dark:text-slate-200">
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Main Content */}
        {authLoading || loading ? (
          <div className="surface-card mt-8 flex items-center justify-center gap-3 rounded-3xl p-12 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
            Loading your bookings...
          </div>
        ) : error ? (
          <div className="surface-card mt-8 rounded-3xl p-8 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
            <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
              Could not load bookings
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => void loadBookings()}
              className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
            >
              Try Again
            </button>
          </div>
        ) : visibleBookings.length === 0 ? (
          <div className="surface-card mt-8 rounded-3xl p-12 text-center">
            <TrainFront className="mx-auto h-10 w-10 text-slate-400 dark:text-slate-500" />
            <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
              {bookings.length === 0
                ? "You have no bookings yet"
                : "No bookings match this filter"}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {bookings.length === 0
                ? "Search intercity trains across Bangladesh and reserve seats in 3D."
                : "Switch tabs above to inspect your other journeys."}
            </p>
            {bookings.length === 0 && (
              <Link
                href="/"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
              >
                Explore Trains
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {visibleBookings.map((booking) => {
              const category = categorizeBooking(booking, nowMs);
              const preview = getBookingRefundPreview(booking, nowMs);

              return (
                <article
                  key={booking.pnr}
                  className="surface-card overflow-hidden rounded-3xl p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-white/10">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-900 dark:bg-white/10 dark:text-white">
                          {booking.pnr}
                        </span>
                        {category === "CANCELLED" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            <XCircle className="h-3 w-3" />
                            {booking.status}
                          </span>
                        ) : category === "PAST" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300">
                            <CalendarClock className="h-3 w-3" />
                            COMPLETED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            CONFIRMED
                          </span>
                        )}
                      </div>
                      <h2 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
                        #{booking.trainNumber} {booking.trainName}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Journey Date: {formatDhakaDateLabel(booking.boardingDepartureAt)} (BST)
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Total Fare
                      </span>
                      <span className="font-mono text-xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-300">
                        {formatBDT(booking.totalAmountBDT)}
                      </span>
                      {booking.refundAmountBDT > 0 && (
                        <span className="mt-1 block text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Refunded {formatBDT(booking.refundAmountBDT)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Leg + Seats Row */}
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-center">
                    <div className="surface-subtle flex items-center justify-between gap-3 rounded-2xl p-3.5 sm:col-span-6">
                      <div>
                        <span className="font-mono text-base font-bold text-slate-900 dark:text-white">
                          {formatDhakaTime(booking.boardingDepartureAt)}
                        </span>
                        <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {booking.fromStationName} ({booking.fromStationCode})
                        </span>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div className="text-right">
                        <span className="font-mono text-base font-bold text-slate-900 dark:text-white">
                          {formatDhakaTime(booking.alightingArrivalAt)}
                        </span>
                        <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {booking.toStationName} ({booking.toStationCode})
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-6">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Seats ({booking.seatIds.length}) ·{" "}
                        {booking.passengers.map((p) => p.name).join(", ")}
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {booking.seatIds.map((seatId) => (
                          <span
                            key={seatId}
                            className="font-mono rounded-lg bg-emerald-500/12 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                          >
                            {seatId}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {category === "UPCOMING" ? (
                        preview.eligible ? (
                          <span>
                            Cancel now for{" "}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {preview.refundPercentage}% refund
                            </strong>{" "}
                            ({formatBDT(preview.refundAmountBDT)}).
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300">
                            Cancellation window closed (&lt; 2h before boarding departure).
                          </span>
                        )
                      ) : category === "CANCELLED" && booking.cancelledAt ? (
                        <span>
                          Cancelled on {formatDhakaDateLabel(booking.cancelledAt)} at{" "}
                          {formatDhakaTime(booking.cancelledAt)} BST
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {category === "UPCOMING" && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(booking)}
                          disabled={!preview.eligible}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-400/30 dark:text-rose-300"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel Ticket
                        </button>
                      )}
                      <Link
                        href={`/bookings/${encodeURIComponent(booking.pnr)}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                      >
                        View E-Ticket
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Whole-PNR Cancellation Confirmation Modal */}
      {cancelTarget && refundPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-modal-title"
        >
          <div className="surface-card w-full max-w-md rounded-3xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="cancel-modal-title"
                    className="text-base font-extrabold text-slate-900 dark:text-white"
                  >
                    Cancel Entire PNR {cancelTarget.pnr}?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    #{cancelTarget.trainNumber} {cancelTarget.trainName} ·{" "}
                    {cancelTarget.seatIds.join(", ")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                disabled={cancellingPnr !== null}
                aria-label="Close cancellation dialog"
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="surface-subtle mt-5 space-y-2.5 rounded-2xl p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Original Fare Paid</span>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatBDT(cancelTarget.totalAmountBDT)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  Refund Tier (&ge; 2h rule)
                </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300">
                  {refundPreview.refundPercentage}% Refund
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Cancellation Fee</span>
                <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-300">
                  -{formatBDT(refundPreview.cancellationFeeBDT)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200/80 pt-2.5 text-sm dark:border-white/10">
                <span className="font-bold text-slate-900 dark:text-white">
                  Refund Amount
                </span>
                <span className="font-mono font-extrabold tabular-nums text-emerald-600 dark:text-emerald-300">
                  {formatBDT(refundPreview.refundAmountBDT)}
                </span>
              </div>
            </div>

            {!refundPreview.eligible ? (
              <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-medium text-amber-800 dark:text-amber-200">
                {refundPreview.reason}
              </p>
            ) : (
              <p className="mt-4 text-xs text-slate-600 dark:text-slate-400">
                Confirming cancels all {cancelTarget.seatIds.length} seat(s) on this PNR immediately and voids the QR boarding pass.
              </p>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                disabled={cancellingPnr !== null}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
              >
                Keep Ticket
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                disabled={!refundPreview.eligible || cancellingPnr !== null}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {cancellingPnr === cancelTarget.pnr ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Cancelling...
                  </>
                ) : (
                  <>Confirm Cancellation</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
