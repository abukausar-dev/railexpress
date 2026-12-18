import { z } from "zod";
import { SeatClassSchema, type SeatClass } from "./api.js";
import type { BookingDto } from "./booking.js";
import type { BookingStatus, TripStatus, UserRole } from "./db.js";

const YmdDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date format.");

const HhmmTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:mm 24-hour departure time.");

export const CreateStationSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(6)
    .regex(/^[A-Za-z0-9]+$/, "Station code must be alphanumeric.")
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(60),
  division: z.string().trim().min(2).max(60),
  active: z.boolean().optional().default(true),
});

export const UpdateStationSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    city: z.string().trim().min(2).max(60).optional(),
    division: z.string().trim().min(2).max(60).optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.city !== undefined ||
      data.division !== undefined ||
      data.active !== undefined,
    { message: "At least one station field must be provided for update." },
  );

export const AdminTrainStopInputSchema = z.object({
  stationCode: z.string().trim().min(2).max(6).transform((v) => v.toUpperCase()),
  arrivalOffsetMin: z.coerce.number().int().min(0).max(2880),
  departureOffsetMin: z.coerce.number().int().min(0).max(2880),
  distanceKm: z.coerce.number().min(0).max(2000),
});

export const AdminTrainCoachInputSchema = z.object({
  coachCode: z
    .string()
    .trim()
    .min(1)
    .max(5)
    .regex(/^[A-Za-z0-9]+$/)
    .transform((v) => v.toUpperCase()),
  seatClass: SeatClassSchema,
  rows: z.coerce.number().int().min(1).max(20),
  cols: z.coerce.number().int().min(2).max(6).default(4),
});

export const RatePerKmSchema = z.object({
  AC_BERTH: z.coerce.number().positive().max(100),
  AC_CHAIR: z.coerce.number().positive().max(100),
  FIRST_CHAIR: z.coerce.number().positive().max(100),
  SHOVAN_CHAIR: z.coerce.number().positive().max(100),
});

export const CreateTrainSchema = z.object({
  trainNumber: z.string().trim().min(2).max(12),
  name: z.string().trim().min(2).max(80),
  runningDays: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7),
  departureTimeHHMM: HhmmTimeSchema,
  stops: z.array(AdminTrainStopInputSchema).min(2).max(20),
  coaches: z.array(AdminTrainCoachInputSchema).min(1).max(12),
  ratePerKm: RatePerKmSchema,
  active: z.boolean().optional().default(true),
});

export const UpdateTrainSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    runningDays: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7).optional(),
    departureTimeHHMM: HhmmTimeSchema.optional(),
    ratePerKm: RatePerKmSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.runningDays !== undefined ||
      data.departureTimeHHMM !== undefined ||
      data.ratePerKm !== undefined ||
      data.active !== undefined,
    { message: "At least one train field must be provided for update." },
  );

export const GenerateTripsSchema = z.object({
  startDate: YmdDateSchema,
  endDate: YmdDateSchema,
  trainIds: z.array(z.string().trim().min(1)).optional(),
});

export const AdminTripsQuerySchema = z.object({
  journeyDate: YmdDateSchema.optional(),
  status: z.enum(["SCHEDULED", "CANCELLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
});

export const BlockSeatsSchema = z.object({
  seatIds: z.array(z.string().trim().min(1).max(16)).min(1).max(80),
  blocked: z.boolean(),
});

export const AdminCancelTripSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export const AdminBookingsQuerySchema = z.object({
  status: z.enum(["CONFIRMED", "CANCELLED_BY_USER", "CANCELLED_BY_ADMIN"]).optional(),
  pnr: z.string().trim().max(32).optional(),
  tripId: z.string().trim().max(48).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export const AdminAuditLogsQuerySchema = z.object({
  resourceType: z.string().trim().max(40).optional(),
  action: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export interface AdminStationDto {
  id: string;
  code: string;
  name: string;
  city: string;
  division: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTrainDto {
  id: string;
  trainNumber: string;
  name: string;
  runningDays: number[];
  departureTimeHHMM: string;
  stops: Array<{
    stopIndex: number;
    stationId: string;
    stationCode: string;
    stationName: string;
    arrivalOffsetMin: number;
    departureOffsetMin: number;
    distanceKm: number;
  }>;
  coaches: Array<{
    coachCode: string;
    seatClass: SeatClass;
    rows: number;
    cols: number;
    totalSeats: number;
  }>;
  ratePerKm: Record<SeatClass, number>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTripSummaryDto {
  id: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  departureAt: string;
  status: TripStatus;
  routeLabel: string;
  totalSeats: number;
  blockedSeats: number;
  bookedSeatInstances: number;
}

export interface AdminTripDetailDto extends AdminTripSummaryDto {
  seats: Array<{
    seatId: string;
    coachCode: string;
    seatClass: SeatClass;
    row: number;
    col: number;
    isWindow: boolean;
    blocked: boolean;
    hasBookedReservation: boolean;
    hasActiveLock: boolean;
  }>;
}

export interface GenerateTripsResultDto {
  startDate: string;
  endDate: string;
  createdCount: number;
  skippedCount: number;
  createdTripIds: string[];
}

export interface BlockSeatsResultDto {
  tripId: string;
  seatIds: string[];
  blocked: boolean;
  modifiedCount: number;
}

export interface AdminCancelTripResponseDto {
  tripId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  status: TripStatus;
  cancelledBookingCount: number;
  totalRefundedBDT: number;
  clearedHoldCount: number;
}

export interface AdminAnalyticsDto {
  grossRevenueBDT: number;
  totalRefundedBDT: number;
  netRevenueBDT: number;
  bookingsByStatus: Record<BookingStatus, number>;
  tripsByStatus: Record<TripStatus, number>;
  totalTrips: number;
  occupancyPercentage: number;
  activeHoldsCount: number;
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorRole: UserRole | "SYSTEM";
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export const AdminCancelBookingSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export const AdminUpdateUserRoleSchema = z.object({
  role: z.enum(["USER", "ADMIN"]),
});

export interface AdminCancelBookingResponseDto {
  booking: BookingDto;
  refundAmountBDT: number;
}

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  emailVerified: boolean;
  createdAt: string;
}

export type CreateStationInput = z.infer<typeof CreateStationSchema>;
export type UpdateStationInput = z.infer<typeof UpdateStationSchema>;
export type CreateTrainInput = z.infer<typeof CreateTrainSchema>;
export type UpdateTrainInput = z.infer<typeof UpdateTrainSchema>;
export type GenerateTripsInput = z.infer<typeof GenerateTripsSchema>;
export type AdminBookingsQueryInput = z.infer<typeof AdminBookingsQuerySchema>;
export type AdminAuditLogsQueryInput = z.infer<typeof AdminAuditLogsQuerySchema>;
export type AdminBookingsResultDto = { bookings: BookingDto[] };
