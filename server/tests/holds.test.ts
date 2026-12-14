import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { createSeatHold } from "../src/services/holdService.js";
import type { SeatHoldDoc, SeatSegmentReservation, TripDoc } from "../src/types/db.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";
import { segmentsOverlap } from "../src/utils/segments.js";

function createAtomicFakeBookingDb(initialTrips: TripDoc[]) {
  const trips = initialTrips.map((t) => ({
    ...t,
    seats: t.seats.map((s) => ({ ...s, reservations: [...s.reservations] })),
  }));
  const seatHolds: SeatHoldDoc[] = [];

  const db = {
    collection(name: string) {
      if (name === "trips") {
        return {
          async findOne(filter: { _id?: ObjectId; status?: string }) {
            return (
              trips.find((t) => {
                if (filter._id && !t._id?.equals(filter._id)) return false;
                if (filter.status && t.status !== filter.status) return false;
                return true;
              }) ?? null
            );
          },
          async updateOne(
            filter: { _id?: ObjectId },
            update: {
              $pull?: Record<string, { status?: string; expiresAt?: { $lte: Date }; holdId?: string }>;
              $set?: { updatedAt: Date };
            }
          ) {
            const trip = trips.find((t) => !filter._id || t._id?.equals(filter._id));
            if (!trip) return { modifiedCount: 0 };

            const pullSpec = update.$pull?.["seats.$[].reservations"];
            if (pullSpec) {
              for (const seat of trip.seats) {
                seat.reservations = seat.reservations.filter((r) => {
                  if (pullSpec.holdId && r.holdId === pullSpec.holdId) {
                    return false;
                  }
                  if (
                    pullSpec.status &&
                    pullSpec.expiresAt &&
                    r.status === pullSpec.status &&
                    r.expiresAt &&
                    r.expiresAt.getTime() <= pullSpec.expiresAt.$lte.getTime()
                  ) {
                    return false;
                  }
                  return true;
                });
              }
            }
            if (update.$set?.updatedAt) {
              trip.updatedAt = update.$set.updatedAt;
            }
            return { modifiedCount: 1 };
          },
          async findOneAndUpdate(
            filter: {
              _id: ObjectId;
              status: string;
              seats: {
                $all: Array<{
                  $elemMatch: {
                    seatId: string;
                    blocked: boolean;
                    reservations: {
                      $not: {
                        $elemMatch: {
                          fromStopIndex: { $lt: number };
                          toStopIndex: { $gt: number };
                          $or: Array<
                            | { status: "BOOKED" }
                            | { status: "LOCKED"; expiresAt: { $gt: Date } }
                          >;
                        };
                      };
                    };
                  };
                }>;
              };
            },
            update: {
              $push: { "seats.$[targetSeat].reservations": SeatSegmentReservation };
              $set: { updatedAt: Date };
            },
            options: { arrayFilters: Array<{ "targetSeat.seatId": { $in: string[] } }> }
          ) {
            const trip = trips.find(
              (t) => t._id?.equals(filter._id) && t.status === filter.status
            );
            if (!trip) return null;

            for (const reqSeat of filter.seats.$all) {
              const cond = reqSeat.$elemMatch;
              const seat = trip.seats.find((s) => s.seatId === cond.seatId);
              if (!seat || seat.blocked !== cond.blocked) {
                return null;
              }
              const conflictSpec = cond.reservations.$not.$elemMatch;
              const reqFrom = conflictSpec.toStopIndex.$gt;
              const reqTo = conflictSpec.fromStopIndex.$lt;
              const lockCutoff =
                conflictSpec.$or[1] && "expiresAt" in conflictSpec.$or[1]
                  ? conflictSpec.$or[1].expiresAt.$gt
                  : new Date();

              const hasConflict = seat.reservations.some((r) => {
                if (!segmentsOverlap(r.fromStopIndex, r.toStopIndex, reqFrom, reqTo)) {
                  return false;
                }
                if (r.status === "BOOKED") return true;
                return (
                  r.status === "LOCKED" &&
                  Boolean(r.expiresAt && r.expiresAt.getTime() > lockCutoff.getTime())
                );
              });
              if (hasConflict) {
                return null;
              }
            }

            const targetIds = new Set(options.arrayFilters[0]?.["targetSeat.seatId"].$in ?? []);
            const newRes = update.$push["seats.$[targetSeat].reservations"];
            for (const seat of trip.seats) {
              if (targetIds.has(seat.seatId)) {
                seat.reservations.push(newRes);
              }
            }
            trip.updatedAt = update.$set.updatedAt;
            return trip;
          },
        };
      }

      if (name === "seat_holds") {
        return {
          async findOne(filter: {
            userId?: ObjectId;
            holdId?: string;
            expiresAt?: { $gt: Date };
          }) {
            return (
              seatHolds.find((h) => {
                if (filter.holdId && h.holdId !== filter.holdId) return false;
                if (filter.userId && !h.userId.equals(filter.userId)) return false;
                if (
                  filter.expiresAt &&
                  h.expiresAt.getTime() <= filter.expiresAt.$gt.getTime()
                ) {
                  return false;
                }
                return true;
              }) ?? null
            );
          },
          async insertOne(doc: SeatHoldDoc) {
            const dup = seatHolds.some((h) => h.userId.equals(doc.userId));
            if (dup) {
              throw Object.assign(new Error("E11000 duplicate userId"), {
                code: 11000,
              });
            }
            seatHolds.push(doc);
            return { insertedId: doc._id ?? new ObjectId() };
          },
          async deleteMany(filter: { userId?: ObjectId; expiresAt?: { $lte: Date } }) {
            let deletedCount = 0;
            for (let i = seatHolds.length - 1; i >= 0; i -= 1) {
              const h = seatHolds[i]!;
              if (filter.userId && !h.userId.equals(filter.userId)) continue;
              if (
                filter.expiresAt &&
                h.expiresAt.getTime() > filter.expiresAt.$lte.getTime()
              ) {
                continue;
              }
              seatHolds.splice(i, 1);
              deletedCount += 1;
            }
            return { deletedCount };
          },
          async deleteOne(filter: { holdId: string }) {
            const idx = seatHolds.findIndex((h) => h.holdId === filter.holdId);
            if (idx >= 0) {
              seatHolds.splice(idx, 1);
              return { deletedCount: 1 };
            }
            return { deletedCount: 0 };
          },
        };
      }

      return {};
    },
  } as unknown as Db;

  return { db, trips, seatHolds };
}

