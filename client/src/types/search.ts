import type { SeatClass } from "./api";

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

export type ComputedSeatStatus = "AVAILABLE" | "LOCKED" | "BOOKED" | "BLOCKED";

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
    status: "SCHEDULED" | "CANCELLED";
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
