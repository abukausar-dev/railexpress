import { z } from "zod";
import { MAX_SEATS_PER_BOOKING, type SeatClass } from "./api";

export type BookingStatus =
  | "CONFIRMED"
  | "CANCELLED_BY_USER"
  | "CANCELLED_BY_ADMIN";

export type PaymentProvider = "SIMULATED" | "STRIPE" | "SSLCOMMERZ";
export type PaymentStatus =
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "TIMED_OUT"
  | "REFUNDED";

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
  seatId: z.string().trim().min(1),
  name: z
    .string()
    .trim()
    .min(2, "Passenger name must be at least 2 characters")
    .max(80),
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

export const CheckoutPassengersSchema = z
  .array(PassengerInputSchema)
  .min(1, "At least 1 passenger is required")
  .max(MAX_SEATS_PER_BOOKING);

export interface CreateHoldInput {
  tripId: string;
  fromStopIndex: number;
  toStopIndex: number;
  seatIds: string[];
}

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
  qrToken: string;
  createdAt: string;
  cancelledAt?: string;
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