function buildHoldTestTrip(departureAt: Date): TripDoc {
  const now = new Date();
  return {
    _id: new ObjectId(),
    trainId: new ObjectId(),
    trainNumber: "701",
    trainName: "Suborno Express",
    journeyDate: "2026-12-20",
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
        seatId: "KA-01",
        coachCode: "KA",
        seatClass: "AC_BERTH",
        row: 0,
        col: 0,
        isWindow: true,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "KHA-01",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 0,
        isWindow: true,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "KHA-02",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 1,
        isWindow: false,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "KHA-03",
        coachCode: "KHA",
        seatClass: "AC_CHAIR",
        row: 0,
        col: 2,
        isWindow: false,
        blocked: true,
        reservations: [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

function extractLastVerifyToken(): string {
  const emails = getSentDevEmails();
  const last = emails.at(-1);
  if (!last) throw new Error("Expected dev verification email");
  const match = last.text.match(/token=([^\s&]+)/);
  if (!match?.[1]) throw new Error("Token not found in email");
  return decodeURIComponent(match[1]);
}

async function createSignedInVerifiedUser(
  app: ReturnType<typeof createApp>,
  memDb: MemoryDB,
  email: string
): Promise<string> {
  const agent = request.agent(app);
  await agent.post("/api/auth/sign-up/email").send({
    name: email.split("@")[0] ?? "User",
    email,
    password: "Password123",
  });
  const token = extractLastVerifyToken();
  await agent.get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
  await agent.post("/api/auth/sign-in/email").send({
    email,
    password: "Password123",
  });
  // Upgrade user.id to valid 24-hex ObjectId in memory DB for ObjectId parity with MongoDB
  const users = memDb.user as Array<{ id: string; email: string }>;
  const sessions = memDb.session as Array<{ userId: string }>;
  const userRow = users.find((u) => u.email === email);
  if (userRow && !ObjectId.isValid(userRow.id)) {
    const oldId = userRow.id;
    const hexId = new ObjectId().toHexString();
    userRow.id = hexId;
    for (const s of sessions) {
      if (s.userId === oldId) s.userId = hexId;
    }
  }
  const tokenRes = await agent.get("/api/auth/token");
  return tokenRes.body.token as string;
}

describe("TSK-0401: Atomic 10-Min Seat Hold Engine (/api/holds)", () => {
  let memDb: MemoryDB;
  let auth: RailExpressAuth;
  let futureDeparture: Date;

  beforeEach(() => {
    clearSentDevEmails();
    memDb = {
      user: [],
      session: [],
      account: [],
      verification: [],
      jwks: [],
    };
    auth = createAuth(memoryAdapter(memDb));
    futureDeparture = new Date(Date.now() + 2 * 24 * 60 * 60_000);
  });

  it("enforces auth, email verification, owner delete, single hold/user, and segment reuse", async () => {
    const trip = buildHoldTestTrip(futureDeparture);
    const { db, seatHolds } = createAtomicFakeBookingDb([trip]);
    const app = createApp({ auth, db });
    const tripId = trip._id!.toHexString();

    // Unauthenticated -> 401
    expect(
      (
        await request(app).post("/api/holds").send({
          tripId,
          fromStopIndex: 0,
          toStopIndex: 1,
          seatIds: ["KHA-01"],
        })
      ).status
    ).toBe(401);

    const jwtA = await createSignedInVerifiedUser(app, memDb, "alice@example.com");
    const jwtB = await createSignedInVerifiedUser(app, memDb, "bob@example.com");

    // Mixed coach classes rejected -> 400
    const mixedRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwtA}`)
      .send({
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KA-01", "KHA-01"],
      });
    expect(mixedRes.status).toBe(400);

    // Blocked seat rejected -> 409
    const blockedRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwtA}`)
      .send({
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-03"],
      });
    expect(blockedRes.status).toBe(409);

    // Alice holds KHA-01 on DAC -> BB ([0, 1)) -> 201
    const holdARes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwtA}`)
      .send({
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-01"],
      });
    expect(holdARes.status).toBe(201);
    const holdAId = holdARes.body.data.hold.holdId as string;
    expect(holdARes.body.data.hold.unitFareBDT).toBe(280);
    expect(holdARes.body.data.hold.totalAmountBDT).toBe(280);

    // Alice cannot hold a second seat concurrently -> 409 ACTIVE_HOLD_EXISTS
    const dupHoldRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwtA}`)
      .send({
        tripId,
        fromStopIndex: 1,
        toStopIndex: 2,
        seatIds: ["KHA-02"],
      });
    expect(dupHoldRes.status).toBe(409);
    expect(dupHoldRes.body.error.code).toBe("ACTIVE_HOLD_EXISTS");

    // Bob CAN hold the exact same seat KHA-01 on non-overlapping BB -> CGP ([1, 2))!
    const holdBRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwtB}`)
      .send({
        tripId,
        fromStopIndex: 1,
        toStopIndex: 2,
        seatIds: ["KHA-01"],
      });
    expect(holdBRes.status).toBe(201);

    // GET /api/holds/active returns Alice's hold
    const activeRes = await request(app)
      .get("/api/holds/active")
      .set("Authorization", `Bearer ${jwtA}`);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.data.hold.holdId).toBe(holdAId);

    // Bob cannot delete Alice's hold -> 403 FORBIDDEN
    const forbiddenDel = await request(app)
      .delete(`/api/holds/${holdAId}`)
      .set("Authorization", `Bearer ${jwtB}`);
    expect(forbiddenDel.status).toBe(403);
    expect(forbiddenDel.body.error.code).toBe("FORBIDDEN");

    // Alice releases her hold -> 200 and segment freed
    const releaseRes = await request(app)
      .delete(`/api/holds/${holdAId}`)
      .set("Authorization", `Bearer ${jwtA}`);
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.data.released).toBe(true);
    expect(seatHolds).toHaveLength(1);
  });

  it("allows only 1 winner on parallel overlapping lock requests and enforces 30m cutoff", async () => {
    const trip = buildHoldTestTrip(futureDeparture);
    const { db, seatHolds } = createAtomicFakeBookingDb([trip]);
    const app = createApp({ auth, db });
    const tripId = trip._id!.toHexString();

    const jwtA = await createSignedInVerifiedUser(app, memDb, "racer1@example.com");
    const jwtB = await createSignedInVerifiedUser(app, memDb, "racer2@example.com");

    // Concurrent overlapping lock race on KHA-02 ([0, 2) vs [1, 2))
    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${jwtA}`)
        .send({
          tripId,
          fromStopIndex: 0,
          toStopIndex: 2,
          seatIds: ["KHA-02"],
        }),
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${jwtB}`)
        .send({
          tripId,
          fromStopIndex: 1,
          toStopIndex: 2,
          seatIds: ["KHA-02"],
        }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    expect(seatHolds).toHaveLength(1);

    // Direct 30-min cutoff check: boarding departure at 20m away -> BOOKING_CUTOFF_PASSED
    const tightTrip = buildHoldTestTrip(new Date("2026-12-20T07:00:00+06:00"));
    const tightDb = createAtomicFakeBookingDb([tightTrip]);
    await expect(
      createSeatHold(
        tightDb.db,
        new ObjectId().toHexString(),
        {
          tripId: tightTrip._id!.toHexString(),
          fromStopIndex: 0,
          toStopIndex: 1,
          seatIds: ["KHA-01"],
        },
        new Date("2026-12-20T06:40:00+06:00")
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "BOOKING_CUTOFF_PASSED",
    });
  });
});
