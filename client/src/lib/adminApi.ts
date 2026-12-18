import { apiFetch } from "./api";
import type { ApiResponse, SeatClass } from "../types/api";
import type { BookingDto, BookingStatus } from "../types/booking";
import type {
  AdminAnalyticsDto,
  AdminCancelBookingResponseDto,
  AdminCancelTripResponseDto,
  AdminStationDto,
  AdminTrainDto,
  AdminTripDetailDto,
  AdminTripSummaryDto,
  AdminUserDto,
  AuditLogDto,
  BlockSeatsResultDto,
  GenerateTripsResultDto,
  TripStatus,
} from "../types/admin";

export async function fetchAdminAnalytics(): Promise<
  ApiResponse<{ analytics: AdminAnalyticsDto }>
> {
  return apiFetch<{ analytics: AdminAnalyticsDto }>("/api/admin/analytics", {
    cache: "no-store",
  });
}

export async function fetchAdminStations(): Promise<
  ApiResponse<{ stations: AdminStationDto[] }>
> {
  return apiFetch<{ stations: AdminStationDto[] }>("/api/admin/stations", {
    cache: "no-store",
  });
}

export async function createAdminStation(input: {
  code: string;
  name: string;
  city: string;
  division: string;
  active?: boolean;
}): Promise<ApiResponse<{ station: AdminStationDto }>> {
  return apiFetch<{ station: AdminStationDto }>("/api/admin/stations", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateAdminStation(
  stationId: string,
  input: { name?: string; city?: string; division?: string; active?: boolean },
): Promise<ApiResponse<{ station: AdminStationDto }>> {
  return apiFetch<{ station: AdminStationDto }>(
    `/api/admin/stations/${encodeURIComponent(stationId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export async function fetchAdminTrains(): Promise<
  ApiResponse<{ trains: AdminTrainDto[] }>
> {
  return apiFetch<{ trains: AdminTrainDto[] }>("/api/admin/trains", {
    cache: "no-store",
  });
}

export async function createAdminTrain(input: {
  trainNumber: string;
  name: string;
  runningDays: number[];
  departureTimeHHMM: string;
  stops: Array<{
    stationCode: string;
    arrivalOffsetMin: number;
    departureOffsetMin: number;
    distanceKm: number;
  }>;
  coaches: Array<{
    coachCode: string;
    seatClass: SeatClass;
    rows: number;
    cols: number;
  }>;
  ratePerKm: Record<SeatClass, number>;
  active?: boolean;
}): Promise<ApiResponse<{ train: AdminTrainDto }>> {
  return apiFetch<{ train: AdminTrainDto }>("/api/admin/trains", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateAdminTrain(
  trainId: string,
  input: {
    name?: string;
    runningDays?: number[];
    departureTimeHHMM?: string;
    ratePerKm?: Record<SeatClass, number>;
    active?: boolean;
  },
): Promise<ApiResponse<{ train: AdminTrainDto }>> {
  return apiFetch<{ train: AdminTrainDto }>(
    `/api/admin/trains/${encodeURIComponent(trainId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export async function fetchAdminTrips(filters: {
  journeyDate?: string;
  status?: TripStatus;
  limit?: number;
} = {}): Promise<ApiResponse<{ trips: AdminTripSummaryDto[] }>> {
  const params = new URLSearchParams();
  if (filters.journeyDate) params.set("journeyDate", filters.journeyDate);
  if (filters.status) params.set("status", filters.status);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return apiFetch<{ trips: AdminTripSummaryDto[] }>(
    `/api/admin/trips${qs ? `?${qs}` : ""}`,
    { cache: "no-store" },
  );
}

export async function fetchAdminTripDetail(
  tripId: string,
): Promise<ApiResponse<{ trip: AdminTripDetailDto }>> {
  return apiFetch<{ trip: AdminTripDetailDto }>(
    `/api/admin/trips/${encodeURIComponent(tripId)}`,
    { cache: "no-store" },
  );
}

export async function generateAdminTrips(input: {
  startDate: string;
  endDate: string;
  trainIds?: string[];
}): Promise<ApiResponse<GenerateTripsResultDto>> {
  return apiFetch<GenerateTripsResultDto>("/api/admin/trips/generate", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function toggleAdminSeatBlocks(
  tripId: string,
  seatIds: string[],
  blocked: boolean,
): Promise<ApiResponse<BlockSeatsResultDto>> {
  return apiFetch<BlockSeatsResultDto>(
    `/api/admin/trips/${encodeURIComponent(tripId)}/seats/block`,
    {
      method: "PATCH",
      body: JSON.stringify({ seatIds, blocked }),
    },
  );
}

export async function cancelAdminTrip(
  tripId: string,
  reason?: string,
): Promise<ApiResponse<AdminCancelTripResponseDto>> {
  return apiFetch<AdminCancelTripResponseDto>(
    `/api/admin/trips/${encodeURIComponent(tripId)}/cancel`,
    {
      method: "POST",
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
}

export async function fetchAdminBookings(filters: {
  status?: BookingStatus;
  pnr?: string;
  tripId?: string;
  limit?: number;
} = {}): Promise<ApiResponse<{ bookings: BookingDto[] }>> {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.pnr) params.set("pnr", filters.pnr.trim().toUpperCase());
  if (filters.tripId) params.set("tripId", filters.tripId);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return apiFetch<{ bookings: BookingDto[] }>(
    `/api/admin/bookings${qs ? `?${qs}` : ""}`,
    { cache: "no-store" },
  );
}

export async function fetchAdminAuditLogs(filters: {
  resourceType?: string;
  action?: string;
  limit?: number;
} = {}): Promise<ApiResponse<{ logs: AuditLogDto[] }>> {
  const params = new URLSearchParams();
  if (filters.resourceType) params.set("resourceType", filters.resourceType);
  if (filters.action) params.set("action", filters.action);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return apiFetch<{ logs: AuditLogDto[] }>(
    `/api/admin/audit-logs${qs ? `?${qs}` : ""}`,
    { cache: "no-store" },
  );
}

export async function cancelAdminBookingByPnr(
  pnr: string,
  reason?: string,
): Promise<ApiResponse<AdminCancelBookingResponseDto>> {
  return apiFetch<AdminCancelBookingResponseDto>(
    `/api/admin/bookings/${encodeURIComponent(pnr.trim().toUpperCase())}/cancel`,
    {
      method: "POST",
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
}

export async function fetchAdminUsers(): Promise<
  ApiResponse<{ users: AdminUserDto[] }>
> {
  return apiFetch<{ users: AdminUserDto[] }>("/api/admin/users", {
    cache: "no-store",
  });
}

export async function updateAdminUserRole(
  userId: string,
  role: "USER" | "ADMIN",
): Promise<ApiResponse<{ user: AdminUserDto }>> {
  return apiFetch<{ user: AdminUserDto }>(
    `/api/admin/users/${encodeURIComponent(userId)}/role`,
    {
      method: "PATCH",
      body: JSON.stringify({ role }),
    },
  );
}
