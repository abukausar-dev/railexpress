import type { ObjectId } from "mongodb";
import type { SeatClass } from "./api.js";

export type UserRole = "USER" | "ADMIN";
export type TripStatus = "SCHEDULED" | "CANCELLED";
export type ReservationStatus = "LOCKED" | "BOOKED";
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

export interface UserDoc {
  _id?: ObjectId;
  name: string;
  email: string;
  phone: string | null;
  passwordHash: string | null;
  googleId?: string;
  emailVerified: boolean;
  verificationTokenHash?: string | null;
  verificationExpiresAt?: Date | null;
  resetTokenHash?: string | null;
  resetExpiresAt?: Date | null;
  refreshTokenHash?: string | null;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface StationDoc {
  _id?: ObjectId;
  code: string;
  name: string;
  city: string;
  division: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface TrainStop {
  stopIndex: number;
  stationId: ObjectId;
  stationCode: string;
  stationName: string;
  arrivalOffsetMin: number;
  departureOffsetMin: number;
  distanceKm: number;
}

export interface CoachSeatTemplate {
  seatId: string;
  row: number;
  col: number;
  isWindow: boolean;
}

export interface TrainCoachTemplate {
  coachCode: string;
  seatClass: SeatClass;
  rows: number;
  cols: number;
  seats: CoachSeatTemplate[];
}

export interface TrainDoc {
  _id?: ObjectId;
  trainNumber: string;
  name: string;
  runningDays: number[];
  departureTimeHHMM: string;
  stops: TrainStop[];
  coaches: TrainCoachTemplate[];
  ratePerKm: Record<SeatClass, number>;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SeatSegmentReservation {
  fromStopIndex: number;
  toStopIndex: number;
  status: ReservationStatus;
  userId: ObjectId;
  holdId?: string;
  expiresAt?: Date;
  bookingId?: ObjectId;
}

export interface SeatHoldDoc {
  _id?: ObjectId;
  holdId: string;
  userId: ObjectId;
  tripId: ObjectId;
  fromStopIndex: number;
  toStopIndex: number;
  seatIds: string[];
  unitFareBDT: number;
  totalAmountBDT: number;
  expiresAt: Date;
  createdAt: Date;
}

export interface TripSeat {
  seatId: string;
  coachCode: string;
  seatClass: SeatClass;
  row: number;
  col: number;
  isWindow: boolean;
  blocked: boolean;
  reservations: SeatSegmentReservation[];
}

export interface TripDoc {
  _id?: ObjectId;
  trainId: ObjectId;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  departureAt: Date;
  status: TripStatus;
  stops: TrainStop[];
  ratePerKm: Record<SeatClass, number>;
  seats: TripSeat[];
  createdAt: Date;
  updatedAt: Date;
}

export interface BookingPassenger {
  seatId: string;
  name: string;
  age: number;
  gender: "MALE" | "FEMALE" | "OTHER";
  phone: string;
  email: string;
  nidOrPassport?: string;
}

export interface BookingDoc {
  _id?: ObjectId;
  pnr: string;
  userId: ObjectId;
  tripId: ObjectId;
  trainId: ObjectId;
  trainNumber: string;
  trainName: string;
  fromStopIndex: number;
  toStopIndex: number;
  fromStationCode: string;
  toStationCode: string;
  fromStationName: string;
  toStationName: string;
  boardingDepartureAt: Date;
  alightingArrivalAt: Date;
  seatIds: string[];
  passengers: BookingPassenger[];
  totalAmountBDT: number;
  refundAmountBDT: number;
  status: BookingStatus;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentDoc {
  _id?: ObjectId;
  idempotencyKey: string;
  holdId: string;
  bookingId: ObjectId | null;
  userId: ObjectId;
  provider: PaymentProvider;
  providerTxnId: string;
  valId?: string;
  bankTranId?: string;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  methodHint?: string;
  amountBDT: number;
  refundAmountBDT: number;
  status: PaymentStatus;
  failureReason?: string;
  pendingCheckout?: {
    passengers: BookingPassenger[];
    methodHint?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditLogDoc {
  _id?: ObjectId;
  actorId: ObjectId | null;
  actorRole: UserRole | "SYSTEM";
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}
