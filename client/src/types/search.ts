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
