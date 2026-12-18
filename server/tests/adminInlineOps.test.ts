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
  TripDoc,
} from "../src/types/db.js";

function createFakeAdminInlineDb(
  initialTrips: TripDoc[],
  initialBookings: BookingDoc[],
  initialPayments: PaymentDoc[],
  initialUsers: Array<{
    _id: ObjectId;
    name: string;
    email: string;
    role: string;
    emailVerified: boolean;
    createdAt: Date;
  }>
) {
  const trips = initialTrips;
  const bookings = initialBookings;
  const payments = initialPayments;
  const users = initialUsers;
  const auditLogs: AuditLogDoc[] = [];

  const db = {
    collection(name: string) {
      if (name === "trips") {
        return {
          async updateOne(
            filter: { _id?: ObjectId },
            update: {
              $pull?: Record<string, { bookingId?: ObjectId; status?: string }>;
            }
          ) {
            const trip = trips.find(
              (t) => !filter._id || t._id?.equals(filter._id)
            );
            if (!trip) return { modifiedCount: 0 };
            const pullSpec = update.$pull?.["seats.$[].reservations"];
            if (pullSpec?.bookingId) {
              for (const seat of trip.seats) {
                seat.reservations = seat.reservations.filter(
                  (r) => !r.bookingId?.equals(pullSpec.bookingId!)
                );
              }
            }
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "bookings") {
        return {
          async findOne(filter: { pnr?: string }) {
            return bookings.find((b) => b.pnr === filter.pnr) ?? null;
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
          async findOne(filter: { bookingId?: ObjectId; status?: string }) {
            return (
              payments.find(
                (p) =>
                  (!filter.bookingId || p.bookingId?.equals(filter.bookingId)) &&
                  (!filter.status || p.status === filter.status)
              ) ?? null
            );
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

      if (name === "user") {
        return {
          find() {
            return {
              sort() {
                return {
                  limit() {
                    return {
                      async toArray() {
                        return [...users];
                      },
                    };
                  },
                };
              },
            };
          },
          async findOne(filter: {
            $or?: Array<{ _id?: ObjectId; id?: string }>;
            id?: string;
          }) {
            return (
              users.find((u) => {
                if (filter.id && u._id.toHexString() === filter.id) return true;
                if (filter.$or) {
                  return filter.$or.some(
                    (c) =>
                      (c._id && u._id.equals(c._id)) ||
                      (c.id && u._id.toHexString() === c.id)
                  );
                }
                return false;
              }) ?? null
            );
          },
          async updateOne(
            filter: {
              $or?: Array<{ _id?: ObjectId; id?: string }>;
              id?: string;
            },
            update: { $set?: { role?: string } }
          ) {
            const u = users.find((item) => {
              if (filter.id && item._id.toHexString() === filter.id) return true;
              if (filter.$or) {
                return filter.$or.some(
                  (c) =>
                    (c._id && item._id.equals(c._id)) ||
                    (c.id && item._id.toHexString() === c.id)
                );
              }
              return false;
            });
            if (!u) return { modifiedCount: 0 };
            if (update.$set?.role) u.role = update.$set.role;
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

  return { db, trips, bookings, payments, users, auditLogs };
}

function extractLastVerifyToken(): string {
  const last = getSentDevEmails().at(-1);
  if (!last) throw new Error("Expected dev email");
  const match = last.text.match(/token=([^\s&]+)/);
  if (!match?.[1]) throw new Error("Missing token");
  return decodeURIComponent(match[1]);
}

async function createUserJwt(
  app: ReturnType<typeof createApp>,
  memDb: MemoryDB,
  email: string,
  role: "USER" | "ADMIN"
): Promise<{ jwt: string; userId: string }> {
  const agent = request.agent(app);
  await agent.post("/api/auth/sign-up/email").send({
    name: email.split("@")[0] ?? "User",
    email,
    password: "Password123!",
  });
  await agent.get(
    `/api/auth/verify-email?token=${encodeURIComponent(extractLastVerifyToken())}`
  );
  const users = memDb.user as Array<{ id: string; email: string; role: string }>;
  const sessions = memDb.session as Array<{ userId: string }>;
  const accounts = memDb.account as Array<{ userId: string }>;
  const row = users.find((u) => u.email === email);
  const hexId = new ObjectId().toHexString();
  if (row) {
    const oldId = row.id;
    row.id = hexId;
    row.role = role;
    for (const s of sessions) {
      if (s.userId === oldId) s.userId = hexId;
    }
    for (const a of accounts) {
      if (a.userId === oldId) a.userId = hexId;
    }
  }
  const tokenRes = await agent.get("/api/auth/token");
  return { jwt: tokenRes.body.token as string, userId: hexId };
}

describe("Admin Inline Operations: Individual PNR Cancel & User Role Management", () => {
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

  it("enforces ADMIN RBAC, cancels an individual PNR with 100% refund, and manages user roles with self-demotion guard", async () => {
    const now = new Date();
    const tripId = new ObjectId();
    const bookingId = new ObjectId();
    const passengerId = new ObjectId();

    const trip: TripDoc = {
      _id: tripId,
      trainId: new ObjectId(),
      trainNumber: "701",
      trainName: "Suborna Express",
      journeyDate: "2026-12-22",
      departureAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      status: "SCHEDULED",
      stops: [],
      ratePerKm: {
        AC_BERTH: 4.5,
        AC_CHAIR: 3.1,
        FIRST_CHAIR: 2.6,
        SHOVAN_CHAIR: 1.5,
      },
      seats: [
        {
          seatId: "KA-01",
          coachCode: "KA",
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
              userId: passengerId,
              bookingId,
            },
          ],
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const booking: BookingDoc = {
      _id: bookingId,
      pnr: "RX-261222-ADMIN1",
      userId: passengerId,
      tripId,
      trainId: trip.trainId,
      trainNumber: "701",
      trainName: "Suborna Express",
      fromStopIndex: 0,
      toStopIndex: 1,
      fromStationCode: "DAC",
      fromStationName: "Dhaka",
      toStationCode: "CGP",
      toStationName: "Chattogram",
      boardingDepartureAt: trip.departureAt,
      alightingArrivalAt: new Date(trip.departureAt.getTime() + 5 * 3600_000),
      seatIds: ["KA-01"],
      passengers: [
        {
          seatId: "KA-01",
          name: "Passenger A",
          age: 28,
          gender: "MALE",
          phone: "+8801711111111",
          email: "p@railexpress.bd",
        },
      ],
      totalAmountBDT: 990,
      refundAmountBDT: 0,
      status: "CONFIRMED",
      createdAt: now,
      updatedAt: now,
    };

    const payment: PaymentDoc = {
      _id: new ObjectId(),
      idempotencyKey: "idem-admin-inline-1",
      holdId: "hold-1",
      bookingId,
      userId: passengerId,
      provider: "SIMULATED",
      providerTxnId: "SIM-TXN-1",
      amountBDT: 990,
      refundAmountBDT: 0,
      status: "PAID",
      createdAt: now,
      updatedAt: now,
    };

    const dbUsers = [
      {
        _id: passengerId,
        name: "Regular Passenger",
        email: "regular@railexpress.bd",
        role: "USER",
        emailVerified: true,
        createdAt: now,
      },
    ];

    const fake = createFakeAdminInlineDb([trip], [booking], [payment], dbUsers);
    const app = createApp({ auth, db: fake.db });

    const regular = await createUserJwt(
      app,
      memDb,
      "user-inline@railexpress.bd",
      "USER"
    );
    const admin = await createUserJwt(
      app,
      memDb,
      "admin-inline@railexpress.bd",
      "ADMIN"
    );

    // 1. Non-admin gets 403
    const forbidden = await request(app)
      .post("/api/admin/bookings/RX-261222-ADMIN1/cancel")
      .set("Authorization", `Bearer ${regular.jwt}`)
      .send({});
    expect(forbidden.status).toBe(403);

    // 2. Admin cancels individual PNR -> 100% refund + seat freed + audit log
    const cancelRes = await request(app)
      .post("/api/admin/bookings/RX-261222-ADMIN1/cancel")
      .set("Authorization", `Bearer ${admin.jwt}`)
      .send({ reason: "Operational override" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.refundAmountBDT).toBe(990);
    expect(cancelRes.body.data.booking.status).toBe("CANCELLED_BY_ADMIN");
    expect(fake.trips[0]?.seats[0]?.reservations).toHaveLength(0);
    expect(fake.payments[0]?.status).toBe("REFUNDED");

    // 3. Double cancel returns 409
    const doubleRes = await request(app)
      .post("/api/admin/bookings/RX-261222-ADMIN1/cancel")
      .set("Authorization", `Bearer ${admin.jwt}`)
      .send({});
    expect(doubleRes.status).toBe(409);

    // 4. List users & promote passenger -> ADMIN
    const listRes = await request(app)
      .get("/api/admin/users")
      .set("Authorization", `Bearer ${admin.jwt}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.users).toHaveLength(1);

    const promoteRes = await request(app)
      .patch(`/api/admin/users/${passengerId.toHexString()}/role`)
      .set("Authorization", `Bearer ${admin.jwt}`)
      .send({ role: "ADMIN" });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.user.role).toBe("ADMIN");

    // 5. Self-demotion blocked with 400
    const selfDemote = await request(app)
      .patch(`/api/admin/users/${admin.userId}/role`)
      .set("Authorization", `Bearer ${admin.jwt}`)
      .send({ role: "USER" });
    expect(selfDemote.status).toBe(400);
    expect(selfDemote.body.error.code).toBe("SELF_DEMOTION_FORBIDDEN");

    const actions = fake.auditLogs.map((l) => l.action);
    expect(actions).toContain("ADMIN_BOOKING_CANCELLED");
    expect(actions).toContain("ADMIN_USER_ROLE_UPDATED");
  });
});
