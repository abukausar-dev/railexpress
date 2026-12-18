import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  SeatSegmentReservation,
  TripDoc,
} from "../src/types/db.js";
import { segmentsOverlap } from "../src/utils/segments.js";

function createFakeModDb(initialTrips: TripDoc[]) {
  const trips = initialTrips.map((t) => ({
    ...t,
    seats: t.seats.map((s) => ({ ...s, reservations: [...s.reservations] })),
  }));
  const seatHolds: SeatHoldDoc[] = [];
  const bookings: BookingDoc[] = [];
  const payments: PaymentDoc[] = [];
  const auditLogs: AuditLogDoc[] = [];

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
              $pull?: Record<
                string,
                {
                  status?: string;
                  expiresAt?: { $lte: Date };
                  holdId?: string;
                  bookingId?: ObjectId;
                }
              >;
              $set?: Record<string, unknown>;
              $unset?: Record<string, unknown>;
            },
            options?: { arrayFilters?: Array<Record<string, unknown>> }
          ) {
            const trip = trips.find(
              (t) => !filter._id || t._id?.equals(filter._id)
            );
            if (!trip) return { modifiedCount: 0 };

            const pullAll = update.$pull?.["seats.$[].reservations"];
            if (pullAll) {
              for (const seat of trip.seats) {
                seat.reservations = seat.reservations.filter((r) => {
                  if (pullAll.holdId && r.holdId === pullAll.holdId) return false;
                  if (
                    pullAll.bookingId &&
                    r.bookingId?.equals(pullAll.bookingId)
                  ) {
                    return false;
                  }
                  if (
                    pullAll.status &&
                    pullAll.expiresAt &&
                    r.status === pullAll.status &&
                    r.expiresAt &&
                    r.expiresAt.getTime() <= pullAll.expiresAt.$lte.getTime()
                  ) {
                    return false;
                  }
                  return true;
                });
              }
            }

            const pullFiltered = update.$pull?.["seats.$[seat].reservations"];
            if (pullFiltered) {
              const af = options?.arrayFilters?.[0]?.["seat.seatId"] as
                | { $in?: string[] }
                | undefined;
              const targetSeatIds = new Set(af?.$in ?? []);
              for (const seat of trip.seats) {
                if (!targetSeatIds.has(seat.seatId)) continue;
                seat.reservations = seat.reservations.filter((r) => {
                  if (
                    pullFiltered.bookingId &&
                    r.bookingId?.equals(pullFiltered.bookingId)
                  ) {
                    return false;
                  }
                  return true;
                });
              }
            }

            if (
              update.$set &&
              "seats.$[seat].reservations.$[res].status" in update.$set
            ) {
              const seatFilter = options?.arrayFilters?.[0]?.["seat.seatId"] as
                | { $in?: string[] }
                | undefined;
              const targetSeatIds = new Set(seatFilter?.$in ?? []);
              const targetHoldId = options?.arrayFilters?.[1]?.[
                "res.holdId"
              ] as string | undefined;
              const bookingId = update.$set[
                "seats.$[seat].reservations.$[res].bookingId"
              ] as ObjectId;

              for (const seat of trip.seats) {
                if (!targetSeatIds.has(seat.seatId)) continue;
                for (const res of seat.reservations) {
                  if (res.holdId === targetHoldId && res.status === "LOCKED") {
                    res.status = "BOOKED";
                    res.bookingId = bookingId;
                    delete res.holdId;
                    delete res.expiresAt;
                  }
                }
              }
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
              $push?: Record<string, SeatSegmentReservation>;
              $set?: { updatedAt?: Date };
            },
            options?: { arrayFilters?: Array<Record<string, { $in?: string[] }>> }
          ) {
            const trip = trips.find(
              (t) => t._id?.equals(filter._id) && t.status === filter.status
            );
            if (!trip) return null;

            for (const reqSeat of filter.seats.$all) {
              const cond = reqSeat.$elemMatch;
              const seat = trip.seats.find((s) => s.seatId === cond.seatId);
              if (!seat || seat.blocked !== cond.blocked) return null;
              const conflictSpec = cond.reservations.$not.$elemMatch;
              const reqFrom = conflictSpec.toStopIndex.$gt;
              const reqTo = conflictSpec.fromStopIndex.$lt;
              const lockCutoff =
                conflictSpec.$or[1] && "expiresAt" in conflictSpec.$or[1]
                  ? conflictSpec.$or[1].expiresAt.$gt
                  : new Date();
              const hasConflict = seat.reservations.some((r) => {
                if (
                  !segmentsOverlap(
                    r.fromStopIndex,
                    r.toStopIndex,
                    reqFrom,
                    reqTo
                  )
                ) {
                  return false;
                }
                if (r.status === "BOOKED") return true;
                return Boolean(
                  r.status === "LOCKED" &&
                    r.expiresAt &&
                    r.expiresAt.getTime() > lockCutoff.getTime()
                );
              });
              if (hasConflict) return null;
            }

            const pushRes =
              update.$push?.["seats.$[targetSeat].reservations"] ??
              update.$push?.["seats.$[seat].reservations"];
            const af = options?.arrayFilters?.[0];
            const seatIds =
              af?.["targetSeat.seatId"]?.$in ?? af?.["seat.seatId"]?.$in ?? [];
            if (pushRes) {
              for (const seat of trip.seats) {
                if (seatIds.includes(seat.seatId)) {
                  seat.reservations.push({ ...pushRes });
                }
              }
            }
            return trip;
          },
        };
      }

      if (name === "seat_holds") {
        return {
          async findOne(filter: { userId?: ObjectId; holdId?: string }) {
            return (
              seatHolds.find((h) => {
                if (filter.userId && !h.userId.equals(filter.userId))
                  return false;
                if (filter.holdId && h.holdId !== filter.holdId) return false;
                return true;
              }) ?? null
            );
          },
          async insertOne(doc: SeatHoldDoc) {
            if (seatHolds.some((h) => h.userId.equals(doc.userId))) {
              throw Object.assign(new Error("E11000"), { code: 11000 });
            }
            seatHolds.push({ ...doc, _id: doc._id ?? new ObjectId() });
            return { acknowledged: true };
          },
          async deleteMany(filter: {
            userId?: ObjectId;
            expiresAt?: { $lte: Date };
          }) {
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
          async deleteOne(filter: { holdId?: string; _id?: ObjectId }) {
            const idx = seatHolds.findIndex((h) => {
              if (filter.holdId && h.holdId !== filter.holdId) return false;
              if (filter._id && !h._id?.equals(filter._id)) return false;
              return true;
            });
            if (idx >= 0) {
              seatHolds.splice(idx, 1);
              return { deletedCount: 1 };
            }
            return { deletedCount: 0 };
          },
        };
      }

      if (name === "bookings") {
        return {
          async findOne(filter: { _id?: ObjectId; pnr?: string }) {
            return (
              bookings.find((b) => {
                if (filter._id && !b._id?.equals(filter._id)) return false;
                if (filter.pnr && b.pnr !== filter.pnr) return false;
                return true;
              }) ?? null
            );
          },
          async insertOne(doc: BookingDoc) {
            bookings.push({ ...doc, _id: doc._id ?? new ObjectId() });
            return { acknowledged: true };
          },
          async updateOne(
            filter: { _id?: ObjectId },
            update: { $set?: Partial<BookingDoc> }
          ) {
            const b = bookings.find(
              (item) => !filter._id || item._id?.equals(filter._id)
            );
            if (!b) return { modifiedCount: 0 };
            if (update.$set) Object.assign(b, update.$set);
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "payments") {
        return {
          async findOne(filter: {
            _id?: ObjectId;
            idempotencyKey?: string;
            bookingId?: ObjectId;
            status?: string;
          }) {
            return (
              payments.find((p) => {
                if (filter._id && !p._id?.equals(filter._id)) return false;
                if (
                  filter.idempotencyKey &&
                  p.idempotencyKey !== filter.idempotencyKey
                )
                  return false;
                if (
                  filter.bookingId &&
                  (!p.bookingId || !p.bookingId.equals(filter.bookingId))
                )
                  return false;
                if (filter.status && p.status !== filter.status) return false;
                return true;
              }) ?? null
            );
          },
          async insertOne(doc: PaymentDoc) {
            payments.push({ ...doc, _id: doc._id ?? new ObjectId() });
            return { acknowledged: true };
          },
          async updateOne(
            filter: { _id?: ObjectId },
            update: { $set?: Partial<PaymentDoc> }
          ) {
            const p = payments.find(
              (item) => !filter._id || item._id?.equals(filter._id)
            );
            if (!p) return { modifiedCount: 0 };
            if (update.$set) Object.assign(p, update.$set);
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "audit_logs") {
        return {
          async insertOne(doc: AuditLogDoc) {
            auditLogs.push({ ...doc, _id: new ObjectId() });
            return { acknowledged: true };
          },
        };
      }

      return {};
    },
  } as unknown as Db;

  return { db, trips, seatHolds, bookings, payments, auditLogs };
}

function buildTrip(
  journeyDate: string,
  hoursFromNow: number,
  trainNumber: string,
  trainName: string
): TripDoc {
  const now = new Date();
  return {
    _id: new ObjectId(),
    trainId: new ObjectId(),
    trainNumber,
    trainName,
    journeyDate,
    departureAt: new Date(now.getTime() + hoursFromNow * 60 * 60 * 1000),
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
        stationCode: "CGP",
        stationName: "Chattogram",
        arrivalOffsetMin: 300,
        departureOffsetMin: 300,
        distanceKm: 320,
      },
    ],
    ratePerKm: {
      AC_BERTH: 4.5,
      AC_CHAIR: 3.1,
      FIRST_CHAIR: 2.6,
      SHOVAN_CHAIR: 1.5,
    },
    seats: [
      {
        seatId: "KA-1A",
        coachCode: "KA",
        seatClass: "AC_CHAIR",
        row: 1,
        col: 1,
        isWindow: true,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "KA-1B",
        coachCode: "KA",
        seatClass: "AC_CHAIR",
        row: 1,
        col: 2,
        isWindow: false,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "KA-1C",
        coachCode: "KA",
        seatClass: "AC_CHAIR",
        row: 1,
        col: 3,
        isWindow: false,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "GA-1A",
        coachCode: "GA",
        seatClass: "SHOVAN_CHAIR",
        row: 1,
        col: 1,
        isWindow: true,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "GA-1B",
        coachCode: "GA",
        seatClass: "SHOVAN_CHAIR",
        row: 1,
        col: 2,
        isWindow: false,
        blocked: false,
        reservations: [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

function extractLastVerifyToken(): string {
  const last = getSentDevEmails().at(-1);
  if (!last) throw new Error("Expected dev email");
  const match = last.text.match(/token=([^\s&]+)/);
  if (!match?.[1]) throw new Error("Missing token in verification email");
  return decodeURIComponent(match[1]);
}

async function createVerifiedUserJwt(
  app: ReturnType<typeof createApp>,
  memDb: MemoryDB,
  email: string
): Promise<string> {
  const agent = request.agent(app);
  const reg = await agent.post("/api/auth/sign-up/email").send({
    name: "Mod Passenger",
    email,
    password: "Password123!",
  });
  expect(reg.status).toBe(200);

  const verifyRes = await agent.get(
    `/api/auth/verify-email?token=${encodeURIComponent(extractLastVerifyToken())}`
  );
  expect(verifyRes.status).toBe(200);

  const users = memDb.user as Array<{ id: string; email: string; role: string }>;
  const sessions = memDb.session as Array<{ userId: string }>;
  const accounts = memDb.account as Array<{ userId: string }>;
  const row = users.find((u) => u.email === email);
  const hexId = new ObjectId().toHexString();
  if (row) {
    const oldId = row.id;
    row.id = hexId;
    for (const s of sessions) {
      if (s.userId === oldId) s.userId = hexId;
    }
    for (const a of accounts) {
      if (a.userId === oldId) a.userId = hexId;
    }
  }

  const tokenRes = await agent.get("/api/auth/token");
  expect(tokenRes.status).toBe(200);
  return tokenRes.body.token as string;
}

describe("TSK-0803: Partial Seat Cancellation & Date Rescheduling APIs", () => {
  let memDb: MemoryDB;
  let auth: RailExpressAuth;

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
  });

  it("cancels 1 of 3 seats with tiered refund while keeping remaining 2 seats confirmed, then reschedules remaining 2 seats to a new date/class with downgrade refund", async () => {
    const trip1 = buildTrip("2026-12-22", 72, "701", "Suborna Express");
    const trip2 = buildTrip("2026-12-24", 120, "702", "Sonar Bangla Express");
    const fake = createFakeModDb([trip1, trip2]);
    const app = createApp({ auth, db: fake.db });

    const ownerJwt = await createVerifiedUserJwt(
      app,
      memDb,
      "mod-owner@railexpress.bd"
    );
    const otherJwt = await createVerifiedUserJwt(
      app,
      memDb,
      "mod-other@railexpress.bd"
    );

    // Book 3 AC_S seats on trip1
    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({
        tripId: trip1._id!.toHexString(),
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KA-1A", "KA-1B", "KA-1C"],
      });
    expect(holdRes.status).toBe(201);

    const checkoutRes = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-mod-checkout-001",
        methodHint: "SIMULATED_BKASH",
        simulatedOutcome: "SUCCESS",
        passengers: [
          {
            seatId: "KA-1A",
            name: "Passenger One",
            age: 30,
            gender: "MALE",
            phone: "+8801710000001",
            email: "p1@railexpress.bd",
          },
          {
            seatId: "KA-1B",
            name: "Passenger Two",
            age: 28,
            gender: "FEMALE",
            phone: "+8801710000002",
            email: "p2@railexpress.bd",
          },
          {
            seatId: "KA-1C",
            name: "Passenger Three",
            age: 25,
            gender: "MALE",
            phone: "+8801710000003",
            email: "p3@railexpress.bd",
          },
        ],
      });
    expect(checkoutRes.status).toBe(201);
    const pnr = checkoutRes.body.data.booking.pnr as string;
    const initialTotal = checkoutRes.body.data.booking.totalAmountBDT as number;
    const unitFare = Math.round(initialTotal / 3);

    // Non-owner cannot partially cancel (403)
    const forbiddenPartial = await request(app)
      .post(`/api/bookings/${pnr}/cancel-seats`)
      .set("Authorization", `Bearer ${otherJwt}`)
      .send({ seatIds: ["KA-1C"] });
    expect(forbiddenPartial.status).toBe(403);

    // Owner cancels 1 of 3 seats (KA-1C) -> 90% refund (>48h away)
    const partialRes = await request(app)
      .post(`/api/bookings/${pnr}/cancel-seats`)
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({ seatIds: ["KA-1C"] });
    expect(partialRes.status).toBe(200);
    expect(partialRes.body.data.cancelledSeatIds).toEqual(["KA-1C"]);
    expect(partialRes.body.data.refundPercentage).toBe(90);
    expect(partialRes.body.data.refundAmountBDT).toBe(
      Math.round(unitFare * 0.9)
    );
    expect(partialRes.body.data.booking.status).toBe("CONFIRMED");
    expect(partialRes.body.data.booking.seatIds).toEqual(["KA-1A", "KA-1B"]);
    expect(partialRes.body.data.booking.totalAmountBDT).toBe(
      initialTotal - unitFare
    );

    // KA-1C is released on trip1 while KA-1A & KA-1B remain BOOKED
    expect(
      fake.trips[0]?.seats.find((s) => s.seatId === "KA-1C")?.reservations
    ).toHaveLength(0);
    expect(
      fake.trips[0]?.seats.find((s) => s.seatId === "KA-1A")?.reservations
    ).toHaveLength(1);

    // Reschedule rejects mismatched seat count (400)
    const badCountRes = await request(app)
      .post(`/api/bookings/${pnr}/reschedule`)
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({
        targetTripId: trip2._id!.toHexString(),
        targetSeatIds: ["GA-1A"],
      });
    expect(badCountRes.status).toBe(400);

    // Reschedule remaining 2 seats to trip2 S_CHAIR (GA-1A, GA-1B) -> cheaper class triggers fare difference refund
    const reschedRes = await request(app)
      .post(`/api/bookings/${pnr}/reschedule`)
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({
        targetTripId: trip2._id!.toHexString(),
        targetSeatIds: ["GA-1A", "GA-1B"],
      });
    expect(reschedRes.status).toBe(200);
    expect(reschedRes.body.data.booking.trainNumber).toBe("702");
    expect(reschedRes.body.data.booking.seatIds).toEqual(["GA-1A", "GA-1B"]);
    expect(reschedRes.body.data.fareDifferenceBDT).toBeLessThan(0);
    expect(reschedRes.body.data.refundAmountBDT).toBeGreaterThan(0);

    // Old trip1 seats are now completely free; new trip2 seats are BOOKED
    expect(
      fake.trips[0]?.seats.find((s) => s.seatId === "KA-1A")?.reservations
    ).toHaveLength(0);
    expect(
      fake.trips[0]?.seats.find((s) => s.seatId === "KA-1B")?.reservations
    ).toHaveLength(0);
    expect(
      fake.trips[1]?.seats.find((s) => s.seatId === "GA-1A")?.reservations[0]
        ?.status
    ).toBe("BOOKED");
    expect(
      fake.trips[1]?.seats.find((s) => s.seatId === "GA-1B")?.reservations[0]
        ?.status
    ).toBe("BOOKED");

    // Audit log recorded checkout + partial cancel + reschedule
    const actions = fake.auditLogs.map((l) => l.action);
    expect(actions).toContain("BOOKING_SEATS_PARTIALLY_CANCELLED");
    expect(actions).toContain("BOOKING_RESCHEDULED");
  });
});
