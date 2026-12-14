import crypto from "node:crypto";
import { ObjectId, type Db } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import { SEAT_LOCK_MINUTES, type SeatClass } from "../types/api.js";
import type { CreateHoldInput, HoldDto } from "../types/booking.js";
import type { SeatHoldDoc, SeatSegmentReservation, TripDoc } from "../types/db.js";
import {
  calculateSegmentFareBDT,
  getStopTimestamp,
  isBookingOpenForBoardingStop,
} from "../utils/segments.js";

function parseObjectId(raw: string, fieldName: string): ObjectId {
  if (!ObjectId.isValid(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName} format.`);
  }
  return new ObjectId(raw);
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function formatHoldDto(
  hold: SeatHoldDoc,
  trip: TripDoc,
  seatClass: SeatClass
): HoldDto {
  const sortedStops = [...trip.stops].sort((a, b) => a.stopIndex - b.stopIndex);
  const fromStop = sortedStops.find((s) => s.stopIndex === hold.fromStopIndex);
  const toStop = sortedStops.find((s) => s.stopIndex === hold.toStopIndex);

  const boardingDepartureAt = fromStop
    ? getStopTimestamp(trip.departureAt, fromStop.departureOffsetMin)
    : trip.departureAt;
  const alightingArrivalAt = toStop
    ? getStopTimestamp(trip.departureAt, toStop.arrivalOffsetMin)
    : trip.departureAt;

  return {
    holdId: hold.holdId,
    tripId: hold.tripId.toHexString(),
    trainNumber: trip.trainNumber,
    trainName: trip.trainName,
    journeyDate: trip.journeyDate,
    fromStopIndex: hold.fromStopIndex,
    toStopIndex: hold.toStopIndex,
    fromStationCode: fromStop?.stationCode ?? "",
    fromStationName: fromStop?.stationName ?? "",
    toStationCode: toStop?.stationCode ?? "",
    toStationName: toStop?.stationName ?? "",
    boardingDepartureAt: boardingDepartureAt.toISOString(),
    alightingArrivalAt: alightingArrivalAt.toISOString(),
    seatIds: hold.seatIds,
    seatClass,
    unitFareBDT: hold.unitFareBDT,
    totalAmountBDT: hold.totalAmountBDT,
    expiresAt: hold.expiresAt.toISOString(),
  };
}

export async function createSeatHold(
  db: Db,
  userIdRaw: string,
  input: CreateHoldInput,
  now: Date = new Date()
): Promise<HoldDto> {
  const userId = parseObjectId(userIdRaw, "userId");
  const tripId = parseObjectId(input.tripId, "tripId");
  const cols = getCollections(db);

  const trip = await cols.trips.findOne({ _id: tripId, status: "SCHEDULED" });
  if (!trip) {
    throw new AppError(404, "NOT_FOUND", "Scheduled trip not found.");
  }

  const fromStop = trip.stops.find((s) => s.stopIndex === input.fromStopIndex);
  const toStop = trip.stops.find((s) => s.stopIndex === input.toStopIndex);
  if (!fromStop || !toStop || fromStop.stopIndex >= toStop.stopIndex) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Requested boarding/alighting stop indices are invalid for this trip."
    );
  }

  const boardingDepartureAt = getStopTimestamp(
    trip.departureAt,
    fromStop.departureOffsetMin
  );
  if (!isBookingOpenForBoardingStop(boardingDepartureAt, now)) {
    throw new AppError(
      400,
      "BOOKING_CUTOFF_PASSED",
      "Online booking closes 30 minutes before boarding stop departure."
    );
  }

  const seatLookup = new Map(trip.seats.map((s) => [s.seatId, s]));
  const selectedClasses = new Set<SeatClass>();
  for (const seatId of input.seatIds) {
    const seat = seatLookup.get(seatId);
    if (!seat) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Seat ${seatId} does not exist on this trip.`
      );
    }
    if (seat.blocked) {
      throw new AppError(
        409,
        "SEAT_CONFLICT",
        `Seat ${seatId} is blocked for maintenance.`
      );
    }
    selectedClasses.add(seat.seatClass);
  }

  if (selectedClasses.size !== 1) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "All seats in a hold must belong to the same coach class."
    );
  }

  const [seatClass] = Array.from(selectedClasses);
  if (!seatClass) {
    throw new AppError(400, "VALIDATION_ERROR", "Unable to determine seat class.");
  }

  const distanceKm = Math.max(10, toStop.distanceKm - fromStop.distanceKm);
  const unitFareBDT = calculateSegmentFareBDT(
    distanceKm,
    seatClass,
    trip.ratePerKm
  );
  const totalAmountBDT = unitFareBDT * input.seatIds.length;
  const expiresAt = new Date(now.getTime() + SEAT_LOCK_MINUTES * 60_000);
  const holdId = `HOLD-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  // Clear any expired hold records owned by this user before enforcing unique 1-hold/user
  await cols.seatHolds.deleteMany({
    userId,
    expiresAt: { $lte: now },
  });

  const existingActive = await cols.seatHolds.findOne({
    userId,
    expiresAt: { $gt: now },
  });
  if (existingActive) {
    throw new AppError(
      409,
      "ACTIVE_HOLD_EXISTS",
      "You already have an active seat hold. Release it or complete checkout first."
    );
  }

  // Lazy cleanup of expired LOCKED segment entries on this trip
  await cols.trips.updateOne(
    { _id: tripId },
    {
      $pull: {
        "seats.$[].reservations": {
          status: "LOCKED",
          expiresAt: { $lte: now },
        },
      },
    }
  );

  const holdDoc: SeatHoldDoc = {
    holdId,
    userId,
    tripId,
    fromStopIndex: input.fromStopIndex,
    toStopIndex: input.toStopIndex,
    seatIds: [...input.seatIds],
    unitFareBDT,
    totalAmountBDT,
    expiresAt,
    createdAt: now,
  };

  try {
    await cols.seatHolds.insertOne(holdDoc);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(
        409,
        "ACTIVE_HOLD_EXISTS",
        "You already have an active seat hold. Release it or complete checkout first."
      );
    }
    throw err;
  }

  const reservation: SeatSegmentReservation = {
    fromStopIndex: input.fromStopIndex,
    toStopIndex: input.toStopIndex,
    status: "LOCKED",
    userId,
    holdId,
    expiresAt,
  };

  try {
    const lockedTrip = await cols.trips.findOneAndUpdate(
      {
        _id: tripId,
        status: "SCHEDULED",
        seats: {
          $all: input.seatIds.map((seatId) => ({
            $elemMatch: {
              seatId,
              blocked: false,
              reservations: {
                $not: {
                  $elemMatch: {
                    fromStopIndex: { $lt: input.toStopIndex },
                    toStopIndex: { $gt: input.fromStopIndex },
                    $or: [
                      { status: "BOOKED" },
                      { status: "LOCKED", expiresAt: { $gt: now } },
                    ],
                  },
                },
              },
            },
          })),
        },
      },
      {
        $push: {
          "seats.$[targetSeat].reservations": reservation,
        },
        $set: { updatedAt: now },
      },
      {
        arrayFilters: [{ "targetSeat.seatId": { $in: input.seatIds } }],
        returnDocument: "after",
      }
    );

    if (!lockedTrip) {
      await cols.seatHolds.deleteOne({ holdId });
      throw new AppError(
        409,
        "SEAT_CONFLICT",
        "One or more selected seats are already reserved for this segment."
      );
    }

    return formatHoldDto(holdDoc, lockedTrip, seatClass);
  } catch (err) {
    await cols.seatHolds.deleteOne({ holdId });
    throw err;
  }
}

export async function getActiveHoldForUser(
  db: Db,
  userIdRaw: string,
  now: Date = new Date()
): Promise<HoldDto | null> {
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);

  await cols.seatHolds.deleteMany({
    userId,
    expiresAt: { $lte: now },
  });

  const hold = await cols.seatHolds.findOne({
    userId,
    expiresAt: { $gt: now },
  });
  if (!hold) {
    return null;
  }

  const trip = await cols.trips.findOne({ _id: hold.tripId });
  if (!trip) {
    await cols.seatHolds.deleteOne({ holdId: hold.holdId });
    return null;
  }

  const firstSeat = trip.seats.find((s) => s.seatId === hold.seatIds[0]);
  const seatClass: SeatClass = firstSeat?.seatClass ?? "SHOVAN_CHAIR";
  return formatHoldDto(hold, trip, seatClass);
}

export async function releaseHoldByUser(
  db: Db,
  holdId: string,
  userIdRaw: string,
  now: Date = new Date()
): Promise<{ released: true }> {
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);

  const hold = await cols.seatHolds.findOne({ holdId });
  if (!hold) {
    throw new AppError(404, "NOT_FOUND", "Seat hold not found.");
  }

  if (!hold.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to release this seat hold."
    );
  }

  await cols.seatHolds.deleteOne({ holdId });
  await cols.trips.updateOne(
    { _id: hold.tripId },
    {
      $pull: {
        "seats.$[].reservations": { holdId },
      },
      $set: { updatedAt: now },
    }
  );

  return { released: true };
}
