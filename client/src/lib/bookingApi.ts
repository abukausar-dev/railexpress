import { apiFetch } from "./api";
import type { ApiResponse } from "../types/api";
import type {
  BookingDto,
  CancelBookingResponseDto,
  CancelSeatsResponseDto,
  CheckoutResponseDto,
  CreateHoldInput,
  HoldDto,
  PassengerInput,
  PaymentMethodHint,
  PaymentProvidersStatusDto,
  RescheduleBookingResponseDto,
  SimulatedOutcome,
  SslCommerzInitResponseDto,
  StripeInitResponseDto,
  StripeSessionStatusDto,
  VerifiedBookingDto,
} from "../types/booking";

export function formatHoldCountdown(
  expiresAtIso: string,
  nowMs: number = Date.now()
): { remainingMs: number; expired: boolean; label: string } {
  const expiresMs = new Date(expiresAtIso).getTime();
  if (Number.isNaN(expiresMs)) {
    return { remainingMs: 0, expired: true, label: "00:00" };
  }
  const remainingMs = Math.max(0, expiresMs - nowMs);
  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return {
    remainingMs,
    expired: remainingMs <= 0,
    label: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
  };
}

export function generateIdempotencyKey(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `idem-${globalThis.crypto.randomUUID()}`;
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function createSeatHold(
  input: CreateHoldInput
): Promise<ApiResponse<{ hold: HoldDto }>> {
  return apiFetch<{ hold: HoldDto }>("/api/holds", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchActiveHold(): Promise<
  ApiResponse<{ hold: HoldDto | null }>
> {
  return apiFetch<{ hold: HoldDto | null }>("/api/holds/active", {
    cache: "no-store",
  });
}

export async function releaseSeatHold(
  holdId: string
): Promise<ApiResponse<{ released: true }>> {
  return apiFetch<{ released: true }>(
    `/api/holds/${encodeURIComponent(holdId)}`,
    { method: "DELETE" }
  );
}

export async function submitBookingCheckout(input: {
  holdId: string;
  idempotencyKey: string;
  methodHint: PaymentMethodHint;
  simulatedOutcome?: SimulatedOutcome;
  passengers: PassengerInput[];
}): Promise<ApiResponse<CheckoutResponseDto>> {
  return apiFetch<CheckoutResponseDto>("/api/bookings/checkout", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchPaymentProviders(): Promise<
  ApiResponse<PaymentProvidersStatusDto>
> {
  return apiFetch<PaymentProvidersStatusDto>("/api/payments/providers", {
    cache: "no-store",
  });
}

export async function initiateSslCommerzCheckout(input: {
  holdId: string;
  idempotencyKey: string;
  passengers: PassengerInput[];
}): Promise<ApiResponse<SslCommerzInitResponseDto>> {
  return apiFetch<SslCommerzInitResponseDto>("/api/payments/sslcommerz/init", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function initiateStripeCheckout(input: {
  holdId: string;
  idempotencyKey: string;
  passengers: PassengerInput[];
}): Promise<ApiResponse<StripeInitResponseDto>> {
  return apiFetch<StripeInitResponseDto>("/api/payments/stripe/init", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchStripeSessionStatus(
  sessionId: string
): Promise<ApiResponse<StripeSessionStatusDto>> {
  return apiFetch<StripeSessionStatusDto>(
    `/api/payments/stripe/session/${encodeURIComponent(sessionId)}`,
    { cache: "no-store" }
  );
}

export async function fetchBookingByPnr(
  pnr: string
): Promise<ApiResponse<{ booking: BookingDto }>> {
  return apiFetch<{ booking: BookingDto }>(
    `/api/bookings/${encodeURIComponent(pnr.trim().toUpperCase())}`,
    { cache: "no-store" }
  );
}

export async function fetchMyBookings(): Promise<
  ApiResponse<{ bookings: BookingDto[] }>
> {
  return apiFetch<{ bookings: BookingDto[] }>("/api/bookings", {
    method: "GET",
    cache: "no-store",
  });
}

export async function cancelBookingByPnr(
  pnr: string,
): Promise<ApiResponse<CancelBookingResponseDto>> {
  return apiFetch<CancelBookingResponseDto>(
    `/api/bookings/${encodeURIComponent(pnr.trim().toUpperCase())}/cancel`,
    {
      method: "POST",
    },
  );
}

export async function cancelBookingSeats(
  pnr: string,
  seatIds: string[]
): Promise<ApiResponse<CancelSeatsResponseDto>> {
  return apiFetch<CancelSeatsResponseDto>(
    `/api/bookings/${encodeURIComponent(pnr.trim().toUpperCase())}/cancel-seats`,
    {
      method: "POST",
      body: JSON.stringify({ seatIds }),
    }
  );
}

export async function rescheduleBooking(
  pnr: string,
  input: { targetTripId: string; targetSeatIds: string[] }
): Promise<ApiResponse<RescheduleBookingResponseDto>> {
  return apiFetch<RescheduleBookingResponseDto>(
    `/api/bookings/${encodeURIComponent(pnr.trim().toUpperCase())}/reschedule`,
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
}

export async function verifyPublicBooking(query: {
  pnr?: string;
  contact?: string;
  qrToken?: string;
}): Promise<ApiResponse<VerifiedBookingDto>> {
  const params = new URLSearchParams();
  if (query.qrToken) {
    params.set("qrToken", query.qrToken.trim());
  } else {
    if (query.pnr) params.set("pnr", query.pnr.trim().toUpperCase());
    if (query.contact) params.set("contact", query.contact.trim());
  }
  return apiFetch<VerifiedBookingDto>(
    `/api/bookings/verify?${params.toString()}`,
    { cache: "no-store" }
  );
}
