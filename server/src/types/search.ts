import { z } from "zod";
import { SeatClassSchema, type SeatClass } from "./api.js";
import type { TripStatus } from "./db.js";
import type { ComputedSeatStatus } from "../utils/segments.js";

export const TrainSearchQuerySchema = z
  .object({
    from: z
      .string()
      .trim()
      .min(2, "Origin station code is required")
      .max(12)
      .transform((v) => v.toUpperCase()),
    to: z
      .string()
      .trim()
      .min(2, "Destination station code is required")
      .max(12)
      .transform((v) => v.toUpperCase()),
    date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "date must use YYYY-MM-DD format"),
    seatClass: SeatClassSchema.optional(),
  })
  .refine((val) => val.from !== val.to, {
    message: "Origin and destination stations must be different",
    path: ["to"],
  });

export type TrainSearchQueryInput = z.infer<typeof TrainSearchQuerySchema>;

export interface StationDto {
  id: string;
  code: string;
  name: string;
  city: string;
  division: string;
}

export interface SearchStopDto {
  stopIndex: number;
  stationCode: string;
  stationName: string;
  arrivalAt: string;
  departureAt: string;
  distanceKm: number;
  isBoardingStop: boolean;
  isAlightingStop: boolean;
  inSegment: boolean;
}

export interface SearchClassAvailabilityDto {
  seatClass: SeatClass;
  fareBDT: number;
  availableSeats: number;
}

export interface SearchTripDto {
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
  distanceKm: number;
  boardingDepartureAt: string;
  alightingArrivalAt: string;
  durationMinutes: number;
  bookable: boolean;
  stops: SearchStopDto[];
  classes: SearchClassAvailabilityDto[];
}

export const TripSeatsQuerySchema = z
  .object({
    fromStop: z.coerce
      .number()
      .int("fromStop must be an integer")
      .min(0, "fromStop must be >= 0"),
    toStop: z.coerce
      .number()
      .int("toStop must be an integer")
      .min(1, "toStop must be >= 1"),
  })
  .refine((val) => val.fromStop < val.toStop, {
    message: "fromStop must be less than toStop",
    path: ["toStop"],
  });

export type TripSeatsQueryInput = z.infer<typeof TripSeatsQuerySchema>;

export interface TripSeatDto {
  seatId: string;
  coachCode: string;
  seatClass: SeatClass;
  row: number;
  col: number;
  isWindow: boolean;
  status: ComputedSeatStatus;
}

export interface TripCoachDto {
  coachCode: string;
  seatClass: SeatClass;
  fareBDT: number;
  rows: number;
  cols: number;
  availableSeats: number;
  totalSeats: number;
  seats: TripSeatDto[];
}

export interface TripSeatMapDto {
  trip: {
    tripId: string;
    trainNumber: string;
    trainName: string;
    journeyDate: string;
    status: TripStatus;
    fromStopIndex: number;
    toStopIndex: number;
    fromStationCode: string;
    fromStationName: string;
    toStationCode: string;
    toStationName: string;
    distanceKm: number;
    boardingDepartureAt: string;
    alightingArrivalAt: string;
    durationMinutes: number;
    bookable: boolean;
    stops: SearchStopDto[];
  };
  coaches: TripCoachDto[];
}
