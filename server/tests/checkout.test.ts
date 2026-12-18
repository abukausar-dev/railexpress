import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { checkoutBooking } from "../src/services/bookingService.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  SeatSegmentReservation,
  TripDoc,
} from "../src/types/db.js";
import { verifyQrTicketToken } from "../src/utils/qrTicket.js";
import { segmentsOverlap } from "../src/utils/segments.js";

function createFakeCheckoutDb(initialTrips: TripDoc[]) {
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
              $pull?: Record<string, { status?: string; expiresAt?: { $lte: Date }; holdId?: string }>;
              $set?: Record<string, unknown>;
              $unset?: Record<string, unknown>;
            },
            options?: {
              arrayFilters?: Array<Record<string, unknown>>;
            }
          ) {
            const trip = trips.find((t) => !filter._id || t._id?.equals(filter._id));
            if (!trip) return { modifiedCount: 0 };

            const pullSpec = update.$pull?.["seats.$[].reservations"];
            if (pullSpec) {
              for (const seat of trip.seats) {
                seat.reservations = seat.reservations.filter((r) => {
                  if (pullSpec.holdId && r.holdId === pullSpec.holdId) return false;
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
        };
      }

      if (name === "payments") {
        return {
          async findOne(filter: { idempotencyKey?: string }) {
            return (
              payments.find((p) => p.idempotencyKey === filter.idempotencyKey) ??
              null
            );
          },
          async insertOne(doc: PaymentDoc) {
            payments.push(doc);
            return { insertedId: doc._id ?? new ObjectId() };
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

function buildSampleTrip(departureAt: Date): TripDoc {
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

function extractLastVerifyToken(): string {
  const last = getSentDevEmails().at(-1);
  if (!last) throw new Error("Expected dev email");
  const match = last.text.match(/token=([^\s&]+)/);
  if (!match?.[1]) throw new Error("Missing token");
  return decodeURIComponent(match[1]);
}

async function createVerifiedJwt(
  app: ReturnType<typeof createApp>,
  memDb: MemoryDB,
  email: string,
  role: "USER" | "ADMIN" = "USER"
): Promise<{ jwt: string; userId: string }> {
  const agent = request.agent(app);
  await agent.post("/api/auth/sign-up/email").send({
    name: email.split("@")[0] ?? "User",
    email,
    password: "Password123",
  });
  await agent.get(
    `/api/auth/verify-email?token=${encodeURIComponent(extractLastVerifyToken())}`
  );
  const users = memDb.user as Array<{ id: string; email: string; role: string }>;
  const sessions = memDb.session as Array<{ userId: string }>;
  const row = users.find((u) => u.email === email);
  const hexId = new ObjectId().toHexString();
  if (row) {
    const oldId = row.id;
    row.id = hexId;
    row.role = role;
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

describe("TSK-0403: Checkout Transaction, Idempotency, QR JWT & Public Verify", () => {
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

  it("preserves hold on FAILED/TIMEOUT, confirms booking on retry with idempotency, and issues signed QR PNR", async () => {
    const trip = buildSampleTrip(futureDeparture);
    const { db, trips, seatHolds, bookings, payments, auditLogs } =
      createFakeCheckoutDb([trip]);
    const app = createApp({ auth, db });
    const tripId = trip._id!.toHexString();

    const alice = await createVerifiedJwt(app, memDb, "alice@example.com");
    const bob = await createVerifiedJwt(app, memDb, "bob@example.com");
    const admin = await createVerifiedJwt(app, memDb, "admin@example.com", "ADMIN");

    // 1. Alice locks KHA-01
    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        tripId,
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-01"],
      });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.data.hold.holdId as string;

    const passengerPayload = [
      {
        seatId: "KHA-01",
        name: "Alice Rahman",
        age: 29,
        gender: "FEMALE",
        phone: "+8801711223344",
        email: "alice@example.com",
        nidOrPassport: "NID-99887766",
      },
    ];

    // 2. Simulated FAILED -> 402, hold MUST be preserved
    const failRes = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        holdId,
        idempotencyKey: "idem-attempt-fail-1",
        methodHint: "SIMULATED_CARD",
        simulatedOutcome: "FAILED",
        passengers: passengerPayload,
      });
    expect(failRes.status).toBe(402);
    expect(failRes.body.error.code).toBe("PAYMENT_FAILED");
    expect(seatHolds).toHaveLength(1);
    expect(bookings).toHaveLength(0);

    // 3. Simulated TIMEOUT -> 504, hold STILL preserved
    const timeoutRes = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        holdId,
        idempotencyKey: "idem-attempt-timeout-2",
        methodHint: "SIMULATED_NAGAD",
        simulatedOutcome: "TIMEOUT",
        passengers: passengerPayload,
      });
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.error.code).toBe("PAYMENT_TIMEOUT");
    expect(seatHolds).toHaveLength(1);

    // 4. Retry with SUCCESS -> 201, booking confirmed, hold deleted, LOCKED -> BOOKED
    const okRes = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        holdId,
        idempotencyKey: "idem-attempt-success-3",
        methodHint: "SIMULATED_BKASH",
        simulatedOutcome: "SUCCESS",
        passengers: passengerPayload,
      });
    expect(okRes.status).toBe(201);
    const { booking, payment } = okRes.body.data;
    expect(booking.pnr).toMatch(/^RX-/);
    expect(booking.totalAmountBDT).toBe(830);
    expect(booking.status).toBe("CONFIRMED");
    expect(payment.status).toBe("PAID");
    expect(seatHolds).toHaveLength(0);
    expect(trips[0]!.seats[0]!.reservations[0]!.status).toBe("BOOKED");
    expect(trips[0]!.seats[0]!.reservations[0]!.holdId).toBeUndefined();
    expect(auditLogs).toHaveLength(1);

    // Verify QR JWT signature
    const claims = await verifyQrTicketToken(booking.qrToken);
    expect(claims.pnr).toBe(booking.pnr);
    expect(claims.totalAmountBDT).toBe(830);

    // 5. Idempotency replay with same idempotencyKey returns same booking/payment without duplicating
    const replayRes = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${alice.jwt}`)
      .send({
        holdId,
        idempotencyKey: "idem-attempt-success-3",
        methodHint: "SIMULATED_BKASH",
        simulatedOutcome: "SUCCESS",
        passengers: passengerPayload,
      });
    expect(replayRes.status).toBe(201);
    expect(replayRes.body.data.booking.pnr).toBe(booking.pnr);
    expect(replayRes.body.data.payment.providerTxnId).toBe(payment.providerTxnId);
    expect(bookings).toHaveLength(1);
    expect(payments).toHaveLength(3);

    // 6. Owner + Admin can fetch GET /api/bookings/:pnr, non-owner Bob gets 403
    expect(
      (
        await request(app)
          .get(`/api/bookings/${booking.pnr}`)
          .set("Authorization", `Bearer ${alice.jwt}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/bookings/${booking.pnr}`)
          .set("Authorization", `Bearer ${admin.jwt}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/bookings/${booking.pnr}`)
          .set("Authorization", `Bearer ${bob.jwt}`)
      ).status
    ).toBe(403);

    // 7. Public PNR verification by PNR+contact & by qrToken (no NID/Passport leaked!)
    const verifyByPnr = await request(app).get(
      `/api/bookings/verify?pnr=${encodeURIComponent(booking.pnr)}&contact=${encodeURIComponent("+8801711223344")}`
    );
    expect(verifyByPnr.status).toBe(200);
    expect(verifyByPnr.body.data.valid).toBe(true);
    expect(verifyByPnr.body.data.passengers).toBeUndefined();
    expect(JSON.stringify(verifyByPnr.body.data)).not.toContain("NID-99887766");

    const verifyByQr = await request(app).get(
      `/api/bookings/verify?qrToken=${encodeURIComponent(booking.qrToken)}`
    );
    expect(verifyByQr.status).toBe(200);
    expect(verifyByQr.body.data.pnr).toBe(booking.pnr);

    // Wrong contact or tampered QR rejected
    expect(
      (
        await request(app).get(
          `/api/bookings/verify?pnr=${encodeURIComponent(booking.pnr)}&contact=wrong@example.com`
        )
      ).status
    ).toBe(404);
    expect(
      (
        await request(app).get(
          `/api/bookings/verify?qrToken=${encodeURIComponent(`${booking.qrToken}tampered`)}`
        )
      ).status
    ).toBe(400);
  });

  it("rejects expired holds at checkout with 409 HOLD_EXPIRED", async () => {
    const trip = buildSampleTrip(futureDeparture);
    const { db, seatHolds } = createFakeCheckoutDb([trip]);
    const userId = new ObjectId();
    const pastExpires = new Date(Date.now() - 60_000);

    await db.collection("seat_holds").insertOne({
      holdId: "HOLD-EXPIRED-1",
      userId,
      tripId: trip._id!,
      fromStopIndex: 0,
      toStopIndex: 1,
      seatIds: ["KHA-01"],
      unitFareBDT: 830,
      totalAmountBDT: 830,
      expiresAt: pastExpires,
      createdAt: new Date(pastExpires.getTime() - 600_000),
    });

    await expect(
      checkoutBooking(db, userId.toHexString(), {
        holdId: "HOLD-EXPIRED-1",
        idempotencyKey: "idem-expired-hold",
        methodHint: "SIMULATED_CARD",
        passengers: [
          {
            seatId: "KHA-01",
            name: "Late Passenger",
            age: 30,
            gender: "MALE",
            phone: "+8801700000000",
            email: "late@example.com",
          },
        ],
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "HOLD_EXPIRED",
    });
    expect(seatHolds).toHaveLength(0);
  });
});
