"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Loader2, Scissors, X } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { useToast } from "@/components/ToastProvider";
import { cancelBookingSeats, rescheduleBooking } from "@/lib/bookingApi";
import { getBookingRefundPreview } from "@/lib/bookingsHelpers";
import {
  CLIENT_ADVANCE_BOOKING_DAYS,
  fetchTripSeats,
  formatDhakaTime,
  getDhakaDatePlusDays,
  getDhakaYmd,
  searchTrains,
} from "@/lib/searchApi";
import type { BookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";
import type { SearchTripDto, TripSeatMapDto } from "@/types/search";

interface PartialCancelModalProps {
  booking: BookingDto;
  nowMs: number;
  onClose: () => void;
  onUpdated: (booking: BookingDto) => void;
}

export function PartialCancelModal({
  booking,
  nowMs,
  onClose,
  onUpdated,
}: PartialCancelModalProps) {
  const { t } = useLocale();
  const toast = useToast();
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => {
    const base = getBookingRefundPreview(booking, nowMs);
    const ratio =
      booking.seatIds.length > 0
        ? selectedSeats.length / booking.seatIds.length
        : 0;
    const cancelledFare = Math.round(booking.totalAmountBDT * ratio);
    const refundBDT = Math.round((cancelledFare * base.refundPercentage) / 100);
    return {
      eligible: base.eligible,
      refundPercentage: base.refundPercentage,
      cancelledFare,
      refundBDT,
    };
  }, [booking, nowMs, selectedSeats.length]);

  function toggleSeat(seatId: string) {
    setSelectedSeats((prev) =>
      prev.includes(seatId)
        ? prev.filter((s) => s !== seatId)
        : [...prev, seatId]
    );
  }

  async function handleConfirm() {
    if (selectedSeats.length === 0) return;
    setSubmitting(true);
    try {
      const res = await cancelBookingSeats(booking.pnr, selectedSeats);
      if (!res.success) {
        toast.error("Partial cancellation failed", res.error.message);
        return;
      }
      onUpdated(res.data.booking);
      toast.success(
        `Cancelled ${res.data.cancelledSeatIds.join(", ")}`,
        `Refunded ${formatBDT(res.data.refundAmountBDT)} (${res.data.refundPercentage}% tier).`
      );
      onClose();
    } catch {
      toast.error("Network error", "Unable to cancel selected seats.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="surface-card w-full max-w-md rounded-3xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <Scissors className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t.bookings.partialCancelTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {booking.pnr} · #{booking.trainNumber} {booking.trainName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
          {t.bookings.partialCancelSubtitle}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {booking.seatIds.map((seatId) => {
            const checked = selectedSeats.includes(seatId);
            return (
              <button
                key={seatId}
                type="button"
                onClick={() => toggleSeat(seatId)}
                className={`font-mono rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  checked
                    ? "border-rose-500 bg-rose-500 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-rose-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                }`}
              >
                {seatId}
              </button>
            );
          })}
        </div>

        {selectedSeats.length > 0 && (
          <div className="surface-subtle mt-4 space-y-1.5 rounded-2xl p-3.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                Selected ({selectedSeats.length}/{booking.seatIds.length})
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {selectedSeats.join(", ")}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                Estimated Refund ({preview.refundPercentage}%)
              </span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300">
                {formatBDT(preview.refundBDT)}
              </span>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={submitting || selectedSeats.length === 0 || !preview.eligible}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t.bookings.confirmPartialCancel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RescheduleModalProps {
  booking: BookingDto;
  onClose: () => void;
  onUpdated: (booking: BookingDto) => void;
}

export function RescheduleModal({
  booking,
  onClose,
  onUpdated,
}: RescheduleModalProps) {
  const { t } = useLocale();
  const toast = useToast();
  const dateWindow = useMemo(
    () => ({
      minDate: getDhakaYmd(),
      maxDate: getDhakaDatePlusDays(CLIENT_ADVANCE_BOOKING_DAYS),
    }),
    []
  );
  const [date, setDate] = useState(dateWindow.minDate);
  const [trips, setTrips] = useState<SearchTripDto[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<SearchTripDto | null>(null);
  const [seatMap, setSeatMap] = useState<TripSeatMapDto | null>(null);
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [selectedCoachCode, setSelectedCoachCode] = useState<string>("");
  const [targetSeatIds, setTargetSeatIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const requiredCount = booking.seatIds.length;

  useEffect(() => {
    let active = true;
    setLoadingTrips(true);
    setSelectedTrip(null);
    setSeatMap(null);
    setTargetSeatIds([]);
    void searchTrains({
      from: booking.fromStationCode,
      to: booking.toStationCode,
      date,
    })
      .then((res) => {
        if (!active) return;
        if (res.success) {
          setTrips(res.data.trips.filter((r) => r.bookable));
        } else {
          setTrips([]);
        }
      })
      .catch(() => {
        if (active) setTrips([]);
      })
      .finally(() => {
        if (active) setLoadingTrips(false);
      });
    return () => {
      active = false;
    };
  }, [booking.fromStationCode, booking.toStationCode, date]);

  async function handleSelectTrip(trip: SearchTripDto) {
    setSelectedTrip(trip);
    setTargetSeatIds([]);
    setLoadingSeats(true);
    try {
      const res = await fetchTripSeats(
        trip.tripId,
        trip.fromStopIndex,
        trip.toStopIndex
      );
      if (res.success) {
        setSeatMap(res.data);
        setSelectedCoachCode(res.data.coaches[0]?.coachCode ?? "");
      } else {
        setSeatMap(null);
        toast.error("Seat map unavailable", res.error.message);
      }
    } catch {
      setSeatMap(null);
    } finally {
      setLoadingSeats(false);
    }
  }

  const activeCoach = useMemo(
    () => seatMap?.coaches.find((c) => c.coachCode === selectedCoachCode) ?? null,
    [seatMap, selectedCoachCode]
  );

  function toggleTargetSeat(seatId: string) {
    setTargetSeatIds((prev) => {
      if (prev.includes(seatId)) return prev.filter((s) => s !== seatId);
      if (prev.length >= requiredCount) return prev;
      return [...prev, seatId];
    });
  }

  async function handleConfirmReschedule() {
    if (!selectedTrip || targetSeatIds.length !== requiredCount) return;
    setSubmitting(true);
    try {
      const res = await rescheduleBooking(booking.pnr, {
        targetTripId: selectedTrip.tripId,
        targetSeatIds,
      });
      if (!res.success) {
        toast.error("Reschedule failed", res.error.message);
        return;
      }
      onUpdated(res.data.booking);
      const refundNote =
        res.data.refundAmountBDT > 0
          ? ` Fare difference refund: ${formatBDT(res.data.refundAmountBDT)}.`
          : "";
      toast.success(
        `PNR ${booking.pnr} rescheduled!`,
        `Moved to #${res.data.booking.trainNumber} (${res.data.booking.seatIds.join(", ")}).${refundNote}`
      );
      onClose();
    } catch {
      toast.error("Network error", "Unable to reschedule booking.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="surface-card max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t.bookings.rescheduleTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {booking.pnr} · {booking.fromStationCode} → {booking.toStationCode} ·{" "}
                {requiredCount} seat(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
          {t.bookings.rescheduleSubtitle}
        </p>

        <div className="mt-4">
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t.bookings.selectNewDate}
          </label>
          <input
            type="date"
            min={dateWindow.minDate}
            max={dateWindow.maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rail-input max-w-xs"
          />
        </div>

        <div className="mt-4">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t.bookings.selectNewTrain}
          </span>
          {loadingTrips ? (
            <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Searching trains...
            </div>
          ) : trips.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No bookable trains found on {date} for this corridor.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {trips.map((tr) => {
                const active = selectedTrip?.tripId === tr.tripId;
                return (
                  <button
                    key={tr.tripId}
                    type="button"
                    onClick={() => void handleSelectTrip(tr)}
                    className={`rounded-2xl border p-3 text-left text-xs transition ${
                      active
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-slate-200 bg-white hover:border-emerald-400 dark:border-white/10 dark:bg-white/5"
                    }`}
                  >
                    <div className="font-bold text-slate-900 dark:text-white">
                      #{tr.trainNumber} {tr.trainName}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDhakaTime(tr.boardingDepartureAt)} →{" "}
                      {formatDhakaTime(tr.alightingArrivalAt)} BST
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedTrip && (
          <div className="mt-4">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.bookings.selectReplacementSeats} ({targetSeatIds.length}/
              {requiredCount})
            </span>
            {loadingSeats ? (
              <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                Loading seat map...
              </div>
            ) : seatMap ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {seatMap.coaches.map((c) => (
                    <button
                      key={c.coachCode}
                      type="button"
                      onClick={() => {
                        setSelectedCoachCode(c.coachCode);
                        setTargetSeatIds([]);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        selectedCoachCode === c.coachCode
                          ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                          : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                      }`}
                    >
                      {c.coachCode} ({c.seatClass}) · {formatBDT(c.fareBDT)}
                    </button>
                  ))}
                </div>

                {activeCoach && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeCoach.seats.map((seat) => {
                      const available = seat.status === "AVAILABLE";
                      const chosen = targetSeatIds.includes(seat.seatId);
                      return (
                        <button
                          key={seat.seatId}
                          type="button"
                          disabled={!available}
                          onClick={() => toggleTargetSeat(seat.seatId)}
                          className={`font-mono rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                            chosen
                              ? "border-emerald-600 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950"
                              : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                          }`}
                        >
                          {seat.seatId}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeCoach && targetSeatIds.length === requiredCount && (
                  <div className="surface-subtle space-y-1 rounded-2xl p-3 text-xs">
                    {(() => {
                      const newTotal = activeCoach.fareBDT * requiredCount;
                      const diff = newTotal - booking.totalAmountBDT;
                      return (
                        <>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">
                              New Total ({requiredCount} × {formatBDT(activeCoach.fareBDT)})
                            </span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {formatBDT(newTotal)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">
                              Fare Adjustment
                            </span>
                            <span
                              className={`font-mono font-bold ${
                                diff > 0
                                  ? "text-amber-600 dark:text-amber-300"
                                  : "text-emerald-600 dark:text-emerald-300"
                              }`}
                            >
                              {diff > 0
                                ? `+${formatBDT(diff)} upgrade charge`
                                : diff < 0
                                  ? `-${formatBDT(Math.abs(diff))} instant refund`
                                  : "৳0 (even exchange)"}
                            </span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmReschedule()}
            disabled={
              submitting || !selectedTrip || targetSeatIds.length !== requiredCount
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t.bookings.confirmReschedule}
          </button>
        </div>
      </div>
    </div>
  );
}
