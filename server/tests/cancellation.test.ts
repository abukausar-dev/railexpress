import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { cancelBookingByUser } from "../src/services/bookingService.js";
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

function createFakeCancellationDb(initialTrips: TripDoc[]) {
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
            },
            options?: { arrayFilters?: Array<Record<string, unknown>> }
          ) {
            const trip = trips.find((t) => !filter._id || t._id?.equals(filter._id));
            if (!trip) return { modifiedCount: 0 };

            const pullSpec = update.$pull?.["seats.$[].reservations"];
            if (pullSpec) {
              for (const seat of trip.seats) {
                seat.reservations = seat.reservations.filter((r) => {
                  if (pullSpec.holdId && r.holdId === pullSpec.holdId) return false;
                  if (
                    pullSpec.bookingId &&
                    pullSpec.status &&
                    r.bookingId?.equals(pullSpec.bookingId) &&
                    r.status === pullSpec.status
                  ) {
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

            if (update.$set && "seats.$[seat].reservations.$[res].status" in update.$set) {
              const seatFilter = options?.arrayFilters?.[0]?.["seat.seatId"] as
                | { $in?: string[] }
                | undefined;
              const targetSeatIds = new Set(seatFilter?.$in ?? []);
              const targetHoldId = options?.arrayFilters?.[1]?.["res.holdId"] as
                | string
                | undefined;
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

            if (update.$set?.updatedAt instanceof Date) {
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
              if (!seat || seat.blocked !== cond.blocked) return null;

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
              if (hasConflict) return null;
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
            if (seatHolds.some((h) => h.userId.equals(doc.userId))) {
              throw Object.assign(new Error("E11000"), { code: 11000 });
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

      if (name === "bookings") {
        return {
          find(filter: { userId?: ObjectId }) {
            const filtered = bookings.filter(
              (b) => !filter.userId || b.userId.equals(filter.userId)
            );
            return {
              sort(spec: { createdAt?: 1 | -1 }) {
                const dir = spec.createdAt ?? -1;
                const sorted = [...filtered].sort(
                  (a, b) => (a.createdAt.getTime() - b.createdAt.getTime()) * dir
                );
                return {
                  async toArray() {
                    return sorted;
                  },
                };
              },
            };
          },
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
            bookings.push(doc);
            return { insertedId: doc._id ?? new ObjectId() };
          },
          async updateOne(
            filter: { _id: ObjectId },
            update: { $set: Partial<BookingDoc> }
          ) {
            const target = bookings.find((b) => b._id?.equals(filter._id));
            if (!target) return { modifiedCount: 0 };
            Object.assign(target, update.$set);
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "payments") {
        return {
          async findOne(filter: {
            idempotencyKey?: string;
            bookingId?: ObjectId;
            status?: string;
          }) {
            return (
              payments.find((p) => {
                if (
                  filter.idempotencyKey &&
                  p.idempotencyKey !== filter.idempotencyKey
                ) {
                  return false;
                }
                if (filter.bookingId && !p.bookingId?.equals(filter.bookingId)) {
                  return false;
                }
                if (filter.status && p.status !== filter.status) return false;
                return true;
              }) ?? null
            );
          },
          async insertOne(doc: PaymentDoc) {
            payments.push(doc);
            return { insertedId: doc._id ?? new ObjectId() };
          },
          async updateOne(
            filter: { _id: ObjectId },
            update: { $set: Partial<PaymentDoc> }
          ) {
            const target = payments.find((p) => p._id?.equals(filter._id));
            if (!target) return { modifiedCount: 0 };
            Object.assign(target, update.$set);
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "audit_logs") {
        return {
          async insertOne(doc: AuditLogDoc) {
            auditLogs.push(doc);
            return { insertedId: new ObjectId() };
          },
        };
      }

      return {};
    },
  } as unknown as Db;

  return { db, trips, seatHolds, bookings, payments, auditLogs };
}

function buildCancelTrip(departureAt: Date): TripDoc {
  const now = new Date();
  return {
    _id: new ObjectId(),
    trainId: new ObjectId(),
    trainNumber: "701",
    trainName: "Suborno Express",
    journeyDate: "2026-12-22",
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
        reservations: [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

function extractVerifyToken(): string {
  const last = getSentDevEmails().at(-1);
  if (!last) throw new Error("Missing dev email");
  const m = last.text.match(/token=([^\s&]+)/);
  if (!m?.[1]) throw new Error("Missing token");
  return decodeURIComponent(m[1]);
}

async function createVerifiedJwt(
  app: ReturnType<typeof createApp>,
  memDb: MemoryDB,
  email: string
): Promise<{ jwt: string; userId: string }> {
  const agent = request.agent(app);
  await agent.post("/api/auth/sign-up/email").send({
    name: email.split("@")[0] ?? "User",
    email,
    password: "Password123",
  });
  await agent.get(
    `/api/auth/verify-email?token=${encodeURIComponent(extractVerifyToken())}`
  );
  const users = memDb.user as Array<{ id: string; email: string }>;
  const sessions = memDb.session as Array<{ userId: string }>;
  const row = users.find((u) => u.email === email);
  const hexId = new ObjectId().toHexString();
  if (row) {
    const oldId = row.id;
    row.id = hexId;
    for (const s of sessions) {
      if (s.userId === oldId) s.userId = hexId;
    }
  }
  await agent.post("/api/auth/sign-in/email").send({
    email,
    password: "Password123",
  });
  const tokenRes = await agent.get("/api/auth/token");
  return { jwt: tokenRes.body.token as string, userId: hexId };
}

describe("TSK-0501: Passenger Bookings List & Tiered Cancellation API", () => {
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

  it("lists user bookings, enforces owner RBAC & double-cancel, refunds 90%, and frees seats immediately", async () => {
    const futureDeparture = new Date(Date.now() + 72 * 60 * 60_000); // 72h ahead -> 90% tier
    const trip = buildCancelTrip(futureDeparture);
    const { db, payments, auditLogs } = createFakeCancellationDb([trip]);
    const app = createApp({ auth, db });
    const tripId = trip._id!.toHexString();

    expect((await request(app).get("/api/bookings")).status).toBe(401);

    const alice = await createVerifiedJwt(app, memDb, "alice@example.com");
    const bob = await createVerifiedJwt(app, memDb, "bob@example.com");

    // Alice holds & checks out KHA-01
    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-01"],
      });
    const holdId = holdRes.body.data.hold.holdId as string;

    const checkoutRes = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        holdId,
        idempotencyKey: "idem-cancel-flow-1",
        methodHint: "SIMULATED_BKASH",
        passengers: [
          {
            seatId: "KHA-01",
            name: "Alice Rahman",
            age: 27,
            gender: "FEMALE",
            phone: "+8801711000111",
            email: "alice@example.com",
          },
        ],
      });
    expect(checkoutRes.status).toBe(201);
    const pnr = checkoutRes.body.data.booking.pnr as string;

    // GET /api/bookings returns Alice's booking, empty for Bob
    const aliceList = await request(app)
      .get("/api/bookings")
      .set("Authorization", `Bearer ${alice.jwt}`);
    expect(aliceList.status).toBe(200);
    expect(aliceList.body.data.bookings).toHaveLength(1);
    expect(aliceList.body.data.bookings[0].pnr).toBe(pnr);

    const bobList = await request(app)
      .get("/api/bookings")
      .set("Authorization", `Bearer ${bob.jwt}`);
    expect(bobList.status).toBe(200);
    expect(bobList.body.data.bookings).toHaveLength(0);

    // Bob cannot cancel Alice's booking -> 403 FORBIDDEN
    const bobCancel = await request(app)
      .post(`/api/bookings/${pnr}/cancel`)
      .set("Authorization", `Bearer ${bob.jwt}`);
    expect(bobCancel.status).toBe(403);

    // Before cancel, KHA-01 is BOOKED on seat map
    const seatBefore = await request(app).get(
      `/api/trips/${tripId}/seats?fromStop=0&toStop=1`
    );
    expect(seatBefore.body.data.coaches[0].seats[0].status).toBe("BOOKED");

    // Alice cancels >= 48h ahead -> 90% of 830 = 747 BDT
    const cancelRes = await request(app)
      .post(`/api/bookings/${pnr}/cancel`)
      .set("Authorization", `Bearer ${alice.jwt}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.refundPercentage).toBe(90);
    expect(cancelRes.body.data.refundAmountBDT).toBe(747);
    expect(cancelRes.body.data.booking.status).toBe("CANCELLED_BY_USER");
    expect(payments[0]?.status).toBe("REFUNDED");
    expect(auditLogs.at(-1)?.action).toBe("BOOKING_CANCELLED_BY_USER");

    // Double cancel -> 409 ALREADY_CANCELLED
    const doubleCancel = await request(app)
      .post(`/api/bookings/${pnr}/cancel`)
      .set("Authorization", `Bearer ${alice.jwt}`);
    expect(doubleCancel.status).toBe(409);
    expect(doubleCancel.body.error.code).toBe("ALREADY_CANCELLED");

    // KHA-01 is immediately AVAILABLE again & Bob can hold it!
    const seatAfter = await request(app).get(
      `/api/trips/${tripId}/seats?fromStop=0&toStop=1`
    );
    expect(seatAfter.body.data.coaches[0].seats[0].status).toBe("AVAILABLE");

    const bobHold = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${bob.jwt}`)
      .send({
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-01"],
      });
    expect(bobHold.status).toBe(201);
  });

  it("enforces the 2-hour cutoff and 75%/50% refund tiers accurately", async () => {
    const departure = new Date("2026-12-22T12:00:00+06:00");
    const trip = buildCancelTrip(departure);
    const { db } = createFakeCancellationDb([trip]);
    const userId = new ObjectId();

    const insertTestBooking = async (pnr: string, amount: number) => {
      const bookingId = new ObjectId();
      await db.collection("bookings").insertOne({
        _id: bookingId,
        pnr,
        userId,
        tripId: trip._id!,
        trainId: trip.trainId,
        trainNumber: "701",
        trainName: "Suborno Express",
        fromStopIndex: 0,
        toStopIndex: 1,
        fromStationCode: "DAC",
        fromStationName: "Dhaka Kamalapur",
        toStationCode: "CGP",
        toStationName: "Chattogram",
        boardingDepartureAt: departure,
        alightingArrivalAt: new Date(departure.getTime() + 315 * 60_000),
        seatIds: ["KHA-01"],
        passengers: [],
        totalAmountBDT: amount,
        refundAmountBDT: 0,
        status: "CONFIRMED",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    };

    await insertTestBooking("RX-CUTOFF-119M", 1000);
    await insertTestBooking("RX-TIER-50", 1000);
    await insertTestBooking("RX-TIER-75", 1000);

    // 119m before departure (< 2h) -> 400 CANCELLATION_CUTOFF_PASSED
    await expect(
      cancelBookingByUser(db, "RX-CUTOFF-119M", userId.toHexString(), {
        now: new Date(departure.getTime() - 119 * 60_000),
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "CANCELLATION_CUTOFF_PASSED",
    });

    // 121m before departure (2h–<24h) -> 50%
    const tier50 = await cancelBookingByUser(
      db,
      "RX-TIER-50",
      userId.toHexString(),
      { now: new Date(departure.getTime() - 121 * 60_000) }
    );
    expect(tier50.refundPercentage).toBe(50);
    expect(tier50.refundAmountBDT).toBe(500);

    // 30h before departure (24h–<48h) -> 75%
    const tier75 = await cancelBookingByUser(
      db,
      "RX-TIER-75",
      userId.toHexString(),
      { now: new Date(departure.getTime() - 30 * 60 * 60_000) }
    );
    expect(tier75.refundPercentage).toBe(75);
    expect(tier75.refundAmountBDT).toBe(750);
  });
});
