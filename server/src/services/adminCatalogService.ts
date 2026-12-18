import type { Db, ObjectId } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  AdminStationDto,
  AdminTrainDto,
  AdminTripDetailDto,
  AdminTripSummaryDto,
  CreateStationInput,
  CreateTrainInput,
  GenerateTripsInput,
  GenerateTripsResultDto,
  UpdateStationInput,
  UpdateTrainInput,
} from "../types/admin.js";
import type {
  StationDoc,
  TrainCoachTemplate,
  TrainDoc,
  TrainStop,
  TripDoc,
} from "../types/db.js";
import { isDuplicateKeyError, parseObjectId } from "../utils/objectId.js";
import { generateCoachSeats, isReservationActive } from "../utils/segments.js";
import { recordAuditLog } from "./auditService.js";
import { buildTripDepartureDate, buildTripSeats } from "./tripHorizonService.js";

function formatStationDto(doc: StationDoc): AdminStationDto {
  return {
    id: doc._id ? doc._id.toHexString() : doc.code,
    code: doc.code,
    name: doc.name,
    city: doc.city,
    division: doc.division,
    active: doc.active,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function formatTrainDto(doc: TrainDoc): AdminTrainDto {
  return {
    id: doc._id ? doc._id.toHexString() : doc.trainNumber,
    trainNumber: doc.trainNumber,
    name: doc.name,
    runningDays: doc.runningDays,
    departureTimeHHMM: doc.departureTimeHHMM,
    stops: [...doc.stops]
      .sort((a, b) => a.stopIndex - b.stopIndex)
      .map((s) => ({
        stopIndex: s.stopIndex,
        stationId: s.stationId.toHexString(),
        stationCode: s.stationCode,
        stationName: s.stationName,
        arrivalOffsetMin: s.arrivalOffsetMin,
        departureOffsetMin: s.departureOffsetMin,
        distanceKm: s.distanceKm,
      })),
    coaches: doc.coaches.map((c) => ({
      coachCode: c.coachCode,
      seatClass: c.seatClass,
      rows: c.rows,
      cols: c.cols,
      totalSeats: c.seats.length,
    })),
    ratePerKm: doc.ratePerKm,
    active: doc.active,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function formatTripSummaryDto(doc: TripDoc): AdminTripSummaryDto {
  const sortedStops = [...doc.stops].sort((a, b) => a.stopIndex - b.stopIndex);
  const origin = sortedStops[0]?.stationCode ?? "";
  const dest = sortedStops[sortedStops.length - 1]?.stationCode ?? "";
  const blockedSeats = doc.seats.filter((s) => s.blocked).length;
  const bookedSeatInstances = doc.seats.filter((s) =>
    s.reservations.some((r) => r.status === "BOOKED"),
  ).length;

  return {
    id: doc._id ? doc._id.toHexString() : `${doc.trainNumber}-${doc.journeyDate}`,
    trainId: doc.trainId.toHexString(),
    trainNumber: doc.trainNumber,
    trainName: doc.trainName,
    journeyDate: doc.journeyDate,
    departureAt: doc.departureAt.toISOString(),
    status: doc.status,
    routeLabel: `${origin} → ${dest}`,
    totalSeats: doc.seats.length,
    blockedSeats,
    bookedSeatInstances,
  };
}

export async function listAdminStations(db: Db): Promise<AdminStationDto[]> {
  const cols = getCollections(db);
  const docs = await cols.stations.find().sort({ code: 1 }).toArray();
  return docs.map(formatStationDto);
}

export async function createAdminStation(
  db: Db,
  actorIdRaw: string,
  input: CreateStationInput,
  now: Date = new Date(),
): Promise<AdminStationDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const cols = getCollections(db);

  const doc: StationDoc = {
    code: input.code,
    name: input.name,
    city: input.city,
    division: input.division,
    active: input.active,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const res = await cols.stations.insertOne(doc);
    doc._id = res.insertedId;
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(409, "CONFLICT", `Station code ${input.code} already exists.`);
    }
    throw err;
  }

  await recordAuditLog(db, {
    actorId,
    actorRole: "ADMIN",
    action: "STATION_CREATED",
    resourceType: "STATION",
    resourceId: doc._id.toHexString(),
    metadata: { code: doc.code, name: doc.name },
    createdAt: now,
  });

  return formatStationDto(doc);
}

export async function updateAdminStation(
  db: Db,
  actorIdRaw: string,
  stationIdRaw: string,
  input: UpdateStationInput,
  now: Date = new Date(),
): Promise<AdminStationDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const stationId = parseObjectId(stationIdRaw, "stationId");
  const cols = getCollections(db);

  const updated = await cols.stations.findOneAndUpdate(
    { _id: stationId },
    {
      $set: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.division !== undefined ? { division: input.division } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Station not found.");
  }

  await recordAuditLog(db, {
    actorId,
    actorRole: "ADMIN",
    action: "STATION_UPDATED",
    resourceType: "STATION",
    resourceId: stationId.toHexString(),
    metadata: { ...input, code: updated.code },
    createdAt: now,
  });

  return formatStationDto(updated);
}

export async function listAdminTrains(db: Db): Promise<AdminTrainDto[]> {
  const cols = getCollections(db);
  const docs = await cols.trains.find().sort({ trainNumber: 1 }).toArray();
  return docs.map(formatTrainDto);
}

export async function createAdminTrain(
  db: Db,
  actorIdRaw: string,
  input: CreateTrainInput,
  now: Date = new Date(),
): Promise<AdminTrainDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const cols = getCollections(db);

  const stationCodes = [...new Set(input.stops.map((s) => s.stationCode))];
  if (stationCodes.length !== input.stops.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Train stops cannot contain duplicate stations.");
  }

  const stations = await cols.stations.find({ code: { $in: stationCodes } }).toArray();
  const stationByCode = new Map(stations.map((s) => [s.code, s]));

  const resolvedStops: TrainStop[] = [];
  let prevDistance = -1;
  let prevDep = -1;

  for (let idx = 0; idx < input.stops.length; idx += 1) {
    const stopInput = input.stops[idx]!;
    const station = stationByCode.get(stopInput.stationCode);
    if (!station?._id) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Unknown station code ${stopInput.stationCode} in train stops.`,
      );
    }
    if (stopInput.departureOffsetMin < stopInput.arrivalOffsetMin) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Stop ${stopInput.stationCode} departureOffsetMin cannot precede arrivalOffsetMin.`,
      );
    }
    if (idx > 0 && (stopInput.distanceKm <= prevDistance || stopInput.arrivalOffsetMin < prevDep)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Train stops must have strictly increasing distanceKm and non-decreasing timing.",
      );
    }
    prevDistance = stopInput.distanceKm;
    prevDep = stopInput.departureOffsetMin;

    resolvedStops.push({
      stopIndex: idx,
      stationId: station._id,
      stationCode: station.code,
      stationName: station.name,
      arrivalOffsetMin: stopInput.arrivalOffsetMin,
      departureOffsetMin: stopInput.departureOffsetMin,
      distanceKm: stopInput.distanceKm,
    });
  }

  const uniqueCoaches = new Set(input.coaches.map((c) => c.coachCode));
  if (uniqueCoaches.size !== input.coaches.length) {
    throw new AppError(400, "VALIDATION_ERROR", "Coach codes on a train must be unique.");
  }

  const coaches: TrainCoachTemplate[] = input.coaches.map((c) => ({
    coachCode: c.coachCode,
    seatClass: c.seatClass,
    rows: c.rows,
    cols: c.cols,
    seats: generateCoachSeats(c.coachCode, c.rows, c.cols),
  }));

  const doc: TrainDoc = {
    trainNumber: input.trainNumber,
    name: input.name,
    runningDays: [...new Set(input.runningDays)].sort((a, b) => a - b),
    departureTimeHHMM: input.departureTimeHHMM,
    stops: resolvedStops,
    coaches,
    ratePerKm: input.ratePerKm,
    active: input.active,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const res = await cols.trains.insertOne(doc);
    doc._id = res.insertedId;
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(409, "CONFLICT", `Train number ${input.trainNumber} already exists.`);
    }
    throw err;
  }

  await recordAuditLog(db, {
    actorId,
    actorRole: "ADMIN",
    action: "TRAIN_CREATED",
    resourceType: "TRAIN",
    resourceId: doc._id.toHexString(),
    metadata: { trainNumber: doc.trainNumber, name: doc.name },
    createdAt: now,
  });

  return formatTrainDto(doc);
}

