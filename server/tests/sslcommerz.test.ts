import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";
import {
  SslCommerzGateway,
  type FetchLike,
} from "../src/services/payment/SslCommerzGateway.js";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  SeatSegmentReservation,
  TripDoc,
} from "../src/types/db.js";
import { segmentsOverlap } from "../src/utils/segments.js";

function createFakeSslDb(initialTrips: TripDoc[]) {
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
    trainNumber: "701",
    trainName: "Suborna Express",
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
    name: "SSL Passenger",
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

describe("TSK-0801: SSLCommerz Gateway & IPN/Webhook Handler", () => {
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

  it("reports provider status and rejects init with 503 when SSLCommerz env is unconfigured", async () => {
    const trip = buildSampleTrip();
    const { db } = createFakeSslDb([trip]);
    const app = createApp({ auth, db });

    const providersRes = await request(app).get("/api/payments/providers");
    expect(providersRes.status).toBe(200);
    expect(providersRes.body.data.simulatedEnabled).toBe(true);
    expect(providersRes.body.data.sslcommerzEnabled).toBe(false);

    const jwt = await createVerifiedUserJwt(
      app,
      memDb,
      "ssl-unconfigured@railexpress.bd"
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
      .post("/api/payments/sslcommerz/init")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-ssl-unconfigured-001",
        passengers: [
          {
            seatId: "KA-1A",
            name: "Tariqul Islam",
            age: 29,
            gender: "MALE",
            phone: "+8801711000001",
            email: "ssl-unconfigured@railexpress.bd",
          },
        ],
      });
    expect(initRes.status).toBe(503);
    expect(initRes.body.error.code).toBe("PAYMENT_GATEWAY_NOT_CONFIGURED");
  });

  it("initializes SSLCommerz session, validates IPN server-to-server, settles ACID booking, and stays idempotent on replay", async () => {
    const trip = buildSampleTrip();
    const fake = createFakeSslDb([trip]);

    let lastTranId = "";
    let lastAmount = 0;

    const mockFetch: FetchLike = async (url, init) => {
      const urlStr = url.toString();
      if (urlStr.includes("/gwprocess/v4/api.php")) {
        const body = new URLSearchParams(String(init?.body ?? ""));
        lastTranId = body.get("tran_id") ?? "";
        lastAmount = Number(body.get("total_amount") ?? "0");
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              status: "SUCCESS",
              GatewayPageURL: `https://sandbox.sslcommerz.com/EasyCheckOut/${lastTranId}`,
              sessionkey: "SESS-KEY-123",
            };
          },
        };
      }

      if (urlStr.includes("/validator/api/validationserverAPI.php")) {
        const parsed = new URL(urlStr);
        const valId = parsed.searchParams.get("val_id");
        if (valId === "VAL-TAMPERED") {
          return {
            ok: true,
            status: 200,
            async json() {
              return {
                status: "VALID",
                tran_id: lastTranId,
                val_id: valId,
                amount: "1.00", // tampered amount
                currency_type: "BDT",
              };
            },
          };
        }
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              status: "VALID",
              tran_id: lastTranId,
              val_id: valId,
              amount: lastAmount.toFixed(2),
              currency_type: "BDT",
              bank_tran_id: "BANK-TXN-998877",
              card_type: "BKASH-BKash",
            };
          },
        };
      }

      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    };

    const gateway = new SslCommerzGateway(
      { storeId: "testbox", storePassword: "qwerty", isLive: false },
      mockFetch
    );
    const app = createApp({ auth, db: fake.db, sslCommerzGateway: gateway });

    const jwt = await createVerifiedUserJwt(app, memDb, "ssl-ok@railexpress.bd");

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
      .post("/api/payments/sslcommerz/init")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-ssl-happy-001",
        passengers: [
          {
            seatId: "KA-1A",
            name: "Nadia Rahman",
            age: 26,
            gender: "FEMALE",
            phone: "+8801811000002",
            email: "ssl-ok@railexpress.bd",
          },
        ],
      });

    expect(initRes.status).toBe(201);
    expect(initRes.body.data.gatewayPageUrl).toContain(
      "https://sandbox.sslcommerz.com/EasyCheckOut/"
    );
    expect(initRes.body.data.payment.status).toBe("PENDING");
    expect(fake.payments).toHaveLength(1);

    const tranId = initRes.body.data.tranId as string;

    // 1. Tampered validation amount must be rejected without settling booking or releasing hold
    const tamperedRes = await request(app)
      .post("/api/webhooks/sslcommerz/ipn")
      .type("form")
      .send({
        tran_id: tranId,
        val_id: "VAL-TAMPERED",
        status: "VALID",
      });
    expect(tamperedRes.status).toBe(400);
    expect(tamperedRes.body.error.code).toBe("PAYMENT_VALIDATION_FAILED");
    expect(fake.bookings).toHaveLength(0);
    expect(fake.seatHolds).toHaveLength(1);

    // 2. Concurrent IPN + browser success redirect settles exactly ONCE
    const [ipnRes, successRedirectRes] = await Promise.all([
      request(app).post("/api/webhooks/sslcommerz/ipn").type("form").send({
        tran_id: tranId,
        val_id: "VAL-OK-12345",
        status: "VALID",
      }),
      request(app)
        .post("/api/webhooks/sslcommerz/success")
        .type("form")
        .send({
          tran_id: tranId,
          val_id: "VAL-OK-12345",
          status: "VALID",
        }),
    ]);

    expect(ipnRes.status).toBe(200);
    expect(ipnRes.body.data.status).toBe("VALIDATED");
    expect(ipnRes.body.data.pnr).toMatch(/^RX-/);

    expect(successRedirectRes.status).toBe(303);
    expect(successRedirectRes.headers.location).toContain(
      `/bookings/${ipnRes.body.data.pnr}?payment=sslcommerz_success`
    );

    // Exactly 1 booking, hold cleared, seat BOOKED, payment PAID with bankTranId
    expect(fake.bookings).toHaveLength(1);
    expect(fake.seatHolds).toHaveLength(0);
    expect(fake.payments[0]?.status).toBe("PAID");
    expect(fake.payments[0]?.bankTranId).toBe("BANK-TXN-998877");
    expect(fake.payments[0]?.pendingCheckout).toBeUndefined();
    expect(fake.trips[0]?.seats[0]?.reservations[0]?.status).toBe("BOOKED");
    expect(fake.auditLogs).toHaveLength(1);

    // 3. Replaying IPN again is idempotent
    const replayRes = await request(app)
      .post("/api/webhooks/sslcommerz/ipn")
      .type("form")
      .send({
        tran_id: tranId,
        val_id: "VAL-OK-12345",
        status: "VALID",
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.alreadyFinalized).toBe(true);
    expect(replayRes.body.data.pnr).toBe(ipnRes.body.data.pnr);
    expect(fake.bookings).toHaveLength(1);
  });

  it("preserves active seat hold and redirects to /checkout on SSLCommerz fail & cancel callbacks", async () => {
    const trip = buildSampleTrip();
    const fake = createFakeSslDb([trip]);

    const mockFetch: FetchLike = async (url, init) => {
      if (url.toString().includes("/gwprocess/v4/api.php")) {
        const body = new URLSearchParams(String(init?.body ?? ""));
        const tranId = body.get("tran_id") ?? "TRAN";
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              status: "SUCCESS",
              GatewayPageURL: `https://sandbox.sslcommerz.com/EasyCheckOut/${tranId}`,
            };
          },
        };
      }
      throw new Error(`Unexpected URL: ${url.toString()}`);
    };

    const gateway = new SslCommerzGateway(
      { storeId: "testbox", storePassword: "qwerty", isLive: false },
      mockFetch
    );
    const app = createApp({ auth, db: fake.db, sslCommerzGateway: gateway });

    const jwt = await createVerifiedUserJwt(
      app,
      memDb,
      "ssl-fail@railexpress.bd"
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
      .post("/api/payments/sslcommerz/init")
      .set("Authorization", `Bearer ${jwt}`)
      .send({
        holdId: holdRes.body.data.hold.holdId,
        idempotencyKey: "idem-ssl-cancel-001",
        passengers: [
          {
            seatId: "KA-1B",
            name: "Rafiq Ahmed",
            age: 34,
            gender: "MALE",
            phone: "+8801911000003",
            email: "ssl-fail@railexpress.bd",
          },
        ],
      });
    expect(initRes.status).toBe(201);
    const tranId = initRes.body.data.tranId as string;

    const cancelRes = await request(app)
      .post("/api/webhooks/sslcommerz/cancel")
      .type("form")
      .send({ tran_id: tranId, status: "CANCELLED" });

    expect(cancelRes.status).toBe(303);
    expect(cancelRes.headers.location).toContain("/checkout?payment=cancelled");
    expect(fake.payments[0]?.status).toBe("FAILED");
    // Hold MUST be preserved so passenger can retry
    expect(fake.seatHolds).toHaveLength(1);
    expect(fake.bookings).toHaveLength(0);
  });

  it("refunds via SSLCommerz Refund API when bankTranId is provided", async () => {
    const mockFetch: FetchLike = async (url) => {
      const parsed = new URL(url.toString());
      expect(parsed.pathname).toContain("merchantTransIDvalidationAPI.php");
      expect(parsed.searchParams.get("bank_tran_id")).toBe("BANK-TXN-555");
      expect(parsed.searchParams.get("refund_amount")).toBe("893.00");
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            APIConnect: "DONE",
            status: "success",
            refund_ref_id: "SSL-REF-777",
          };
        },
      };
    };

    const gateway = new SslCommerzGateway(
      { storeId: "testbox", storePassword: "qwerty", isLive: false },
      mockFetch
    );

    const res = await gateway.refundPayment({
      providerTxnId: "RXSSL-123",
      bankTranId: "BANK-TXN-555",
      refundAmountBDT: 893,
      reason: "User cancellation (90% tier)",
    });

    expect(res.provider).toBe("SSLCOMMERZ");
    expect(res.status).toBe("REFUNDED");
    expect(res.refundTxnId).toBe("SSL-REF-777");
    expect(res.refundAmountBDT).toBe(893);
  });
});
