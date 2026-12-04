import {
  BOOKING_CUTOFF_MINUTES,
  CANCELLATION_CUTOFF_HOURS,
  type SeatClass,
} from "../types/api.js";
import type {
  CoachSeatTemplate,
  SeatSegmentReservation,
  TripSeat,
} from "../types/db.js";

/**
 * Checks whether two half-open route stop intervals [aFrom, aTo) and [bFrom, bTo) overlap.
 */
export function segmentsOverlap(
  aFrom: number,
  aTo: number,
  bFrom: number,
  bTo: number
): boolean {
  if (aFrom >= aTo || bFrom >= bTo) {
    return false;
  }
  return aFrom < bTo && aTo > bFrom;
}

export function isReservationActive(
  reservation: SeatSegmentReservation,
  now: Date = new Date()
): boolean {
  if (reservation.status === "BOOKED") {
    return true;
  }
  return Boolean(reservation.expiresAt && reservation.expiresAt.getTime() > now.getTime());
}

export type ComputedSeatStatus = "AVAILABLE" | "LOCKED" | "BOOKED" | "BLOCKED";

export function getSeatStatusForSegment(
  seat: Pick<TripSeat, "blocked" | "reservations">,
  fromStopIndex: number,
  toStopIndex: number,
  now: Date = new Date()
): ComputedSeatStatus {
  if (seat.blocked) {
    return "BLOCKED";
  }

  let hasActiveLock = false;
  for (const res of seat.reservations) {
    if (!isReservationActive(res, now)) continue;
    if (!segmentsOverlap(res.fromStopIndex, res.toStopIndex, fromStopIndex, toStopIndex)) {
      continue;
    }
    if (res.status === "BOOKED") {
      return "BOOKED";
    }
    hasActiveLock = true;
  }

  return hasActiveLock ? "LOCKED" : "AVAILABLE";
}

export function calculateSegmentFareBDT(
  distanceKm: number,
  seatClass: SeatClass,
  ratePerKm: Record<SeatClass, number>
): number {
  const safeDistance = Math.max(10, distanceKm);
  const raw = safeDistance * ratePerKm[seatClass];
  // Round to nearest 5 BDT for clean ticketing fares
  return Math.max(50, Math.round(raw / 5) * 5);
}

export function generateCoachSeats(
  coachCode: string,
  rows: number,
  cols: number
): CoachSeatTemplate[] {
  const seats: CoachSeatTemplate[] = [];
  let seatNum = 1;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const padded = String(seatNum).padStart(2, "0");
      seats.push({
        seatId: `${coachCode}-${padded}`,
        row,
        col,
        isWindow: col === 0 || col === cols - 1,
      });
      seatNum += 1;
    }
  }
  return seats;
}

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const DHAKA_OFFSET_MS = 6 * MS_PER_HOUR;

/**
 * Extracts YYYY-MM-DD and weekday (0..6) in Asia/Dhaka (UTC+06:00).
 */
export function getDhakaDateParts(date: Date = new Date()): {
  journeyDate: string;
  weekday: number;
} {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS);
  return {
    journeyDate: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
  };
}

/**
 * Computes the UTC instant of an intermediate stop from the trip's origin departure timestamp.
 */
export function getStopTimestamp(tripDepartureAt: Date, offsetMinutes: number): Date {
  return new Date(tripDepartureAt.getTime() + offsetMinutes * MS_PER_MINUTE);
}

/**
 * Enforces the 30-minute online booking cutoff relative to the passenger's boarding stop departure.
 */
export function isBookingOpenForBoardingStop(
  boardingDepartureAt: Date,
  now: Date = new Date()
): boolean {
  const remainingMs = boardingDepartureAt.getTime() - now.getTime();
  return remainingMs >= BOOKING_CUTOFF_MINUTES * MS_PER_MINUTE;
}

export interface CancellationRefundResult {
  eligible: boolean;
  refundPercentage: number;
  refundAmountBDT: number;
  cancellationFeeBDT: number;
}

/**
 * Computes tiered whole-PNR cancellation refund relative to the passenger's boarding stop departure:
 * >= 48h -> 90% | 24h-<48h -> 75% | 2h-<24h -> 50% | < 2h -> disallowed (0%).
 */
export function calculateCancellationRefund(
  boardingDepartureAt: Date,
  totalAmountBDT: number,
  now: Date = new Date()
): CancellationRefundResult {
  const safeTotal = Math.max(0, Math.round(totalAmountBDT));
  const hoursBeforeDeparture =
    (boardingDepartureAt.getTime() - now.getTime()) / MS_PER_HOUR;

  if (hoursBeforeDeparture < CANCELLATION_CUTOFF_HOURS) {
    return {
      eligible: false,
      refundPercentage: 0,
      refundAmountBDT: 0,
      cancellationFeeBDT: safeTotal,
    };
  }

  let refundPercentage = 50;
  if (hoursBeforeDeparture >= 48) {
    refundPercentage = 90;
  } else if (hoursBeforeDeparture >= 24) {
    refundPercentage = 75;
  }

  const refundAmountBDT = Math.round((safeTotal * refundPercentage) / 100);
  return {
    eligible: true,
    refundPercentage,
    refundAmountBDT,
    cancellationFeeBDT: Math.max(0, safeTotal - refundAmountBDT),
  };
}
