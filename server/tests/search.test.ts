import { type Db, ObjectId } from "mongodb";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  assertJourneyDateWithinHorizon,
  searchScheduledTrips,
} from "../src/services/searchService.js";
import { ensureUpcomingTripsForHorizon } from "../src/services/tripHorizonService.js";
import type { StationDoc, TrainDoc, TripDoc } from "../src/types/db.js";
import { getDhakaDateParts } from "../src/utils/segments.js";

function createFakeSearchDb(stations: StationDoc[], trips: TripDoc[]): Db {
  const stationCollection = {
    find(filter: { active?: boolean } = {}) {
      const filtered = stations.filter((s) =>
        filter.active !== undefined ? s.active === filter.active : true
      );
      return {
        sort(sortSpec: { name?: 1 | -1 }) {
          const dir = sortSpec.name ?? 1;
          const sorted = [...filtered].sort(
            (a, b) => a.name.localeCompare(b.name) * dir
          );
          return {
            async toArray() {
              return sorted;
            },
          };
        },
      };
    },
  };

  const tripCollection = {
    find(filter: {
      journeyDate?: string;
      status?: string;
      "stops.stationCode"?: { $all?: string[] };
    }) {
      const requiredStops = filter["stops.stationCode"]?.$all ?? [];
      const filtered = trips.filter((trip) => {
        if (filter.journeyDate && trip.journeyDate !== filter.journeyDate) {
          return false;
        }
        if (filter.status && trip.status !== filter.status) {
          return false;
        }
        if (requiredStops.length > 0) {
          const codes = new Set(trip.stops.map((s) => s.stationCode));
          for (const reqCode of requiredStops) {
            if (!codes.has(reqCode)) return false;
          }
        }
        return true;
      });
      return {
        async toArray() {
          return filtered;
        },
      };
    },
    async findOne(filter: { _id?: ObjectId }) {
      if (filter._id) {
        return trips.find((t) => t._id?.equals(filter._id!)) ?? null;
      }
      return trips[0] ?? null;
    },
  };

  return {
    collection(name: string) {
      if (name === "stations") return stationCollection;
      if (name === "trips") return tripCollection;
      return {};
    },
  } as unknown as Db;
}

