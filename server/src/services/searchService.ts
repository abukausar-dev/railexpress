import type { Db } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import { ADVANCE_BOOKING_DAYS, type SeatClass } from "../types/api.js";
import type { TrainStop, TripDoc } from "../types/db.js";
import type {
  SearchClassAvailabilityDto,
  SearchStopDto,
  SearchTripDto,
  StationDto,
  TrainSearchQueryInput,
} from "../types/search.js";
import {
  calculateSegmentFareBDT,
  getDhakaDateParts,
  getSeatStatusForSegment,
  getStopTimestamp,
  isBookingOpenForBoardingStop,
} from "../utils/segments.js";

const SEAT_CLASS_ORDER: readonly SeatClass[] = [
  "AC_BERTH",
  "AC_CHAIR",
  "FIRST_CHAIR",
  "SHOVAN_CHAIR",
];

function isValidCalendarDate(ymd: string): boolean {
  const [yStr, mStr, dStr] = ymd.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

function addDaysYmd(ymd: string, days: number): string {
  const [yStr, mStr, dStr] = ymd.split("-");
  const probe = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + days));
  return probe.toISOString().slice(0, 10);
}

/**
 * Validates that the requested journey date is a real calendar date within
 * [today, today + ADVANCE_BOOKING_DAYS] in Asia/Dhaka (UTC+06:00).
 */
export function assertJourneyDateWithinHorizon(
  journeyDate: string,
  now: Date = new Date()
): void {
  if (!isValidCalendarDate(journeyDate)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid calendar journey date.");
  }

  const { journeyDate: todayDhaka } = getDhakaDateParts(now);
  const maxDateDhaka = addDaysYmd(todayDhaka, ADVANCE_BOOKING_DAYS);

  if (journeyDate < todayDhaka || journeyDate > maxDateDhaka) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Journey date must be between ${todayDhaka} and ${maxDateDhaka} (Asia/Dhaka).`
    );
  }
}

export function mapSearchStops(
  sortedStops: TrainStop[],
  tripDepartureAt: Date,
  fromStopIndex: number,
  toStopIndex: number
): SearchStopDto[] {
  return sortedStops.map((stop) => ({
    stopIndex: stop.stopIndex,
    stationCode: stop.stationCode,
    stationName: stop.stationName,
    arrivalAt: getStopTimestamp(tripDepartureAt, stop.arrivalOffsetMin).toISOString(),
    departureAt: getStopTimestamp(
      tripDepartureAt,
      stop.departureOffsetMin
    ).toISOString(),
    distanceKm: stop.distanceKm,
    isBoardingStop: stop.stopIndex === fromStopIndex,
    isAlightingStop: stop.stopIndex === toStopIndex,
    inSegment: stop.stopIndex >= fromStopIndex && stop.stopIndex <= toStopIndex,
  }));
}

export async function listActiveStations(db: Db): Promise<StationDto[]> {
  const cols = getCollections(db);
  const docs = await cols.stations.find({ active: true }).sort({ name: 1 }).toArray();
  return docs.map((doc) => ({
    id: doc._id ? doc._id.toHexString() : doc.code,
    code: doc.code,
    name: doc.name,
    city: doc.city,
    division: doc.division,
  }));
}

function mapTripToSearchDto(
  trip: TripDoc,
  query: TrainSearchQueryInput,
  now: Date
): SearchTripDto | null {
  const sortedStops = [...trip.stops].sort((a, b) => a.stopIndex - b.stopIndex);
  const fromStop = sortedStops.find((stop) => stop.stationCode === query.from);
  const toStop = sortedStops.find((stop) => stop.stationCode === query.to);

  if (!fromStop || !toStop || fromStop.stopIndex >= toStop.stopIndex) {
    return null;
  }

  const boardingDepartureAt = getStopTimestamp(
    trip.departureAt,
    fromStop.departureOffsetMin
  );
  // Exclude trips whose passenger boarding stop has already departed
  if (boardingDepartureAt.getTime() <= now.getTime()) {
    return null;
  }

  const alightingArrivalAt = getStopTimestamp(
    trip.departureAt,
    toStop.arrivalOffsetMin
  );
  const distanceKm = Math.max(10, toStop.distanceKm - fromStop.distanceKm);
  const durationMinutes = Math.max(
    0,
    toStop.arrivalOffsetMin - fromStop.departureOffsetMin
  );
  const bookable = isBookingOpenForBoardingStop(boardingDepartureAt, now);

  const availableByClass = new Map<SeatClass, number>();
  const classesPresent = new Set<SeatClass>();

  for (const seat of trip.seats) {
    classesPresent.add(seat.seatClass);
    const status = getSeatStatusForSegment(
      seat,
      fromStop.stopIndex,
      toStop.stopIndex,
      now
    );
    if (status === "AVAILABLE") {
      availableByClass.set(
        seat.seatClass,
        (availableByClass.get(seat.seatClass) ?? 0) + 1
      );
    }
  }

  const targetClasses = query.seatClass
    ? SEAT_CLASS_ORDER.filter((cls) => cls === query.seatClass && classesPresent.has(cls))
    : SEAT_CLASS_ORDER.filter((cls) => classesPresent.has(cls));

  if (targetClasses.length === 0) {
    return null;
  }

  const classes: SearchClassAvailabilityDto[] = targetClasses.map((seatClass) => ({
    seatClass,
    fareBDT: calculateSegmentFareBDT(distanceKm, seatClass, trip.ratePerKm),
    availableSeats: availableByClass.get(seatClass) ?? 0,
  }));

  const stops = mapSearchStops(
    sortedStops,
    trip.departureAt,
    fromStop.stopIndex,
    toStop.stopIndex
  );

  return {
    tripId: trip._id ? trip._id.toHexString() : `${trip.trainNumber}-${trip.journeyDate}`,
    trainNumber: trip.trainNumber,
    trainName: trip.trainName,
    journeyDate: trip.journeyDate,
    fromStopIndex: fromStop.stopIndex,
    toStopIndex: toStop.stopIndex,
    fromStationCode: fromStop.stationCode,
    fromStationName: fromStop.stationName,
    toStationCode: toStop.stationCode,
    toStationName: toStop.stationName,
    distanceKm,
    boardingDepartureAt: boardingDepartureAt.toISOString(),
    alightingArrivalAt: alightingArrivalAt.toISOString(),
    durationMinutes,
    bookable,
    stops,
    classes,
  };
}

export async function searchScheduledTrips(
  db: Db,
  query: TrainSearchQueryInput,
  now: Date = new Date()
): Promise<SearchTripDto[]> {
  assertJourneyDateWithinHorizon(query.date, now);

  const cols = getCollections(db);
  const candidateTrips = await cols.trips
    .find({
      journeyDate: query.date,
      status: "SCHEDULED",
      "stops.stationCode": { $all: [query.from, query.to] },
    })
    .toArray();

  const results: SearchTripDto[] = [];
  for (const trip of candidateTrips) {
    const mapped = mapTripToSearchDto(trip, query, now);
    if (mapped) {
      results.push(mapped);
    }
  }

  results.sort((a, b) =>
    a.boardingDepartureAt.localeCompare(b.boardingDepartureAt)
  );

  return results;
}