export async function updateAdminTrain(
  db: Db,
  actorIdRaw: string,
  trainIdRaw: string,
  input: UpdateTrainInput,
  now: Date = new Date(),
): Promise<AdminTrainDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const trainId = parseObjectId(trainIdRaw, "trainId");
  const cols = getCollections(db);

  const updated = await cols.trains.findOneAndUpdate(
    { _id: trainId },
    {
      $set: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.runningDays !== undefined
          ? { runningDays: [...new Set(input.runningDays)].sort((a, b) => a - b) }
          : {}),
        ...(input.departureTimeHHMM !== undefined
          ? { departureTimeHHMM: input.departureTimeHHMM }
          : {}),
        ...(input.ratePerKm !== undefined ? { ratePerKm: input.ratePerKm } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw new AppError(404, "NOT_FOUND", "Train not found.");
  }

  await recordAuditLog(db, {
    actorId,
    actorRole: "ADMIN",
    action: "TRAIN_UPDATED",
    resourceType: "TRAIN",
    resourceId: trainId.toHexString(),
    metadata: { ...input, trainNumber: updated.trainNumber },
    createdAt: now,
  });

  return formatTrainDto(updated);
}

export async function listAdminTrips(
  db: Db,
  filters: { journeyDate?: string; status?: "SCHEDULED" | "CANCELLED"; limit: number },
): Promise<AdminTripSummaryDto[]> {
  const cols = getCollections(db);
  const query: Record<string, unknown> = {};
  if (filters.journeyDate) query.journeyDate = filters.journeyDate;
  if (filters.status) query.status = filters.status;

  const docs = await cols.trips
    .find(query)
    .sort({ journeyDate: 1, departureAt: 1 })
    .limit(filters.limit)
    .toArray();

  return docs.map(formatTripSummaryDto);
}

