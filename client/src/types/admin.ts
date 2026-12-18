import type { SeatClass } from "./api";
import type { BookingStatus } from "./booking";

export type TripStatus = "SCHEDULED" | "CANCELLED";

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

export interface AdminTripSeatItemDto {
  seatId: string;
  coachCode: string;
  seatClass: SeatClass;
  row: number;
  col: number;
  isWindow: boolean;
  blocked: boolean;
  hasBookedReservation: boolean;
  hasActiveLock: boolean;
}

export interface AdminTripDetailDto extends AdminTripSummaryDto {
  seats: AdminTripSeatItemDto[];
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
  actorRole: "USER" | "ADMIN" | "SYSTEM";
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface AdminCancelBookingResponseDto {
  booking: import("./booking").BookingDto;
  refundAmountBDT: number;
}

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "USER" | "ADMIN";
  emailVerified: boolean;
  createdAt: string;
}