function buildSampleStations(): StationDoc[] {
  const now = new Date("2026-12-06T00:00:00Z");
  return [
    {
      _id: new ObjectId(),
      code: "CGP",
      name: "Chattogram",
      city: "Chattogram",
      division: "Chattogram",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: new ObjectId(),
      code: "DAC",
      name: "Dhaka Kamalapur",
      city: "Dhaka",
      division: "Dhaka",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: new ObjectId(),
      code: "BB",
      name: "Brahmanbaria",
      city: "Brahmanbaria",
      division: "Chattogram",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: new ObjectId(),
      code: "OLD",
      name: "Archived Junction",
      city: "Gazipur",
      division: "Dhaka",
      active: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function buildSampleTrip(journeyDate: string, departureAt: Date): TripDoc {
  const now = new Date();
  const userA = new ObjectId();
  const userB = new ObjectId();
  return {
    _id: new ObjectId(),
    trainId: new ObjectId(),
    trainNumber: "701",
    trainName: "Suborno Express",
    journeyDate,
    departureAt,
    status: "SCHEDULED",
    stops: [
      {
        stopIndex: 0,
        stationId: new ObjectId(),
        stationCode: "DAC",
        stationName: "Dhaka Kamalapur",
        arrivalOffsetMin: 0,
        departureOffsetMin: 0,
        distanceKm: 0,
      },
      {
        stopIndex: 1,
        stationId: new ObjectId(),
        stationCode: "BB",
        stationName: "Brahmanbaria",
        arrivalOffsetMin: 110,
        departureOffsetMin: 115,
        distanceKm: 108,
      },
      {
        stopIndex: 2,
        stationId: new ObjectId(),
        stationCode: "CGP",
        stationName: "Chattogram",
        arrivalOffsetMin: 315,
        departureOffsetMin: 315,
        distanceKm: 320,
      },
    ],
    ratePerKm: {
      AC_BERTH: 4.2,
      AC_CHAIR: 2.6,
      FIRST_CHAIR: 1.9,
      SHOVAN_CHAIR: 1.25,
    },
    seats: [
      {
        seatId: "KHA-01",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 0,
        isWindow: true,
        blocked: false,
        reservations: [
          {
            fromStopIndex: 0,
            toStopIndex: 1,
            status: "BOOKED",
            userId: userA,
            bookingId: new ObjectId(),
          },
        ],
      },
      {
        seatId: "KHA-02",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 1,
        isWindow: false,
        blocked: false,
        reservations: [
          {
            fromStopIndex: 1,
            toStopIndex: 2,
            status: "LOCKED",
            userId: userB,
            holdId: "hold-active",
            expiresAt: new Date(now.getTime() + 5 * 60_000),
          },
        ],
      },
      {
        seatId: "KHA-03",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 2,
        isWindow: false,
        blocked: false,
        reservations: [
          {
            fromStopIndex: 0,
            toStopIndex: 2,
            status: "LOCKED",
            userId: userB,
            holdId: "hold-expired",
            expiresAt: new Date(now.getTime() - 60_000),
          },
        ],
      },
      {
        seatId: "KHA-04",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 3,
        isWindow: true,
        blocked: true,
        reservations: [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

describe("TSK-0301: Stations & Multi-Stop Search API", () => {
  it("lists only active stations sorted alphabetically", async () => {
    const db = createFakeSearchDb(buildSampleStations(), []);
    const app = createApp({ db });

    const res = await request(app).get("/api/stations");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.stations.map((s: { code: string }) => s.code)).toEqual([
      "BB",
      "CGP",
      "DAC",
    ]);
  });

  it("validates query params (from !== to, date format, calendar date, and 10-day horizon)", async () => {
    const db = createFakeSearchDb(buildSampleStations(), []);
    const app = createApp({ db });

    const sameStation = await request(app).get(
      "/api/trains/search?from=DAC&to=DAC&date=2026-12-08"
    );
    expect(sameStation.status).toBe(400);
    expect(sameStation.body.error.code).toBe("VALIDATION_ERROR");

    const badDate = await request(app).get(
      "/api/trains/search?from=DAC&to=CGP&date=2026-02-30"
    );
    expect(badDate.status).toBe(400);
    expect(badDate.body.error.code).toBe("VALIDATION_ERROR");

    const { journeyDate: todayDhaka } = getDhakaDateParts();
    const pastDateRes = await request(app).get(
      "/api/trains/search?from=DAC&to=CGP&date=2020-01-01"
    );
    expect(pastDateRes.status).toBe(400);

    expect(() =>
      assertJourneyDateWithinHorizon(todayDhaka, new Date())
    ).not.toThrow();

    const farFutureRes = await request(app).get(
      "/api/trains/search?from=DAC&to=CGP&date=2099-01-01"
    );
    expect(farFutureRes.status).toBe(400);
  });

  it("computes multi-stop segment fares, stop order, and live availability across sub-legs", async () => {
    const futureTripDate = getDhakaDateParts(
      new Date(Date.now() + 2 * 24 * 60 * 60_000)
    ).journeyDate;
    const departureAt = new Date(`${futureTripDate}T07:00:00+06:00`);
    const scheduledTrip = buildSampleTrip(futureTripDate, departureAt);
    const cancelledTrip: TripDoc = {
      ...buildSampleTrip(futureTripDate, departureAt),
      _id: new ObjectId(),
      trainNumber: "703",
      status: "CANCELLED",
    };

    const db = createFakeSearchDb(buildSampleStations(), [
      scheduledTrip,
      cancelledTrip,
    ]);
    const app = createApp({ db });

    // 1. Intermediate leg DAC -> BB (stop 0 -> 1, 108 km):
    // KHA-01 BOOKED on [0,1), KHA-02 LOCKED on [1,2) (no overlap!), KHA-03 expired LOCKED -> AVAILABLE, KHA-04 BLOCKED
    // => 2 available AC_CHAIR seats
    const leg1Res = await request(app).get(
      `/api/trains/search?from=dac&to=bb&date=${futureTripDate}`
    );
    expect(leg1Res.status).toBe(200);
    expect(leg1Res.body.data.trips).toHaveLength(1);
    const leg1 = leg1Res.body.data.trips[0];
    expect(leg1.fromStopIndex).toBe(0);
    expect(leg1.toStopIndex).toBe(1);
    expect(leg1.distanceKm).toBe(108);
    expect(leg1.durationMinutes).toBe(110);
    expect(leg1.bookable).toBe(true);
    expect(leg1.stops).toHaveLength(3);
    expect(leg1.classes[0]).toEqual({
      seatClass: "AC_CHAIR",
      fareBDT: 280,
      availableSeats: 2,
    });

    // 2. Intermediate leg BB -> CGP (stop 1 -> 2, 212 km):
    // KHA-01 BOOKED on [0,1) (reusable!), KHA-02 active LOCKED on [1,2), KHA-03 expired -> AVAILABLE, KHA-04 BLOCKED
    // => 2 available AC_CHAIR seats
    const leg2Res = await request(app).get(
      `/api/trains/search?from=BB&to=CGP&date=${futureTripDate}&seatClass=AC_CHAIR`
    );
    expect(leg2Res.status).toBe(200);
    expect(leg2Res.body.data.trips).toHaveLength(1);
    const leg2 = leg2Res.body.data.trips[0];
    expect(leg2.fromStopIndex).toBe(1);
    expect(leg2.toStopIndex).toBe(2);
    expect(leg2.distanceKm).toBe(212);
    expect(leg2.durationMinutes).toBe(200);
    expect(leg2.classes[0]).toEqual({
      seatClass: "AC_CHAIR",
      fareBDT: 550,
      availableSeats: 2,
    });

    // 3. Full leg DAC -> CGP (stop 0 -> 2): both KHA-01 and KHA-02 overlap => only KHA-03 AVAILABLE
    const fullRes = await request(app).get(
      `/api/trains/search?from=DAC&to=CGP&date=${futureTripDate}`
    );
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.data.trips[0].classes[0].availableSeats).toBe(1);

    // 4. Reverse direction CGP -> DAC returns empty
    const reverseRes = await request(app).get(
      `/api/trains/search?from=CGP&to=DAC&date=${futureTripDate}`
    );
    expect(reverseRes.status).toBe(200);
    expect(reverseRes.body.data.trips).toHaveLength(0);
  });

  it("enforces the 30-minute boarding stop cutoff in Asia/Dhaka", async () => {
    const fixedNow = new Date("2026-12-06T06:40:00+06:00");
    const todayDhaka = getDhakaDateParts(fixedNow).journeyDate;

    // Trip A origin departs 07:00+06:00 (20m from fixedNow -> DAC boarding bookable: false; BB boarding at 08:55 -> bookable: true)
    const tripTwentyMin = buildSampleTrip(
      todayDhaka,
      new Date("2026-12-06T07:00:00+06:00")
    );
    // Trip B origin departs 06:00+06:00 (already departed DAC, 40m ago)
    const tripDeparted = {
      ...buildSampleTrip(todayDhaka, new Date("2026-12-06T06:00:00+06:00")),
      _id: new ObjectId(),
      trainNumber: "705",
    };

    const db = createFakeSearchDb(buildSampleStations(), [
      tripTwentyMin,
      tripDeparted,
    ]);

    const dacTrips = await searchScheduledTrips(
      db,
      { from: "DAC", to: "CGP", date: todayDhaka },
      fixedNow
    );
    expect(dacTrips).toHaveLength(1);
    expect(dacTrips[0]!.trainNumber).toBe("701");
    expect(dacTrips[0]!.bookable).toBe(false);

    const bbTrips = await searchScheduledTrips(
      db,
      { from: "BB", to: "CGP", date: todayDhaka },
      fixedNow
    );
    expect(bbTrips).toHaveLength(2);
    expect(bbTrips.every((t) => t.bookable)).toBe(true);
  });

  it("returns coach seat geometry and segment availability via GET /api/trips/:tripId/seats", async () => {
    const futureTripDate = getDhakaDateParts(
      new Date(Date.now() + 2 * 24 * 60 * 60_000)
    ).journeyDate;
    const departureAt = new Date(`${futureTripDate}T07:00:00+06:00`);
    const trip = buildSampleTrip(futureTripDate, departureAt);
    const db = createFakeSearchDb(buildSampleStations(), [trip]);
    const app = createApp({ db });
    const tripId = trip._id!.toHexString();

    // Invalid tripId format -> 400
    const badIdRes = await request(app).get(
      "/api/trips/not-an-object-id/seats?fromStop=0&toStop=1"
    );
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe("VALIDATION_ERROR");

    // Unknown trip -> 404
    const missingTripRes = await request(app).get(
      `/api/trips/${new ObjectId().toHexString()}/seats?fromStop=0&toStop=1`
    );
    expect(missingTripRes.status).toBe(404);
    expect(missingTripRes.body.error.code).toBe("NOT_FOUND");

    // Invalid stop range (fromStop >= toStop or out of bounds) -> 400
    const badRangeRes = await request(app).get(
      `/api/trips/${tripId}/seats?fromStop=2&toStop=1`
    );
    expect(badRangeRes.status).toBe(400);

    const outOfRangeRes = await request(app).get(
      `/api/trips/${tripId}/seats?fromStop=0&toStop=9`
    );
    expect(outOfRangeRes.status).toBe(400);

    // Segment [0, 1) (DAC -> BB): KHA-01 BOOKED, KHA-02 AVAILABLE (locked on [1,2)), KHA-03 AVAILABLE (expired), KHA-04 BLOCKED
    const leg1Res = await request(app).get(
      `/api/trips/${tripId}/seats?fromStop=0&toStop=1`
    );
    expect(leg1Res.status).toBe(200);
    expect(leg1Res.body.success).toBe(true);
    expect(leg1Res.body.data.trip.fromStationCode).toBe("DAC");
    expect(leg1Res.body.data.trip.toStationCode).toBe("BB");
    expect(leg1Res.body.data.coaches).toHaveLength(1);
    const coachLeg1 = leg1Res.body.data.coaches[0];
    expect(coachLeg1.coachCode).toBe("KHA");
    expect(coachLeg1.fareBDT).toBe(280);
    expect(coachLeg1.availableSeats).toBe(2);
    expect(coachLeg1.seats.map((s: { status: string }) => s.status)).toEqual([
      "BOOKED",
      "AVAILABLE",
      "AVAILABLE",
      "BLOCKED",
    ]);

    // Segment [1, 2) (BB -> CGP): KHA-01 AVAILABLE (booked only [0,1)), KHA-02 LOCKED, KHA-03 AVAILABLE, KHA-04 BLOCKED
    const leg2Res = await request(app).get(
      `/api/trips/${tripId}/seats?fromStop=1&toStop=2`
    );
    expect(leg2Res.status).toBe(200);
    const coachLeg2 = leg2Res.body.data.coaches[0];
    expect(coachLeg2.fareBDT).toBe(550);
    expect(coachLeg2.availableSeats).toBe(2);
    expect(coachLeg2.seats.map((s: { status: string }) => s.status)).toEqual([
      "AVAILABLE",
      "LOCKED",
      "AVAILABLE",
      "BLOCKED",
    ]);
  });

  it("ensures upcoming trips exist across the full 10-day search horizon idempotently", async () => {
    const fixedNow = new Date("2026-12-14T09:00:00+06:00");
    const sampleTrain: TrainDoc = {
      _id: new ObjectId(),
      trainNumber: "701",
      name: "Suborno Express",
      runningDays: [0, 1, 2, 3, 4, 5, 6],
      departureTimeHHMM: "07:00",
      stops: buildSampleTrip("2026-12-14", fixedNow).stops,
      coaches: [],
      ratePerKm: {
        AC_BERTH: 4.2,
        AC_CHAIR: 2.6,
        FIRST_CHAIR: 1.9,
        SHOVAN_CHAIR: 1.25,
      },
      active: true,
      createdAt: fixedNow,
      updatedAt: fixedNow,
    };

    const storedTrips: TripDoc[] = [];
    const horizonDb = {
      collection(name: string) {
        if (name === "trains") {
          return {
            find() {
              return {
                async toArray() {
                  return [sampleTrain];
                },
              };
            },
          };
        }
        if (name === "trips") {
          return {
            async updateOne(
              filter: { trainId: ObjectId; journeyDate: string },
              update: { $setOnInsert: TripDoc }
            ) {
              const exists = storedTrips.some(
                (t) =>
                  t.trainId.equals(filter.trainId) &&
                  t.journeyDate === filter.journeyDate
              );
              if (exists) {
                return { upsertedCount: 0 };
              }
              storedTrips.push({
                _id: new ObjectId(),
                ...update.$setOnInsert,
              });
              return { upsertedCount: 1 };
            },
          };
        }
        return {};
      },
    } as unknown as Db;

    const created = await ensureUpcomingTripsForHorizon(horizonDb, 10, fixedNow);
    expect(created).toBe(11);
    expect(storedTrips[0]?.journeyDate).toBe("2026-12-14");
    expect(storedTrips[10]?.journeyDate).toBe("2026-12-24");

    const secondRun = await ensureUpcomingTripsForHorizon(horizonDb, 10, fixedNow);
    expect(secondRun).toBe(0);
    expect(storedTrips).toHaveLength(11);
  });
});
