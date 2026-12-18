import type {
  AdminAnalyticsDto,
  AdminTripSummaryDto,
  AuditLogDto,
} from "../types/admin";
import type { BookingDto } from "../types/booking";

export interface AdminAttentionItem {
  id: string;
  severity: "warning" | "info";
  title: string;
  detail: string;
  targetTab: "TRIPS" | "BOOKINGS" | "AUDIT";
  actionLabel: string;
}

export interface TrainOccupancyRow {
  trainNumber: string;
  trainName: string;
  scheduledTrips: number;
  totalSeats: number;
  bookedSeats: number;
  blockedSeats: number;
  occupancyPct: number;
}

export function computeAdminAttentionItems(
  analytics: AdminAnalyticsDto,
  trips: readonly AdminTripSummaryDto[],
  nowMs: number = Date.now(),
): AdminAttentionItem[] {
  const items: AdminAttentionItem[] = [];
  const next48hMs = nowMs + 48 * 60 * 60 * 1000;

  const highOccupancySoon = trips.filter((t) => {
    if (t.status !== "SCHEDULED" || t.totalSeats <= 0) return false;
    const depMs = Date.parse(t.departureAt);
    if (Number.isNaN(depMs) || depMs < nowMs || depMs > next48hMs) return false;
    return t.bookedSeatInstances / t.totalSeats >= 0.75;
  });

  if (highOccupancySoon.length > 0) {
    items.push({
      id: "high-occupancy-48h",
      severity: "warning",
      title: `${highOccupancySoon.length} High-Demand Trip(s) in Next 48h`,
      detail: highOccupancySoon
        .slice(0, 2)
        .map((t) => `#${t.trainNumber} (${t.journeyDate})`)
        .join(", "),
      targetTab: "TRIPS",
      actionLabel: "Inspect Trips",
    });
  }

  const tripsWithBlocked = trips.filter(
    (t) => t.status === "SCHEDULED" && t.blockedSeats > 0,
  );
  if (tripsWithBlocked.length > 0) {
    const totalBlocked = tripsWithBlocked.reduce(
      (sum, t) => sum + t.blockedSeats,
      0,
    );
    items.push({
      id: "maintenance-blocked",
      severity: "warning",
      title: `${totalBlocked} Maintenance-Blocked Seat(s)`,
      detail: `Across ${tripsWithBlocked.length} scheduled trip(s). Unblock once maintenance clears.`,
      targetTab: "TRIPS",
      actionLabel: "Manage Seat Blocks",
    });
  }

  if (analytics.activeHoldsCount > 0) {
    items.push({
      id: "active-holds",
      severity: "info",
      title: `${analytics.activeHoldsCount} Live Checkout Hold(s)`,
      detail: "Passengers currently completing 10-min seat locks.",
      targetTab: "BOOKINGS",
      actionLabel: "View Bookings",
    });
  }

  if (analytics.bookingsByStatus.CANCELLED_BY_ADMIN > 0) {
    items.push({
      id: "admin-cancellations",
      severity: "info",
      title: `${analytics.bookingsByStatus.CANCELLED_BY_ADMIN} Admin-Cancelled PNR(s)`,
      detail: "100% auto-refunds recorded in immutable audit trail.",
      targetTab: "AUDIT",
      actionLabel: "Review Audit Logs",
    });
  }

  return items;
}

export function computeTrainOccupancyBreakdown(
  trips: readonly AdminTripSummaryDto[],
): TrainOccupancyRow[] {
  const byTrain = new Map<string, TrainOccupancyRow>();

  for (const trip of trips) {
    if (trip.status !== "SCHEDULED") continue;
    const existing = byTrain.get(trip.trainNumber) ?? {
      trainNumber: trip.trainNumber,
      trainName: trip.trainName,
      scheduledTrips: 0,
      totalSeats: 0,
      bookedSeats: 0,
      blockedSeats: 0,
      occupancyPct: 0,
    };
    existing.scheduledTrips += 1;
    existing.totalSeats += trip.totalSeats;
    existing.bookedSeats += trip.bookedSeatInstances;
    existing.blockedSeats += trip.blockedSeats;
    byTrain.set(trip.trainNumber, existing);
  }

  return Array.from(byTrain.values())
    .map((row) => ({
      ...row,
      occupancyPct:
        row.totalSeats > 0
          ? Math.min(100, Math.round((row.bookedSeats / row.totalSeats) * 100))
          : 0,
    }))
    .sort((a, b) => b.occupancyPct - a.occupancyPct);
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildBookingsCsv(bookings: readonly BookingDto[]): string {
  const headers = [
    "PNR",
    "Status",
    "TrainNumber",
    "TrainName",
    "From",
    "To",
    "BoardingDepartureAt",
    "Seats",
    "PassengerCount",
    "TotalAmountBDT",
    "RefundAmountBDT",
    "CreatedAt",
  ];
  const rows = bookings.map((b) =>
    [
      b.pnr,
      b.status,
      b.trainNumber,
      b.trainName,
      b.fromStationCode,
      b.toStationCode,
      b.boardingDepartureAt,
      b.seatIds.join(" "),
      b.passengers.length,
      b.totalAmountBDT,
      b.refundAmountBDT,
      b.createdAt,
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n");
}

export function buildAuditLogsCsv(logs: readonly AuditLogDto[]): string {
  const headers = [
    "Id",
    "CreatedAt",
    "ActorRole",
    "ActorId",
    "Action",
    "ResourceType",
    "ResourceId",
    "Metadata",
  ];
  const rows = logs.map((l) =>
    [
      l.id,
      l.createdAt,
      l.actorRole,
      l.actorId ?? "",
      l.action,
      l.resourceType,
      l.resourceId,
      l.metadata ? JSON.stringify(l.metadata) : "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n");
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
