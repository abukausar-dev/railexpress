import type { BookingDto } from "../types/booking";
import { calculateRefundTier } from "../types/railway";

export type BookingFilterTab = "ALL" | "UPCOMING" | "PAST" | "CANCELLED";

export type BookingCategory = "UPCOMING" | "PAST" | "CANCELLED";

/**
 * Classifies a booking into UPCOMING, PAST, or CANCELLED relative to `nowMs`.
 */
export function categorizeBooking(
  booking: Pick<BookingDto, "status" | "boardingDepartureAt">,
  nowMs: number = Date.now(),
): BookingCategory {
  if (booking.status !== "CONFIRMED") {
    return "CANCELLED";
  }
  const departureMs = Date.parse(booking.boardingDepartureAt);
  if (Number.isNaN(departureMs) || departureMs <= nowMs) {
    return "PAST";
  }
  return "UPCOMING";
}

export function filterBookingsByTab<
  T extends Pick<BookingDto, "status" | "boardingDepartureAt">,
>(
  bookings: readonly T[],
  tab: BookingFilterTab,
  nowMs: number = Date.now(),
): T[] {
  if (tab === "ALL") {
    return [...bookings];
  }
  return bookings.filter((b) => categorizeBooking(b, nowMs) === tab);
}

/**
 * Computes whole-PNR cancellation refund breakdown for the UI preview modal.
 */
export function getBookingRefundPreview(
  booking: Pick<BookingDto, "boardingDepartureAt" | "totalAmountBDT">,
  nowMs: number = Date.now(),
): ReturnType<typeof calculateRefundTier> & { hoursBeforeDeparture: number } {
  const departureMs = Date.parse(booking.boardingDepartureAt);
  const hoursBeforeDeparture = Number.isNaN(departureMs)
    ? -1
    : (departureMs - nowMs) / (60 * 60 * 1000);
  const tier = calculateRefundTier(hoursBeforeDeparture, booking.totalAmountBDT);
  return {
    ...tier,
    hoursBeforeDeparture,
  };
}

export function formatDhakaDateLabel(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "--";
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export interface PassengerDashboardStats<T> {
  upcomingCount: number;
  pastCount: number;
  cancelledCount: number;
  totalSpentBDT: number;
  totalRefundedBDT: number;
  nextDeparture: T | null;
}

export function computePassengerDashboardStats<
  T extends Pick<
    BookingDto,
    "status" | "boardingDepartureAt" | "totalAmountBDT" | "refundAmountBDT"
  >,
>(bookings: readonly T[], nowMs: number = Date.now()): PassengerDashboardStats<T> {
  let upcomingCount = 0;
  let pastCount = 0;
  let cancelledCount = 0;
  let totalSpentBDT = 0;
  let totalRefundedBDT = 0;
  let nextDeparture: T | null = null;
  let earliestMs = Number.POSITIVE_INFINITY;

  for (const b of bookings) {
    const category = categorizeBooking(b, nowMs);
    totalRefundedBDT += b.refundAmountBDT ?? 0;

    if (category === "UPCOMING") {
      upcomingCount += 1;
      totalSpentBDT += b.totalAmountBDT;
      const depMs = Date.parse(b.boardingDepartureAt);
      if (!Number.isNaN(depMs) && depMs < earliestMs) {
        earliestMs = depMs;
        nextDeparture = b;
      }
    } else if (category === "PAST") {
      pastCount += 1;
      totalSpentBDT += b.totalAmountBDT;
    } else {
      cancelledCount += 1;
    }
  }

  return {
    upcomingCount,
    pastCount,
    cancelledCount,
    totalSpentBDT,
    totalRefundedBDT,
    nextDeparture,
  };
}

export function formatTimeUntilDeparture(
  isoTimestamp: string,
  nowMs: number = Date.now(),
): string {
  const depMs = Date.parse(isoTimestamp);
  if (Number.isNaN(depMs) || depMs <= nowMs) {
    return "Departed";
  }
  const totalMinutes = Math.floor((depMs - nowMs) / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${Math.max(1, minutes)}m`;
}
