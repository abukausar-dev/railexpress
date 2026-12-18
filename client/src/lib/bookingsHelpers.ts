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
