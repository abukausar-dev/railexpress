import { ObjectId, type Db } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  TripCoachDto,
  TripSeatDto,
  TripSeatMapDto,
  TripSeatsQueryInput,
} from "../types/search.js";
import {
  calculateSegmentFareBDT,
  getSeatStatusForSegment,
  getStopTimestamp,
  isBookingOpenForBoardingStop,
} from "../utils/segments.js";
import { mapSearchStops } from "./searchService.js";

export async function getTripSeatMap(
  db: Db,
  tripIdRaw: string,
  query: TripSeatsQueryInput,
  now: Date = new Date()
): Promise<TripSeatMapDto> {
  if (!ObjectId.isValid(tripIdRaw)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid tripId format.");
  }

  const tripId = new ObjectId(tripIdRaw);
  const cols = getCollections(db);
  const trip = await cols.trips.findOne({ _id: tripId });
  if (!trip) {
    throw new AppError(404, "NOT_FOUND", "Trip not found.");
  }

  const sortedStops = [...trip.stops].sort((a, b) => a.stopIndex - b.stopIndex);
  const fromStop = sortedStops.find((s) => s.stopIndex === query.fromStop);
  const toStop = sortedStops.find((s) => s.stopIndex === query.toStop);

  if (!fromStop || !toStop || fromStop.stopIndex >= toStop.stopIndex) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Requested fromStop/toStop range is invalid for this trip."
    );
  }

  const boardingDepartureAt = getStopTimestamp(
    trip.departureAt,
    fromStop.departureOffsetMin
  );
  const alightingArrivalAt = getStopTimestamp(
    trip.departureAt,
    toStop.arrivalOffsetMin
  );
  const distanceKm = Math.max(10, toStop.distanceKm - fromStop.distanceKm);
  const durationMinutes = Math.max(
    0,
    toStop.arrivalOffsetMin - fromStop.departureOffsetMin
  );
  const bookable =
    trip.status === "SCHEDULED" &&
    isBookingOpenForBoardingStop(boardingDepartureAt, now);

  const coachGroups = new Map<string, TripSeatDto[]>();
  for (const seat of trip.seats) {
    const status = getSeatStatusForSegment(
      seat,
      fromStop.stopIndex,
      toStop.stopIndex,
      now
    );
    const list = coachGroups.get(seat.coachCode) ?? [];
    list.push({
      seatId: seat.seatId,
      coachCode: seat.coachCode,
      seatClass: seat.seatClass,
      row: seat.row,
      col: seat.col,
      isWindow: seat.isWindow,
      status,
    });
    coachGroups.set(seat.coachCode, list);
  }

  const coaches: TripCoachDto[] = [];
  for (const [coachCode, seats] of coachGroups.entries()) {
    seats.sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));
    const firstSeat = seats[0];
    if (!firstSeat) continue;

    const maxRow = seats.reduce((acc, s) => Math.max(acc, s.row), 0);
    const maxCol = seats.reduce((acc, s) => Math.max(acc, s.col), 0);
    const availableSeats = seats.filter((s) => s.status === "AVAILABLE").length;

    coaches.push({
      coachCode,
      seatClass: firstSeat.seatClass,
      fareBDT: calculateSegmentFareBDT(
        distanceKm,
        firstSeat.seatClass,
        trip.ratePerKm
      ),
      rows: maxRow + 1,
      cols: maxCol + 1,
      availableSeats,
      totalSeats: seats.length,
      seats,
    });
  }

  return {
    trip: {
      tripId: trip._id ? trip._id.toHexString() : tripIdRaw,
      trainNumber: trip.trainNumber,
      trainName: trip.trainName,
      journeyDate: trip.journeyDate,
      status: trip.status,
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
      stops: mapSearchStops(
        sortedStops,
        trip.departureAt,
        fromStop.stopIndex,
        toStop.stopIndex
      ),
    },
    coaches,
  };
}
