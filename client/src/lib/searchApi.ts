import { apiFetch } from "./api";
import type { ApiResponse } from "../types/api";
import type { TrainSearchQuery } from "../types/railway";
import type { SearchTripDto, StationDto, TripSeatMapDto } from "../types/search";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export function getDhakaYmd(date: Date = new Date()): string {
  return new Date(date.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

export function getDhakaDatePlusDays(days: number, date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS + days * 24 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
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
