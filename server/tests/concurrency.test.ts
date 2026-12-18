import express from "express";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { createRateLimiter } from "../src/middlewares/rateLimit.js";
import { checkoutBooking } from "../src/services/bookingService.js";
import { createSeatHold } from "../src/services/holdService.js";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  TripDoc,
} from "../src/types/db.js";
import { generateCoachSeats, segmentsOverlap } from "../src/utils/segments.js";

function createRaceDb() {
  const now = new Date();
  const tripId = new ObjectId();
  const trip: TripDoc = {
    _id: tripId,
    trainId: new ObjectId(),
    trainNumber: "701",
    trainName: "Suborno Express",
    journeyDate: "2026-12-28",
    departureAt: new Date(now.getTime() + 48 * 60 * 60_000),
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
        arrivalOffsetMin: 90,
        departureOffsetMin: 95,
        distanceKm: 110,
      },
      {
        stopIndex: 2,
        stationId: new ObjectId(),
        stationCode: "CML",
        stationName: "Cumilla",
        arrivalOffsetMin: 170,
        departureOffsetMin: 175,
        distanceKm: 190,
      },
      {
        stopIndex: 3,
        stationId: new ObjectId(),
        stationCode: "CGP",
        stationName: "Chattogram",
        arrivalOffsetMin: 300,
        departureOffsetMin: 300,
        distanceKm: 320,
      },
    ],
    ratePerKm: { AC_BERTH: 4.2, AC_CHAIR: 2.5, FIRST_CHAIR: 1.9, SHOVAN_CHAIR: 1.25 },
    seats: generateCoachSeats("KHA", 2, 4).map((s) => ({
      ...s,
      coachCode: "KHA",
      seatClass: "AC_CHAIR" as const,
      blocked: false,
      reservations: [],
    })),
    createdAt: now,
    updatedAt: now,
  };

  const seatHolds: SeatHoldDoc[] = [];
  const bookings: BookingDoc[] = [];
  const payments: PaymentDoc[] = [];
  const auditLogs: AuditLogDoc[] = [];
  let inFlightCheckoutLock = false;

  const db = {
    collection(name: string) {
      if (name === "users" || name === "stations" || name === "trains") return {};
      if (name === "trips") {
        return {
          async findOne(filter: { _id?: ObjectId; status?: string }) {
            if (filter._id && !trip._id?.equals(filter._id)) return null;
            if (filter.status && trip.status !== filter.status) return null;
            return trip;
          },
          async updateOne(
            _filter: { _id: ObjectId },
            update: {
              $set?: Record<string, unknown>;
              $pull?: Record<string, Record<string, unknown>>;
            },
            options?: { arrayFilters?: Array<Record<string, unknown>> },
          ) {
            const $set = update.$set;
            if ($set && typeof $set["seats.$[seat].reservations.$[res].status"] === "string") {
              const seatFilter = options?.arrayFilters?.[0]?.["seat.seatId"] as
                | { $in?: string[] }
                | undefined;
              const holdId = options?.arrayFilters?.[1]?.["res.holdId"] as string | undefined;
              const targets = new Set(seatFilter?.$in ?? []);
              for (const seat of trip.seats) {
                if (!targets.has(seat.seatId)) continue;
                for (const r of seat.reservations) {
                  if (holdId && r.holdId === holdId) {
                    r.status = "BOOKED";
                    r.bookingId = $set["seats.$[seat].reservations.$[res].bookingId"] as ObjectId;
                    delete r.holdId;
                    delete r.expiresAt;
                  }
                }
              }
            }
            return { modifiedCount: 1 };
          },
          async findOneAndUpdate(
            filter: { _id: ObjectId; status: string },
            update: { $push?: Record<string, unknown> },
            options?: { arrayFilters?: Array<Record<string, unknown>> },
          ) {
            if (!trip._id?.equals(filter._id) || trip.status !== filter.status) return null;
            const seatFilter = options?.arrayFilters?.[0]?.["targetSeat.seatId"] as
              | { $in?: string[] }
              | undefined;
            const targetSeatIds = seatFilter?.$in ?? [];
            const pushRes = update.$push?.["seats.$[targetSeat].reservations"] as
              | { fromStopIndex: number; toStopIndex: number }
              | undefined;
            if (!pushRes) return null;

            for (const seatId of targetSeatIds) {
              const seat = trip.seats.find((s) => s.seatId === seatId);
              if (!seat || seat.blocked) return null;
              const conflict = seat.reservations.some((r) => {
                const active =
                  r.status === "BOOKED" ||
                  (r.expiresAt && r.expiresAt.getTime() > Date.now());
                return (
                  active &&
                  segmentsOverlap(
                    r.fromStopIndex,
                    r.toStopIndex,
                    pushRes.fromStopIndex,
                    pushRes.toStopIndex,
                  )
                );
              });
              if (conflict) return null;
            }

            for (const seatId of targetSeatIds) {
              const seat = trip.seats.find((s) => s.seatId === seatId);
              if (seat) {
                seat.reservations.push(pushRes as TripDoc["seats"][number]["reservations"][number]);
              }
            }
            return trip;
          },
        };
      }
      if (name === "seat_holds") {
        return {
          async findOne(filter: { holdId?: string; userId?: ObjectId }) {
            return (
              seatHolds.find((h) => {
                if (filter.holdId && h.holdId !== filter.holdId) return false;
                if (filter.userId && !h.userId.equals(filter.userId)) return false;
                return true;
              }) ?? null
            );
          },
          async insertOne(doc: SeatHoldDoc) {
            if (seatHolds.some((h) => h.userId.equals(doc.userId))) {
              const err = new Error("Active hold exists") as Error & { code: number };
              err.code = 11000;
              throw err;
            }
            const _id = new ObjectId();
            seatHolds.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async deleteOne(filter: { holdId?: string }) {
            const idx = seatHolds.findIndex((h) => h.holdId === filter.holdId);
            if (idx === -1) return { deletedCount: 0 };
            seatHolds.splice(idx, 1);
            return { deletedCount: 1 };
          },
          async deleteMany() {
            return { deletedCount: 0 };
          },
        };
      }
      if (name === "bookings") {
        return {
          async findOne(filter: { _id?: ObjectId }) {
            return bookings.find((b) => filter._id && b._id?.equals(filter._id)) ?? null;
          },
          async insertOne(doc: BookingDoc) {
            const _id = doc._id ?? new ObjectId();
            bookings.push({ ...doc, _id });
            return { insertedId: _id };
          },
        };
      }
      if (name === "payments") {
        return {
          async findOne(filter: { idempotencyKey?: string }) {
            if (inFlightCheckoutLock) {
              await new Promise((r) => setTimeout(r, 10));
            }
            return (
              payments.find(
                (p) => !filter.idempotencyKey || p.idempotencyKey === filter.idempotencyKey,
              ) ?? null
            );
          },
          async insertOne(doc: PaymentDoc) {
            inFlightCheckoutLock = true;
            try {
              if (payments.some((p) => p.idempotencyKey === doc.idempotencyKey)) {
                const err = new Error("Duplicate idempotencyKey") as Error & { code: number };
                err.code = 11000;
                throw err;
              }
              const _id = doc._id ?? new ObjectId();
              payments.push({ ...doc, _id });
              return { insertedId: _id };
            } finally {
              inFlightCheckoutLock = false;
            }
          },
        };
      }
      if (name === "audit_logs") {
        return {
          async insertOne(doc: AuditLogDoc) {
            auditLogs.push({ ...doc, _id: new ObjectId() });
            return { insertedId: new ObjectId() };
          },
        };
      }
      throw new Error(`Unexpected collection ${name}`);
    },
  };

  return { db: db as unknown as Db, tripId, seatHolds, bookings, payments, auditLogs };
}

