import type { SeatClass } from "../types/api.js";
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
