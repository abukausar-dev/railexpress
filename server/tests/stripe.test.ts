import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";
import type { FetchLike } from "../src/services/payment/SslCommerzGateway.js";
import {
  computeStripeWebhookSignature,
  StripeGateway,
} from "../src/services/payment/StripeGateway.js";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  SeatSegmentReservation,
  TripDoc,
} from "../src/types/db.js";
import { segmentsOverlap } from "../src/utils/segments.js";

function createFakeStripeDb(initialTrips: TripDoc[]) {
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
                { status?: string; expiresAt?: { $lte: Date }; holdId?: string }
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

            const pullSpec = update.$pull?.["seats.$[].reservations"];
            if (pullSpec) {
              for (const seat of trip.seats) {
                seat.reservations = seat.reservations.filter((r) => {
                  if (pullSpec.holdId && r.holdId === pullSpec.holdId)
                    return false;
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
              const err = new Error("Duplicate userId") as Error & {
                code: number;
              };
              err.code = 11000;
              throw err;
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
        };
      }

      if (name === "payments") {
        return {
          async findOne(filter: {
            _id?: ObjectId;
            idempotencyKey?: string;
            provider?: string;
            providerTxnId?: string;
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
                if (filter.provider && p.provider !== filter.provider)
                  return false;
                if (
                  filter.providerTxnId &&
                  p.providerTxnId !== filter.providerTxnId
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
            filter: {
              _id?: ObjectId;
              provider?: string;
              providerTxnId?: string;
              status?: string;
            },
            update: {
              $set?: Partial<PaymentDoc>;
              $unset?: Record<string, string>;
            }
          ) {
            const p = payments.find((item) => {
              if (filter._id && !item._id?.equals(filter._id)) return false;
              if (filter.provider && item.provider !== filter.provider)
                return false;
              if (
                filter.providerTxnId &&
                item.providerTxnId !== filter.providerTxnId
              )
                return false;
              if (filter.status && item.status !== filter.status) return false;
              return true;
            });
            if (!p) return { modifiedCount: 0 };
            if (update.$set) Object.assign(p, update.$set);
            if (update.$unset && "pendingCheckout" in update.$unset) {
              delete p.pendingCheckout;
            }
            return { modifiedCount: 1 };
          },
          async findOneAndUpdate(
            filter: { _id: ObjectId; status?: string },
            update: {
              $set?: Partial<PaymentDoc>;
              $unset?: Record<string, string>;
            }
          ) {
            const p = payments.find(
              (item) =>
                item._id?.equals(filter._id) &&
                (!filter.status || item.status === filter.status)
            );
            if (!p) return null;
            if (update.$set) Object.assign(p, update.$set);
            if (update.$unset && "pendingCheckout" in update.$unset) {
              delete p.pendingCheckout;
            }
            return p;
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

function buildSampleTrip(): TripDoc {
  const now = new Date();
  const departureAt = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  return {
    _id: new ObjectId(),
    trainId: new ObjectId(),
    trainNumber: "702",
    trainName: "Sonar Bangla Express",
    journeyDate: "2026-12-21",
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
        arrivalOffsetMin: 300,
        departureOffsetMin: 300,
        distanceKm: 320,
      },
    ],
    ratePerKm: {
      AC_B: 4.5,
      AC_S: 3.1,
      SNIGDHA: 2.6,
      S_CHAIR: 1.5,
    },
    seats: [
      {
        seatId: "KA-1A",
        coachCode: "KA",
        seatClass: "AC_S",
        row: 1,
        col: 1,
        isWindow: true,
        blocked: false,
        reservations: [],
      },
      {
        seatId: "KA-1B",
        coachCode: "KA",
        seatClass: "AC_S",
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
    name: "Stripe Passenger",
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

describe("TSK-0802: Stripe Payment Gateway & Signed Webhook Handler", () => {
  let memDb: MemoryDB;
  let auth: RailExpressAuth;
  const webhookSecret = "whsec_test_railexpress_secret_123";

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

  it("rejects /api/payments/stripe/init with 503 when Stripe env is unconfigured", async () => {
    const trip = buildSampleTrip();
    const { db } = createFakeStripeDb([trip]);
    const app = createApp({ auth, db });

    const providersRes = await request(app).get("/api/payments/providers");
    expect(providersRes.status).toBe(200);
    expect(providersRes.body.data.stripeEnabled).toBe(false);

    const jwt = await createVerifiedUserJwt(
      app,
      memDb,
      "stripe-off@railexpress.bd"
    );

    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        tripId: trip._id!.toHexString(),
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KA-1A"],
      });
    expect(holdRes.status).toBe(201);

    const initRes = await request(app)
      .post("/api/payments/stripe/init")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-stripe-off-001",
        passengers: [
          {
            seatId: "KA-1A",
            name: "Farhan Kabir",
            age: 28,
            gender: "MALE",
            phone: "+8801711223344",
            email: "stripe-off@railexpress.bd",
          },
        ],
      });
    expect(initRes.status).toBe(503);
    expect(initRes.body.error.code).toBe("PAYMENT_GATEWAY_NOT_CONFIGURED");
  });

  it("creates Stripe session, enforces HMAC signature & amount checks, settles booking once idempotently, and resolves owner session status", async () => {
    const trip = buildSampleTrip();
    const fake = createFakeStripeDb([trip]);

    let capturedAmountPaisa = 0;
    const mockFetch: FetchLike = async (url, init) => {
      if (url.toString().includes("/v1/checkout/sessions")) {
        const body = new URLSearchParams(String(init?.body ?? ""));
        capturedAmountPaisa = Number(
          body.get("line_items[0][price_data][unit_amount]") ?? "0"
        );
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              id: "cs_test_railexpress_001",
              url: "https://checkout.stripe.com/c/pay/cs_test_railexpress_001",
            };
          },
        };
      }
      throw new Error(`Unexpected Stripe URL: ${url.toString()}`);
    };

    const gateway = new StripeGateway(
      { secretKey: "sk_test_railexpress_key", webhookSecret },
      mockFetch
    );
    const app = createApp({ auth, db: fake.db, stripeGateway: gateway });

    const ownerJwt = await createVerifiedUserJwt(
      app,
      memDb,
      "stripe-owner@railexpress.bd"
    );
    const otherJwt = await createVerifiedUserJwt(
      app,
      memDb,
      "stripe-other@railexpress.bd"
    );

    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({
        tripId: trip._id!.toHexString(),
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KA-1A"],
      });
    expect(holdRes.status).toBe(201);

    const initRes = await request(app)
      .post("/api/payments/stripe/init")
      .set("Authorization", `Bearer ${ownerJwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-stripe-happy-001",
        passengers: [
          {
            seatId: "KA-1A",
            name: "Samira Hossain",
            age: 31,
            gender: "FEMALE",
            phone: "+8801811223344",
            email: "stripe-owner@railexpress.bd",
          },
        ],
      });
    expect(initRes.status).toBe(201);
    expect(initRes.body.data.sessionId).toBe("cs_test_railexpress_001");
    expect(initRes.body.data.checkoutUrl).toContain("checkout.stripe.com");
    expect(capturedAmountPaisa).toBeGreaterThan(0);

    // 1. Invalid signature must be rejected with 400
    const validEventBody = JSON.stringify({
      id: "evt_test_001",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_railexpress_001",
          payment_status: "paid",
          payment_intent: "pi_test_998877",
          amount_total: capturedAmountPaisa,
          currency: "bdt",
        },
      },
    });

    const badSigRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("Stripe-Signature", "t=123456,v1=deadbeef")
      .send(validEventBody);
    expect(badSigRes.status).toBe(400);
    expect(badSigRes.body.error.code).toBe("INVALID_WEBHOOK_SIGNATURE");
    expect(fake.bookings).toHaveLength(0);

    // 2. Tampered amount must be rejected even with valid signature
    const tamperedBody = JSON.stringify({
      id: "evt_test_tampered",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_railexpress_001",
          payment_status: "paid",
          payment_intent: "pi_test_998877",
          amount_total: 100, // wrong amount
          currency: "bdt",
        },
      },
    });
    const tamperedSig = computeStripeWebhookSignature(
      tamperedBody,
      webhookSecret
    );
    const tamperedRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("Stripe-Signature", tamperedSig)
      .send(tamperedBody);
    expect(tamperedRes.status).toBe(400);
    expect(tamperedRes.body.error.code).toBe("PAYMENT_VALIDATION_FAILED");
    expect(fake.bookings).toHaveLength(0);

    // 3. Valid signed webhook settles booking atomically & duplicate delivery is idempotent
    const goodSig = computeStripeWebhookSignature(validEventBody, webhookSecret);
    const [wh1, wh2] = await Promise.all([
      request(app)
        .post("/api/webhooks/stripe")
        .set("Content-Type", "application/json")
        .set("Stripe-Signature", goodSig)
        .send(validEventBody),
      request(app)
        .post("/api/webhooks/stripe")
        .set("Content-Type", "application/json")
        .set("Stripe-Signature", goodSig)
        .send(validEventBody),
    ]);

    expect(wh1.status).toBe(200);
    expect(wh2.status).toBe(200);
    expect(wh1.body.data.pnr).toMatch(/^RX-/);
    expect(wh2.body.data.pnr).toBe(wh1.body.data.pnr);
    expect(fake.bookings).toHaveLength(1);
    expect(fake.seatHolds).toHaveLength(0);
    expect(fake.payments[0]?.status).toBe("PAID");
    expect(fake.payments[0]?.stripePaymentIntentId).toBe("pi_test_998877");
    expect(fake.trips[0]?.seats[0]?.reservations[0]?.status).toBe("BOOKED");

    // 4. Owner can inspect session status -> PNR; non-owner receives 403
    const statusRes = await request(app)
      .get("/api/payments/stripe/session/cs_test_railexpress_001")
      .set("Authorization", `Bearer ${ownerJwt}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe("PAID");
    expect(statusRes.body.data.pnr).toBe(wh1.body.data.pnr);

    const forbiddenRes = await request(app)
      .get("/api/payments/stripe/session/cs_test_railexpress_001")
      .set("Authorization", `Bearer ${otherJwt}`);
    expect(forbiddenRes.status).toBe(403);
  });

  it("marks PENDING Stripe payment FAILED while preserving hold on checkout.session.expired and refunds via Stripe Refunds API", async () => {
    const trip = buildSampleTrip();
    const fake = createFakeStripeDb([trip]);

    const mockFetch: FetchLike = async (url, init) => {
      const urlStr = url.toString();
      if (urlStr.includes("/v1/checkout/sessions")) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              id: "cs_test_expire_001",
              url: "https://checkout.stripe.com/c/pay/cs_test_expire_001",
            };
          },
        };
      }
      if (urlStr.includes("/v1/refunds")) {
        const body = new URLSearchParams(String(init?.body ?? ""));
        expect(body.get("payment_intent")).toBe("pi_test_refund_1");
        expect(body.get("amount")).toBe("89300");
        return {
          ok: true,
          status: 200,
          async json() {
            return { id: "re_test_555", status: "succeeded", amount: 89300 };
          },
        };
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    };

    const gateway = new StripeGateway(
      { secretKey: "sk_test_railexpress_key", webhookSecret },
      mockFetch
    );
    const app = createApp({ auth, db: fake.db, stripeGateway: gateway });

    const jwt = await createVerifiedUserJwt(
      app,
      memDb,
      "stripe-expire@railexpress.bd"
    );

    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        tripId: trip._id!.toHexString(),
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KA-1B"],
      });
    expect(holdRes.status).toBe(201);

    const initRes = await request(app)
      .post("/api/payments/stripe/init")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-stripe-expire-001",
        passengers: [
          {
            seatId: "KA-1B",
            name: "Imran Chowdhury",
            age: 35,
            gender: "MALE",
            phone: "+8801911223344",
            email: "stripe-expire@railexpress.bd",
          },
        ],
      });
    expect(initRes.status).toBe(201);

    const expiredBody = JSON.stringify({
      id: "evt_test_expired",
      type: "checkout.session.expired",
      data: { object: { id: "cs_test_expire_001" } },
    });
    const expiredSig = computeStripeWebhookSignature(expiredBody, webhookSecret);
    const expiredRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("Stripe-Signature", expiredSig)
      .send(expiredBody);

    expect(expiredRes.status).toBe(200);
    expect(fake.payments[0]?.status).toBe("FAILED");
    expect(fake.seatHolds).toHaveLength(1);
    expect(fake.bookings).toHaveLength(0);

    // Direct refund test
    const refund = await gateway.refundPayment({
      providerTxnId: "cs_test_expire_001",
      stripePaymentIntentId: "pi_test_refund_1",
      refundAmountBDT: 893,
      reason: "User cancellation (90% tier)",
    });
    expect(refund.provider).toBe("STRIPE");
    expect(refund.status).toBe("REFUNDED");
    expect(refund.refundTxnId).toBe("re_test_555");
    expect(refund.refundAmountBDT).toBe(893);
  });
});
