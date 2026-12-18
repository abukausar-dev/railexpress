import { z } from "zod";
import { MAX_SEATS_PER_BOOKING, type SeatClass } from "./api.js";
import type { BookingStatus, PaymentProvider, PaymentStatus } from "./db.js";

export const CreateHoldBodySchema = z
  .object({
    tripId: z.string().trim().min(1, "tripId is required"),
    fromStopIndex: z.number().int().min(0, "fromStopIndex must be >= 0"),
    toStopIndex: z.number().int().min(1, "toStopIndex must be >= 1"),
    seatIds: z
      .array(z.string().trim().min(1))
      .min(1, "Select at least 1 seat")
      .max(
        MAX_SEATS_PER_BOOKING,
        `At most ${MAX_SEATS_PER_BOOKING} seats may be held at once`
      ),
  })
  .refine((val) => val.fromStopIndex < val.toStopIndex, {
    message: "fromStopIndex must be less than toStopIndex",
    path: ["toStopIndex"],
  })
  .refine((val) => new Set(val.seatIds).size === val.seatIds.length, {
    message: "Duplicate seatIds are not allowed",
    path: ["seatIds"],
  });

export type CreateHoldInput = z.infer<typeof CreateHoldBodySchema>;

export interface HoldDto {
  holdId: string;
  tripId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  fromStopIndex: number;
  toStopIndex: number;
  fromStationCode: string;
  fromStationName: string;
  toStationCode: string;
  toStationName: string;
  boardingDepartureAt: string;
  alightingArrivalAt: string;
  seatIds: string[];
  seatClass: SeatClass;
  unitFareBDT: number;
  totalAmountBDT: number;
  expiresAt: string;
}

export const PaymentMethodHintSchema = z.enum([
  "SIMULATED_BKASH",
  "SIMULATED_NAGAD",
  "SIMULATED_CARD",
  "SSLCOMMERZ",
  "STRIPE",
]);

export type PaymentMethodHint = z.infer<typeof PaymentMethodHintSchema>;

export const SimulatedOutcomeSchema = z.enum(["SUCCESS", "FAILED", "TIMEOUT"]);

export type SimulatedOutcome = z.infer<typeof SimulatedOutcomeSchema>;

export const PassengerInputSchema = z.object({
  seatId: z.string().trim().min(1, "seatId is required"),
  name: z.string().trim().min(2, "Passenger name must be at least 2 characters").max(80),
  age: z.coerce
    .number()
    .int("Age must be a whole number")
    .min(1, "Age must be >= 1")
    .max(120, "Age must be <= 120"),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]),
  phone: z
    .string()
    .trim()
    .min(6, "Valid contact phone is required")
    .max(24),
  email: z.string().trim().email("Valid passenger email is required"),
  nidOrPassport: z.string().trim().max(40).optional(),
});

export type PassengerInput = z.infer<typeof PassengerInputSchema>;

export const CheckoutBodySchema = z.object({
  holdId: z.string().trim().min(1, "holdId is required"),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "idempotencyKey must be at least 8 characters")
    .max(120),
  methodHint: PaymentMethodHintSchema,
  simulatedOutcome: SimulatedOutcomeSchema.optional(),
  passengers: z
    .array(PassengerInputSchema)
    .min(1, "At least 1 passenger is required")
    .max(MAX_SEATS_PER_BOOKING),
});

export type CheckoutBodyInput = z.infer<typeof CheckoutBodySchema>;

export const SslCommerzInitBodySchema = z.object({
  holdId: z.string().trim().min(1, "holdId is required"),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "idempotencyKey must be at least 8 characters")
    .max(120),
  passengers: z
    .array(PassengerInputSchema)
    .min(1, "At least 1 passenger is required")
    .max(MAX_SEATS_PER_BOOKING),
});

export type SslCommerzInitBodyInput = z.infer<typeof SslCommerzInitBodySchema>;

export const StripeInitBodySchema = SslCommerzInitBodySchema;
export type StripeInitBodyInput = SslCommerzInitBodyInput;