export async function getAdminTripSeatDetails(
  db: Db,
  tripIdRaw: string,
  now: Date = new Date(),
): Promise<AdminTripDetailDto> {
  const tripId = parseObjectId(tripIdRaw, "tripId");
  const cols = getCollections(db);
  const trip = await cols.trips.findOne({ _id: tripId });
  if (!trip) {
    throw new AppError(404, "NOT_FOUND", "Trip not found.");
  }

  return {
    ...formatTripSummaryDto(trip),
    seats: trip.seats.map((seat) => ({
      seatId: seat.seatId,
      coachCode: seat.coachCode,
      seatClass: seat.seatClass,
      row: seat.row,
      col: seat.col,
      isWindow: seat.isWindow,
      blocked: seat.blocked,
      hasBookedReservation: seat.reservations.some((r) => r.status === "BOOKED"),
      hasActiveLock: seat.reservations.some(
        (r) => r.status === "LOCKED" && isReservationActive(r, now),
      ),
    })),
  };
}

function enumerateYmdRange(startYmd: string, endYmd: string): string[] {
  const startMs = Date.parse(`${startYmd}T00:00:00Z`);
  const endMs = Date.parse(`${endYmd}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs > endMs) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "startDate must be on or before endDate.",
    );
  }
  const dayCount = Math.floor((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
  if (dayCount > 31) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Cannot generate more than 31 days in a single batch.",
    );
  }
  const dates: string[] = [];
  for (let i = 0; i < dayCount; i += 1) {
    dates.push(new Date(startMs + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  }
  return dates;
}

export async function generateAdminTrips(
  db: Db,
  actorIdRaw: string,
  input: GenerateTripsInput,
  now: Date = new Date(),
): Promise<GenerateTripsResultDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const cols = getCollections(db);
  const dates = enumerateYmdRange(input.startDate, input.endDate);

  const trainFilter: Record<string, unknown> = { active: true };
  if (input.trainIds && input.trainIds.length > 0) {
    const objectIds: ObjectId[] = input.trainIds.map((id) => parseObjectId(id, "trainId"));
    trainFilter._id = { $in: objectIds };
  }

  const trains = await cols.trains.find(trainFilter).toArray();
  const createdTripIds: string[] = [];
  let skippedCount = 0;

  for (const journeyDate of dates) {
    // Day of week in Asia/Dhaka matches UTC weekday for noon +06:00
    const weekday = new Date(`${journeyDate}T12:00:00+06:00`).getUTCDay();

    for (const train of trains) {
      if (!train._id || !train.runningDays.includes(weekday)) continue;

      const result = await cols.trips.updateOne(
        { trainId: train._id, journeyDate },
        {
          $setOnInsert: {
            trainId: train._id,
            trainNumber: train.trainNumber,
            trainName: train.name,
            journeyDate,
            departureAt: buildTripDepartureDate(journeyDate, train.departureTimeHHMM),
            status: "SCHEDULED",
            stops: train.stops,
            ratePerKm: train.ratePerKm,
            seats: buildTripSeats(train.coaches),
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      if (result.upsertedId) {
        createdTripIds.push(result.upsertedId.toHexString());
      } else {
        skippedCount += 1;
      }
    }
  }

  await recordAuditLog(db, {
    actorId,
    actorRole: "ADMIN",
    action: "TRIPS_GENERATED",
    resourceType: "TRIP",
    resourceId: `${input.startDate}..${input.endDate}`,
    metadata: {
      startDate: input.startDate,
      endDate: input.endDate,
      createdCount: createdTripIds.length,
      skippedCount,
    },
    createdAt: now,
  });

  return {
    startDate: input.startDate,
    endDate: input.endDate,
    createdCount: createdTripIds.length,
    skippedCount,
    createdTripIds,
  };
}
