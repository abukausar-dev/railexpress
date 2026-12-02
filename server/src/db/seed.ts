import "dotenv/config";
import type { ObjectId } from "mongodb";
import type { SeatClass } from "../types/api.js";
import type { TrainCoachTemplate, TrainStop, TripSeat } from "../types/db.js";
import { hashPassword } from "../utils/password.js";
import { generateCoachSeats } from "../utils/segments.js";
import { getCollections } from "./collections.js";
import { closeDatabase, connectDatabase } from "./mongo.js";

interface SeedStation {
  code: string;
  name: string;
  city: string;
  division: string;
}

const STATIONS: SeedStation[] = [
  { code: "DAC", name: "Dhaka Kamalapur", city: "Dhaka", division: "Dhaka" },
  { code: "BB", name: "Brahmanbaria", city: "Brahmanbaria", division: "Chattogram" },
  { code: "CML", name: "Cumilla", city: "Cumilla", division: "Chattogram" },
  { code: "CGP", name: "Chattogram", city: "Chattogram", division: "Chattogram" },
  { code: "CXB", name: "Cox's Bazar Iconic", city: "Cox's Bazar", division: "Chattogram" },
  { code: "SYL", name: "Sylhet", city: "Sylhet", division: "Sylhet" },
  { code: "RAJ", name: "Rajshahi", city: "Rajshahi", division: "Rajshahi" },
  { code: "KHL", name: "Khulna", city: "Khulna", division: "Khulna" },
];

const DEFAULT_COACHES: TrainCoachTemplate[] = [
  {
    coachCode: "KA",
    seatClass: "AC_BERTH",
    rows: 6,
    cols: 4,
    seats: generateCoachSeats("KA", 6, 4),
  },
  {
    coachCode: "KHA",
    seatClass: "AC_CHAIR",
    rows: 10,
    cols: 4,
    seats: generateCoachSeats("KHA", 10, 4),
  },
  {
    coachCode: "GA",
    seatClass: "FIRST_CHAIR",
    rows: 10,
    cols: 4,
    seats: generateCoachSeats("GA", 10, 4),
  },
  {
    coachCode: "GHA",
    seatClass: "SHOVAN_CHAIR",
    rows: 12,
    cols: 4,
    seats: generateCoachSeats("GHA", 12, 4),
  },
];

const DEFAULT_RATES: Record<SeatClass, number> = {
  AC_BERTH: 4.2,
  AC_CHAIR: 2.6,
  FIRST_CHAIR: 1.9,
  SHOVAN_CHAIR: 1.25,
};

interface SeedTrainStopInput {
  code: string;
  arrivalOffsetMin: number;
  departureOffsetMin: number;
  distanceKm: number;
}

interface SeedTrainInput {
  trainNumber: string;
  name: string;
  runningDays: number[];
  departureTimeHHMM: string;
  stops: SeedTrainStopInput[];
}

const TRAINS: SeedTrainInput[] = [
  {
    trainNumber: "701",
    name: "Suborno Express",
    runningDays: [0, 1, 2, 3, 4, 5, 6],
    departureTimeHHMM: "07:00",
    stops: [
      { code: "DAC", arrivalOffsetMin: 0, departureOffsetMin: 0, distanceKm: 0 },
      { code: "BB", arrivalOffsetMin: 110, departureOffsetMin: 115, distanceKm: 108 },
      { code: "CML", arrivalOffsetMin: 175, departureOffsetMin: 180, distanceKm: 168 },
      { code: "CGP", arrivalOffsetMin: 315, departureOffsetMin: 315, distanceKm: 320 },
    ],
  },
  {
    trainNumber: "814",
    name: "Cox's Bazar Express",
    runningDays: [0, 1, 2, 3, 4, 5, 6],
    departureTimeHHMM: "22:30",
    stops: [
      { code: "DAC", arrivalOffsetMin: 0, departureOffsetMin: 0, distanceKm: 0 },
      { code: "CGP", arrivalOffsetMin: 345, departureOffsetMin: 365, distanceKm: 320 },
      { code: "CXB", arrivalOffsetMin: 520, departureOffsetMin: 520, distanceKm: 472 },
    ],
  },
  {
    trainNumber: "709",
    name: "Parabat Express",
    runningDays: [0, 1, 2, 3, 4, 5, 6],
    departureTimeHHMM: "06:20",
    stops: [
      { code: "DAC", arrivalOffsetMin: 0, departureOffsetMin: 0, distanceKm: 0 },
      { code: "BB", arrivalOffsetMin: 115, departureOffsetMin: 120, distanceKm: 108 },
      { code: "SYL", arrivalOffsetMin: 390, departureOffsetMin: 390, distanceKm: 319 },
    ],
  },
  {
    trainNumber: "753",
    name: "Silk City Express",
    runningDays: [0, 1, 2, 3, 4, 5, 6],
    departureTimeHHMM: "14:30",
    stops: [
      { code: "DAC", arrivalOffsetMin: 0, departureOffsetMin: 0, distanceKm: 0 },
      { code: "RAJ", arrivalOffsetMin: 340, departureOffsetMin: 340, distanceKm: 256 },
    ],
  },
];