export interface PaymentProvidersStatusDto {
  simulatedEnabled: boolean;
  sslcommerzEnabled: boolean;
  sslcommerzMode: "SANDBOX" | "LIVE";
  stripeEnabled: boolean;
  stripeMode: "TEST" | "LIVE";
}

export interface SslCommerzInitResponseDto {
  gatewayPageUrl: string;
  tranId: string;
  payment: PaymentDto;
}

export interface StripeInitResponseDto {
  checkoutUrl: string;
  sessionId: string;
  payment: PaymentDto;
}

export interface StripeSessionStatusDto {
  sessionId: string;
  status: PaymentStatus;
  pnr?: string;
  failureReason?: string;
}

export const VerifyBookingQuerySchema = z
  .object({
    pnr: z.string().trim().min(4).max(32).optional(),
    contact: z.string().trim().min(4).max(120).optional(),
    qrToken: z.string().trim().min(10).optional(),
  })
  .refine(
    (val) => Boolean(val.qrToken) || (Boolean(val.pnr) && Boolean(val.contact)),
    {
      message: "Provide either qrToken, or both pnr and contact",
    }
  );

export type VerifyBookingQueryInput = z.infer<typeof VerifyBookingQuerySchema>;

export const CancelSeatsBodySchema = z
  .object({
    seatIds: z
      .array(z.string().trim().min(1))
      .min(1, "Select at least 1 seat to cancel")
      .max(MAX_SEATS_PER_BOOKING),
  })
  .refine((val) => new Set(val.seatIds).size === val.seatIds.length, {
    message: "Duplicate seatIds are not allowed",
    path: ["seatIds"],
  });

export type CancelSeatsBodyInput = z.infer<typeof CancelSeatsBodySchema>;

export const RescheduleBookingBodySchema = z
  .object({
    targetTripId: z.string().trim().min(1, "targetTripId is required"),
    targetSeatIds: z
      .array(z.string().trim().min(1))
      .min(1, "Select at least 1 replacement seat")
      .max(MAX_SEATS_PER_BOOKING),
  })
  .refine(
    (val) => new Set(val.targetSeatIds).size === val.targetSeatIds.length,
    {
      message: "Duplicate targetSeatIds are not allowed",
      path: ["targetSeatIds"],
    }
  );

export type RescheduleBookingBodyInput = z.infer<
  typeof RescheduleBookingBodySchema
>;

export interface BookingDto {
  id: string;
  pnr: string;
  userId: string;
  tripId: string;
  trainNumber: string;
  trainName: string;
  fromStopIndex: number;
  toStopIndex: number;
  fromStationCode: string;
  fromStationName: string;
  toStationCode: string;
  toStationName: string;
  boardingDepartureAt: string;
  alightingArrivalAt: string;
  seatIds: string[];
  passengers: PassengerInput[];
  totalAmountBDT: number;
  refundAmountBDT: number;
  status: BookingStatus;
  cancelledAt?: string;
  qrToken: string;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  idempotencyKey: string;
  holdId: string;
  provider: PaymentProvider;
  providerTxnId: string;
  methodHint?: string;
  amountBDT: number;
  refundAmountBDT: number;
  status: PaymentStatus;
  createdAt: string;
}

export interface CheckoutResponseDto {
  booking: BookingDto;
  payment: PaymentDto;
}

export interface CancelBookingResponseDto {
  booking: BookingDto;
  refundAmountBDT: number;
  refundPercentage: number;
}

export interface CancelSeatsResponseDto {
  booking: BookingDto;
  cancelledSeatIds: string[];
  refundAmountBDT: number;
  refundPercentage: number;
}

export interface RescheduleBookingResponseDto {
  booking: BookingDto;
  fareDifferenceBDT: number;
  refundAmountBDT: number;
}

export interface VerifiedBookingDto {
  valid: boolean;
  pnr: string;
  status: BookingStatus;
  trainNumber: string;
  trainName: string;
  fromStationCode: string;
  fromStationName: string;
  toStationCode: string;
  toStationName: string;
  boardingDepartureAt: string;
  alightingArrivalAt: string;
  seatIds: string[];
  passengerCount: number;
  totalAmountBDT: number;
}
