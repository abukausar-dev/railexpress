import { apiFetch } from "./api";
import type { ApiResponse } from "../types/api";
import type { StationOption, TrainSearchQuery } from "../types/railway";
import type { SearchTripDto, StationDto, TripSeatMapDto } from "../types/search";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
export const CLIENT_ADVANCE_BOOKING_DAYS = 10 as const;

export interface DhakaDateOption {
  ymd: string;
  weekdayShort: string;
  dayNumber: string;
  monthShort: string;
  relativeLabel: "Today" | "Tomorrow" | null;
}

export function getDhakaYmd(date: Date = new Date()): string {
  return new Date(date.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

export function getDhakaDatePlusDays(days: number, date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS + days * 24 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function getDhakaBookingHorizonDates(
  daysAhead: number = CLIENT_ADVANCE_BOOKING_DAYS,
  now: Date = new Date()
): DhakaDateOption[] {
  const results: DhakaDateOption[] = [];
  const weekdayFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    weekday: "short",
  });
  const monthFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    month: "short",
  });

  for (let offset = 0; offset <= daysAhead; offset += 1) {
    const instant = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const ymd = getDhakaYmd(instant);
    const dayNumber = ymd.slice(8, 10);

    results.push({
      ymd,
      weekdayShort: weekdayFmt.format(instant),
      dayNumber,
      monthShort: monthFmt.format(instant),
      relativeLabel: offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : null,
    });
  }

  return results;
}

export function filterStations(
  stations: readonly StationOption[],
  query: string
): StationOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...stations];
  return stations.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      s.city.toLowerCase().includes(q) ||
      s.division.toLowerCase().includes(q)
  );
}

export function buildSearchQueryString(query: TrainSearchQuery): string {
  const params = new URLSearchParams({
    from: query.from.trim().toUpperCase(),
    to: query.to.trim().toUpperCase(),
    date: query.date.trim(),
  });
  if (query.seatClass) {
    params.set("seatClass", query.seatClass);
  }
  return params.toString();
}

export function buildSearchPath(query: TrainSearchQuery): string {
  return `/search?${buildSearchQueryString(query)}`;
}

export function formatDhakaTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "--:--";
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(parsed);
}

export function formatDurationLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export async function fetchStations(): Promise<
  ApiResponse<{ stations: StationDto[] }>
> {
  return apiFetch<{ stations: StationDto[] }>("/api/stations", {
    cache: "no-store",
  });
}

export async function searchTrains(
  query: TrainSearchQuery
): Promise<ApiResponse<{ trips: SearchTripDto[] }>> {
  return apiFetch<{ trips: SearchTripDto[] }>(
    `/api/trains/search?${buildSearchQueryString(query)}`,
    { cache: "no-store" }
  );
}

export async function fetchTripSeats(
  tripId: string,
  fromStop: number,
  toStop: number
): Promise<ApiResponse<TripSeatMapDto>> {
  const params = new URLSearchParams({
    fromStop: String(fromStop),
    toStop: String(toStop),
  });
  return apiFetch<TripSeatMapDto>(
    `/api/trips/${encodeURIComponent(tripId)}/seats?${params.toString()}`,
    { cache: "no-store" }
  );
}
