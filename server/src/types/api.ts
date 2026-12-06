import { z } from "zod";

export const APP_CURRENCY = "BDT" as const;
export const APP_CURRENCY_SYMBOL = "৳" as const;

export const MAX_SEATS_PER_BOOKING = 6 as const;
export const SEAT_LOCK_MINUTES = 10 as const;
export const BOOKING_CUTOFF_MINUTES = 30 as const;
export const CANCELLATION_CUTOFF_HOURS = 2 as const;
export const ADVANCE_BOOKING_DAYS = 10 as const;

export const SeatClassSchema = z.enum([
  "AC_BERTH",
  "AC_CHAIR",
  "FIRST_CHAIR",
  "SHOVAN_CHAIR",
]);

export type SeatClass = z.infer<typeof SeatClassSchema>;

export const DatabaseStatusSchema = z.enum([
  "connected",
  "disconnected",
  "not_configured",
]);

export type DatabaseStatus = z.infer<typeof DatabaseStatusSchema>;

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.string(),
  environment: z.string(),
  database: DatabaseStatusSchema,
  timestamp: z.string(),
  version: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