function buildTripDepartureDate(journeyDate: string, hhmm: string): Date {
  // Store Bangladesh Standard Time (UTC+06:00) consistently
  return new Date(`${journeyDate}T${hhmm}:00+06:00`);
}

function buildTripSeats(coaches: TrainCoachTemplate[]): TripSeat[] {
  return coaches.flatMap((coach) =>
    coach.seats.map((seat) => ({
      seatId: seat.seatId,
      coachCode: coach.coachCode,
      seatClass: coach.seatClass,
      row: seat.row,
      col: seat.col,
      isWindow: seat.isWindow,
      blocked: false,
      reservations: [],
    }))
  );
}

export async function runSeed(): Promise<void> {
  const db = await connectDatabase();
  const cols = getCollections(db);
  const now = new Date();

  // 1. Upsert Stations
  await cols.stations.bulkWrite(
    STATIONS.map((station) => ({
      updateOne: {
        filter: { code: station.code },
        update: {
          $set: {
            name: station.name,
            city: station.city,
            division: station.division,
            active: true,
            updatedAt: now,
          },
          $setOnInsert: {
            code: station.code,
            createdAt: now,
          },
        },
        upsert: true,
      },
    }))
  );

  const stationDocs = await cols.stations.find({}).toArray();
  const stationByCode = new Map<string, { _id: ObjectId; name: string }>();
  for (const st of stationDocs) {
    if (st._id) {
      stationByCode.set(st.code, { _id: st._id, name: st.name });
    }
  }

  // 2. Upsert Trains
  for (const train of TRAINS) {
    const stops: TrainStop[] = train.stops.map((stop, idx) => {
      const station = stationByCode.get(stop.code);
      if (!station) {
        throw new Error(`Missing seeded station for code: ${stop.code}`);
      }
      return {
        stopIndex: idx,
        stationId: station._id,
        stationCode: stop.code,
        stationName: station.name,
        arrivalOffsetMin: stop.arrivalOffsetMin,
        departureOffsetMin: stop.departureOffsetMin,
        distanceKm: stop.distanceKm,
      };
    });

    await cols.trains.updateOne(
      { trainNumber: train.trainNumber },
      {
        $set: {
          name: train.name,
          runningDays: train.runningDays,
          departureTimeHHMM: train.departureTimeHHMM,
          stops,
          coaches: DEFAULT_COACHES,
          ratePerKm: DEFAULT_RATES,
          active: true,
          updatedAt: now,
        },
        $setOnInsert: {
          trainNumber: train.trainNumber,
          createdAt: now,
        },
      },
      { upsert: true }
    );
  }

  // 3. Upsert Next 7 Days of Trips (preserve existing reservations on re-runs)
  const trainDocs = await cols.trains.find({ active: true }).toArray();
  const baseDate = new Date();
  let tripsSeeded = 0;

  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const d = new Date(baseDate.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const journeyDate = d.toISOString().slice(0, 10);
    const weekday = d.getUTCDay();

    for (const train of trainDocs) {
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
        { upsert: true }
      );
      if (result.upsertedCount > 0) {
        tripsSeeded += 1;
      }
    }
  }

  // 4. Upsert Demo Users (Admin + Passenger)
  const adminPasswordHash = await hashPassword("Admin@12345");
  const passengerPasswordHash = await hashPassword("Passenger@12345");

  await cols.users.updateOne(
    { email: "admin@railexpress.bd" },
    {
      $setOnInsert: {
        name: "RailExpress Admin",
        email: "admin@railexpress.bd",
        phone: "+8801700000001",
        passwordHash: adminPasswordHash,
        emailVerified: true,
        role: "ADMIN",
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  await cols.users.updateOne(
    { email: "passenger@railexpress.bd" },
    {
      $setOnInsert: {
        name: "Demo Passenger",
        email: "passenger@railexpress.bd",
        phone: "+8801700000002",
        passwordHash: passengerPasswordHash,
        emailVerified: true,
        role: "USER",
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  console.log(
    `[RailExpress Seed] Stations=${STATIONS.length}, Trains=${trainDocs.length}, NewTrips=${tripsSeeded}, DemoUsers=2`
  );
}

const isDirectExecution = process.argv[1]?.includes("seed");
if (isDirectExecution) {
  runSeed()
    .then(async () => {
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("[RailExpress Seed] Failed:", err);
      await closeDatabase();
      process.exit(1);
    });
}