describe("TSK-0701: Concurrency Races, Idempotent Replay & Rate Limit Hardening", () => {
  it("grants only 1 winner across 5 simultaneous overlapping holds while allowing disjoint multi-stop legs concurrently", async () => {
    const race = createRaceDb();
    const tripId = race.tripId.toHexString();
    const contenders = Array.from({ length: 5 }, () => new ObjectId().toHexString());

    const results = await Promise.allSettled(
      contenders.map((userId) =>
        createSeatHold(race.db, userId, {
          tripId,
          fromStopIndex: 0,
          toStopIndex: 2,
          seatIds: ["KHA-01"],
        }),
      ),
    );

    const winners = results.filter((r) => r.status === "fulfilled");
    const losers = results.filter((r) => r.status === "rejected");
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(4);
    expect(race.seatHolds).toHaveLength(1);

    // Three different users hold KHA-02 simultaneously across non-overlapping legs [0,1), [1,2), [2,3)
    const disjointResults = await Promise.all([
      createSeatHold(race.db, new ObjectId().toHexString(), {
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-02"],
      }),
      createSeatHold(race.db, new ObjectId().toHexString(), {
        tripId,
        fromStopIndex: 1,
        toStopIndex: 2,
        seatIds: ["KHA-02"],
      }),
      createSeatHold(race.db, new ObjectId().toHexString(), {
        tripId,
        fromStopIndex: 2,
        toStopIndex: 3,
        seatIds: ["KHA-02"],
      }),
    ]);

    expect(disjointResults).toHaveLength(3);
  });

  it("prevents duplicate bookings on sequential idempotent checkout replays and enforces rate limiting", async () => {
    const race = createRaceDb();
    const userId = new ObjectId().toHexString();
    const hold = await createSeatHold(race.db, userId, {
      tripId: race.tripId.toHexString(),
      fromStopIndex: 0,
      toStopIndex: 3,
      seatIds: ["KHA-03"],
    });

    const payload = {
      holdId: hold.holdId,
      idempotencyKey: "concurrency-idem-key-1",
      simulatedOutcome: "SUCCESS" as const,
      methodHint: "BKASH" as const,
      passengers: [
        {
          seatId: "KHA-03",
          name: "Farhan Ahmed",
          age: 31,
          gender: "MALE" as const,
          phone: "+8801711223344",
          email: "farhan@example.com",
        },
      ],
    };

    const first = await checkoutBooking(race.db, userId, payload);
    const replay = await checkoutBooking(race.db, userId, payload);
    expect(replay.booking.pnr).toBe(first.booking.pnr);
    expect(replay.payment.providerTxnId).toBe(first.payment.providerTxnId);
    expect(race.bookings).toHaveLength(1);
    expect(race.payments).toHaveLength(1);

    // Rate-limit middleware returns 429 RATE_LIMIT_EXCEEDED beyond limit
    const app = express();
    app.use(
      "/guarded",
      createRateLimiter({ windowMs: 60_000, maxRequests: 3, keyPrefix: "t701", skipInTest: false }),
      (_req, res) => res.json({ ok: true }),
    );
    app.use(errorHandler);

    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).get("/guarded")).status).toBe(200);
    }
    const limited = await request(app).get("/guarded");
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });
});
