import { MAX_SEATS_PER_BOOKING } from "../types/api";
import type { TripSeatDto } from "../types/search";

export interface SeatSelectionState {
  coachCode: string | null;
  seatIds: string[];
}

export interface SeatSelectionResult {
  nextState: SeatSelectionState;
  notice?: string;
  error?: string;
}

/**
 * Toggles a seat in the passenger's active selection while enforcing:
 * - Only AVAILABLE seats can be selected
 * - At most MAX_SEATS_PER_BOOKING (6) seats
 * - Single-coach selection per hold (switches cleanly when picking from another coach)
 */
export function toggleSeatInSelection(
  current: SeatSelectionState,
  seat: Pick<TripSeatDto, "seatId" | "coachCode" | "status">,
  bookable: boolean = true
): SeatSelectionResult {
  if (!bookable) {
    return {
      nextState: current,
      error: "Online booking is closed for this trip segment (30-minute cutoff).",
    };
  }

  if (seat.status !== "AVAILABLE") {
    return {
      nextState: current,
      error: `Seat ${seat.seatId} is currently ${seat.status.toLowerCase()}.`,
    };
  }

  // If user switched to a different coach, start a clean selection in that coach
  if (
    current.coachCode &&
    current.coachCode !== seat.coachCode &&
    current.seatIds.length > 0
  ) {
    return {
      nextState: {
        coachCode: seat.coachCode,
        seatIds: [seat.seatId],
      },
      notice: `Selection switched to Coach ${seat.coachCode} (one class per booking).`,
    };
  }

  const alreadySelected = current.seatIds.includes(seat.seatId);
  if (alreadySelected) {
    const remaining = current.seatIds.filter((id) => id !== seat.seatId);
    return {
      nextState: {
        coachCode: remaining.length > 0 ? seat.coachCode : null,
        seatIds: remaining,
      },
    };
  }

  if (current.seatIds.length >= MAX_SEATS_PER_BOOKING) {
    return {
      nextState: current,
      error: `You can select up to ${MAX_SEATS_PER_BOOKING} seats per booking.`,
    };
  }

  return {
    nextState: {
      coachCode: seat.coachCode,
      seatIds: [...current.seatIds, seat.seatId],
    },
  };
}

export function calculateSelectionSubtotalBDT(
  seatCount: number,
  unitFareBDT: number
): number {
  return Math.max(0, seatCount) * Math.max(0, Math.round(unitFareBDT));
}
