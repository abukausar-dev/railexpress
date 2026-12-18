import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { ObjectId, type Db } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { DEMO_USERS, seedDemoUsers } from "../src/db/seedUsers.js";
import { generateCoachSeats, segmentsOverlap } from "../src/utils/segments.js";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  StationDoc,
  TrainDoc,
  TripDoc,
} from "../src/types/db.js";

function createFakeAdminDb(initial: {
  stations?: StationDoc[];
  trains?: TrainDoc[];
  trips?: TripDoc[];
} = {}) {
  const stations: StationDoc[] = [...(initial.stations ?? [])];
  const trains: TrainDoc[] = [...(initial.trains ?? [])];
  const trips: TripDoc[] = (initial.trips ?? []).map((t) => ({
    ...t,
    seats: t.seats.map((s) => ({ ...s, reservations: [...s.reservations] })),
  }));
  const seatHolds: SeatHoldDoc[] = [];
  const bookings: BookingDoc[] = [];
  const payments: PaymentDoc[] = [];
  const auditLogs: AuditLogDoc[] = [];

  function wrapCursor<T extends Record<string, unknown>>(items: T[]) {
    let working = [...items];
    const cursor = {
      sort(spec: Record<string, 1 | -1>) {
        const entries = Object.entries(spec);
        working.sort((a, b) => {
          for (const [key, dir] of entries) {
            const va = a[key];
            const vb = b[key];
            const na = va instanceof Date ? va.getTime() : String(va ?? "");
            const nb = vb instanceof Date ? vb.getTime() : String(vb ?? "");
            if (na < nb) return dir === 1 ? -1 : 1;
            if (na > nb) return dir === 1 ? 1 : -1;
          }
          return 0;
        });
        return cursor;
      },
      limit(n: number) {
        working = working.slice(0, n);
        return cursor;
      },
      async toArray() {
        return working;
      },
    };
    return cursor;
  }

  function matchFilter(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
    for (const [key, cond] of Object.entries(filter)) {
      const val = doc[key];
      if (cond instanceof ObjectId) {
        if (!(val instanceof ObjectId) || !val.equals(cond)) return false;
      } else if (typeof cond === "object" && cond !== null) {
        const c = cond as Record<string, unknown>;
        if ("$in" in c && Array.isArray(c.$in)) {
          const matched = c.$in.some((item) =>
            item instanceof ObjectId && val instanceof ObjectId
              ? item.equals(val)
              : item === val,
          );
          if (!matched) return false;
        }
        if ("$gt" in c && c.$gt instanceof Date) {
          if (!(val instanceof Date) || val.getTime() <= c.$gt.getTime()) return false;
        }
        if ("$lte" in c && c.$lte instanceof Date) {
          if (!(val instanceof Date) || val.getTime() > c.$lte.getTime()) return false;
        }
        if ("$regex" in c && typeof c.$regex === "string") {
          const flags = typeof c.$options === "string" ? c.$options : "";
          const re = new RegExp(c.$regex, flags);
          if (!re.test(String(val ?? ""))) return false;
        }
      } else if (val !== cond) {
        return false;
      }
    }
    return true;
  }

  const db = {
    collection(name: string) {
      if (name === "users") {
        return {};
      }
      if (name === "stations") {
        return {
          find(filter: Record<string, unknown> = {}) {
            return wrapCursor(stations.filter((s) => matchFilter(s as unknown as Record<string, unknown>, filter)));
          },
          async insertOne(doc: StationDoc) {
            if (stations.some((s) => s.code === doc.code)) {
              const err = new Error("Duplicate code") as Error & { code: number };
              err.code = 11000;
              throw err;
            }
            const _id = doc._id ?? new ObjectId();
            stations.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async findOneAndUpdate(
            filter: { _id: ObjectId },
            update: { $set: Partial<StationDoc> },
          ) {
            const idx = stations.findIndex((s) => s._id?.equals(filter._id));
            if (idx === -1) return null;
            stations[idx] = { ...stations[idx]!, ...update.$set };
            return stations[idx]!;
          },
        };
      }

      if (name === "trains") {
        return {
          find(filter: Record<string, unknown> = {}) {
            return wrapCursor(trains.filter((t) => matchFilter(t as unknown as Record<string, unknown>, filter)));
          },
          async insertOne(doc: TrainDoc) {
            if (trains.some((t) => t.trainNumber === doc.trainNumber)) {
              const err = new Error("Duplicate trainNumber") as Error & { code: number };
              err.code = 11000;
              throw err;
            }
            const _id = doc._id ?? new ObjectId();
            trains.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async findOneAndUpdate(
            filter: { _id: ObjectId },
            update: { $set: Partial<TrainDoc> },
          ) {
            const idx = trains.findIndex((t) => t._id?.equals(filter._id));
            if (idx === -1) return null;
            trains[idx] = { ...trains[idx]!, ...update.$set };
            return trains[idx]!;
          },
        };
      }

      if (name === "trips") {
        return {
          find(filter: Record<string, unknown> = {}) {
            return wrapCursor(trips.filter((t) => matchFilter(t as unknown as Record<string, unknown>, filter)));
          },
          async findOne(filter: Record<string, unknown>) {
            return trips.find((t) => matchFilter(t as unknown as Record<string, unknown>, filter)) ?? null;
          },
          async updateOne(
            filter: Record<string, unknown>,
            update: {
              $setOnInsert?: Omit<TripDoc, "_id">;
              $set?: Record<string, unknown>;
              $pull?: Record<string, Record<string, unknown>>;
            },
            options?: {
              upsert?: boolean;
              arrayFilters?: Array<Record<string, unknown>>;
            },
          ) {
            const existing = trips.find((t) =>
              matchFilter(t as unknown as Record<string, unknown>, filter),
            );
            if (!existing) {
              if (options?.upsert && update.$setOnInsert) {
                const _id = new ObjectId();
                trips.push({
                  _id,
                  ...update.$setOnInsert,
                  seats: update.$setOnInsert.seats.map((s) => ({
                    ...s,
                    reservations: [...s.reservations],
                  })),
                });
                return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: _id };
              }
              return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0, upsertedId: null };
            }

            let modifiedCount = 0;
            const $set = update.$set;
            if ($set) {
              if (typeof $set.status === "string") {
                existing.status = $set.status as TripDoc["status"];
                modifiedCount = 1;
              }
              if (Array.isArray($set["seats.$[].reservations"])) {
                for (const seat of existing.seats) {
                  seat.reservations = [];
                }
                modifiedCount = 1;
              }
              if (typeof $set["seats.$[target].blocked"] === "boolean") {
                const seatFilter = options?.arrayFilters?.[0]?.["target.seatId"] as
                  | { $in?: string[] }
                  | undefined;
                const targets = new Set(seatFilter?.$in ?? []);
                for (const seat of existing.seats) {
                  if (targets.has(seat.seatId)) {
                    seat.blocked = $set["seats.$[target].blocked"] as boolean;
                    modifiedCount += 1;
                  }
                }
              }
              if (typeof $set["seats.$[seat].reservations.$[res].status"] === "string") {
                const seatFilter = options?.arrayFilters?.[0]?.["seat.seatId"] as
                  | { $in?: string[] }
                  | undefined;
                const holdId = options?.arrayFilters?.[1]?.["res.holdId"] as string | undefined;
                const targets = new Set(seatFilter?.$in ?? []);
                for (const seat of existing.seats) {
                  if (!targets.has(seat.seatId)) continue;
                  for (const res of seat.reservations) {
                    if (holdId && res.holdId === holdId) {
                      res.status = "BOOKED";
                      res.bookingId = $set["seats.$[seat].reservations.$[res].bookingId"] as ObjectId;
                      delete res.holdId;
                      delete res.expiresAt;
                    }
                  }
                }
                modifiedCount = 1;
              }
              if ($set.updatedAt instanceof Date) {
                existing.updatedAt = $set.updatedAt;
              }
            }

            const pullSpec = update.$pull?.["seats.$[].reservations"];
            if (pullSpec) {
              for (const seat of existing.seats) {
                seat.reservations = seat.reservations.filter((r) => {
                  if (pullSpec.holdId && r.holdId === pullSpec.holdId) return false;
                  return true;
                });
              }
              modifiedCount = 1;
            }

            return { matchedCount: 1, modifiedCount, upsertedCount: 0, upsertedId: null };
          },
          async findOneAndUpdate(
            filter: { _id: ObjectId; status: string; $and?: unknown[] },
            update: { $push?: Record<string, unknown>; $set?: { updatedAt?: Date } },
            options?: { arrayFilters?: Array<Record<string, unknown>> },
          ) {
            const trip = trips.find((t) => t._id?.equals(filter._id) && t.status === filter.status);
            if (!trip) return null;

            const seatFilter = options?.arrayFilters?.[0]?.["targetSeat.seatId"] as
              | { $in?: string[] }
              | undefined;
            const targetSeatIds = seatFilter?.$in ?? [];

            const pushRes = update.$push?.["seats.$[targetSeat].reservations"] as
              | { fromStopIndex: number; toStopIndex: number }
              | undefined;

            if (pushRes) {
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
            }
            return trip;
          },
        };
      }

      if (name === "seat_holds") {
        return {
          async countDocuments(filter: Record<string, unknown> = {}) {
            return seatHolds.filter((h) => matchFilter(h as unknown as Record<string, unknown>, filter)).length;
          },
          async findOne(filter: Record<string, unknown>) {
            return seatHolds.find((h) => matchFilter(h as unknown as Record<string, unknown>, filter)) ?? null;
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
          async deleteOne(filter: Record<string, unknown>) {
            const idx = seatHolds.findIndex((h) =>
              matchFilter(h as unknown as Record<string, unknown>, filter),
            );
            if (idx === -1) return { deletedCount: 0 };
            seatHolds.splice(idx, 1);
            return { deletedCount: 1 };
          },
          async deleteMany(filter: Record<string, unknown>) {
            let deletedCount = 0;
            for (let i = seatHolds.length - 1; i >= 0; i -= 1) {
              if (matchFilter(seatHolds[i] as unknown as Record<string, unknown>, filter)) {
                seatHolds.splice(i, 1);
                deletedCount += 1;
              }
            }
            return { deletedCount };
          },
        };
      }

      if (name === "bookings") {
        return {
          find(filter: Record<string, unknown> = {}) {
            return wrapCursor(
              bookings.filter((b) => matchFilter(b as unknown as Record<string, unknown>, filter)),
            );
          },
          async findOne(filter: Record<string, unknown>) {
            return (
              bookings.find((b) => matchFilter(b as unknown as Record<string, unknown>, filter)) ?? null
            );
          },
          async insertOne(doc: BookingDoc) {
            const _id = doc._id ?? new ObjectId();
            bookings.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async updateOne(
            filter: { _id: ObjectId },
            update: { $set: Partial<BookingDoc> },
          ) {
            const idx = bookings.findIndex((b) => b._id?.equals(filter._id));
            if (idx === -1) return { modifiedCount: 0 };
            bookings[idx] = { ...bookings[idx]!, ...update.$set };
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "payments") {
        return {
          find(filter: Record<string, unknown> = {}) {
            return wrapCursor(
              payments.filter((p) => matchFilter(p as unknown as Record<string, unknown>, filter)),
            );
          },
          async findOne(filter: Record<string, unknown>) {
            return (
              payments.find((p) => matchFilter(p as unknown as Record<string, unknown>, filter)) ?? null
            );
          },
          async insertOne(doc: PaymentDoc) {
            const _id = doc._id ?? new ObjectId();
            payments.push({ ...doc, _id });
            return { insertedId: _id };
          },
          async updateOne(
            filter: { _id: ObjectId },
            update: { $set: Partial<PaymentDoc> },
          ) {
            const idx = payments.findIndex((p) => p._id?.equals(filter._id));
            if (idx === -1) return { modifiedCount: 0 };
            payments[idx] = { ...payments[idx]!, ...update.$set };
            return { modifiedCount: 1 };
          },
        };
      }

      if (name === "audit_logs") {
        return {
          find(filter: Record<string, unknown> = {}) {
            return wrapCursor(
              auditLogs.filter((l) => matchFilter(l as unknown as Record<string, unknown>, filter)),
            );
          },
          async insertOne(doc: AuditLogDoc) {
            const _id = new ObjectId();
            auditLogs.push({ ...doc, _id });
            return { insertedId: _id };
          },
        };
      }

      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  return {
    db: db as unknown as Db,
    stations,
    trains,
    trips,
    seatHolds,
    bookings,
    payments,
    auditLogs,
  };
}

describe("TSK-0601 & TSK-0602: Admin Catalog, Trip Generator, Seat Blocking, Trip Cancel & Analytics API", () => {
  let memoryDb: MemoryDB;
  let auth: RailExpressAuth;
  let adminJwt = "";
  let passengerJwt = "";
  let passenger2Jwt = "";

  async function signInAsJwt(
    app: ReturnType<typeof createApp>,
    email: string,
    password: string,
  ): Promise<string> {
    const agent = request.agent(app);
    const signInRes = await agent
      .post("/api/auth/sign-in/email")
      .send({ email, password });
    expect(signInRes.status).toBe(200);
    const tokenRes = await agent.get("/api/auth/token");
    expect(tokenRes.status).toBe(200);
    return tokenRes.body.token as string;
  }

  beforeEach(async () => {
    memoryDb = { user: [], session: [], account: [], verification: [], jwks: [] };
    auth = createAuth(memoryAdapter(memoryDb));
    await seedDemoUsers(auth);

    const bootstrapApp = createApp({ auth });
    const adminSeed = DEMO_USERS.find((u) => u.role === "ADMIN")!;
    const passengerSeed = DEMO_USERS.find((u) => u.role === "USER")!;

    const p2SignUp = await request(bootstrapApp)
      .post("/api/auth/sign-up/email")
      .send({
        name: "Nadia Rahman",
        email: "nadia.admin.test@example.com",
        password: "Password123!",
      });
    const p2Id = p2SignUp.body.user.id as string;

    const users = memoryDb.user as Array<{ id: string; emailVerified?: boolean }>;
    const accounts = memoryDb.account as Array<{ userId: string; accountId?: string }>;
    const sessions = memoryDb.session as Array<{ userId: string }>;
    for (const u of users) {
      const oldId = u.id;
      const hexId = new ObjectId().toHexString();
      u.id = hexId;
      if (oldId === p2Id) u.emailVerified = true;
      for (const acc of accounts) {
        if (acc.userId === oldId) acc.userId = hexId;
        if (acc.accountId === oldId) acc.accountId = hexId;
      }
      for (const sess of sessions) {
        if (sess.userId === oldId) sess.userId = hexId;
      }
    }

    adminJwt = await signInAsJwt(bootstrapApp, adminSeed.email, adminSeed.password);
    passengerJwt = await signInAsJwt(
      bootstrapApp,
      passengerSeed.email,
      passengerSeed.password,
    );
    passenger2Jwt = await signInAsJwt(
      bootstrapApp,
      "nadia.admin.test@example.com",
      "Password123!",
    );
  });

  it("enforces 401/403 RBAC, manages stations & trains, generates trips idempotently, and blocks/unblocks seats", async () => {
    const fake = createFakeAdminDb();
    const app = createApp({ auth, db: fake.db });

    // Guest 401 & regular passenger 403
    const guestRes = await request(app).get("/api/admin/analytics");
    expect(guestRes.status).toBe(401);

    const userRes = await request(app)
      .get("/api/admin/stations")
      .set("Authorization", `Bearer ${passengerJwt}`);
    expect(userRes.status).toBe(403);

    // Admin creates 2 stations
    const dacRes = await request(app)
      .post("/api/admin/stations")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ code: "DAC", name: "Dhaka Kamalapur", city: "Dhaka", division: "Dhaka" });
    expect(dacRes.status).toBe(201);

    const cgpRes = await request(app)
      .post("/api/admin/stations")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ code: "CGP", name: "Chattogram", city: "Chattogram", division: "Chattogram" });
    expect(cgpRes.status).toBe(201);

    // Duplicate station code rejected
    const dupRes = await request(app)
      .post("/api/admin/stations")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ code: "DAC", name: "Duplicate", city: "Dhaka", division: "Dhaka" });
    expect(dupRes.status).toBe(409);

    // Admin creates a train running daily
    const trainRes = await request(app)
      .post("/api/admin/trains")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({
        trainNumber: "799",
        name: "Padma Special",
        runningDays: [0, 1, 2, 3, 4, 5, 6],
        departureTimeHHMM: "09:30",
        stops: [
          { stationCode: "DAC", arrivalOffsetMin: 0, departureOffsetMin: 0, distanceKm: 0 },
          { stationCode: "CGP", arrivalOffsetMin: 300, departureOffsetMin: 300, distanceKm: 320 },
        ],
        coaches: [
          { coachCode: "KHA", seatClass: "AC_CHAIR", rows: 2, cols: 4 },
        ],
        ratePerKm: { AC_BERTH: 4.2, AC_CHAIR: 2.5, FIRST_CHAIR: 1.9, SHOVAN_CHAIR: 1.2 },
      });
    expect(trainRes.status).toBe(201);
    expect(trainRes.body.data.train.coaches[0].totalSeats).toBe(8);

    // Generate trips across a 2-day future range -> createdCount = 2
    const futureStart = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const futureEnd = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const gen1 = await request(app)
      .post("/api/admin/trips/generate")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ startDate: futureStart, endDate: futureEnd });
    expect(gen1.status).toBe(200);
    expect(gen1.body.data.createdCount).toBe(2);
    expect(gen1.body.data.skippedCount).toBe(0);

    // Re-running generation skips existing trips idempotently
    const gen2 = await request(app)
      .post("/api/admin/trips/generate")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ startDate: futureStart, endDate: futureEnd });
    expect(gen2.status).toBe(200);
    expect(gen2.body.data.createdCount).toBe(0);
    expect(gen2.body.data.skippedCount).toBe(2);

    const tripId = gen1.body.data.createdTripIds[0] as string;

    // Admin maintenance-blocks seat KHA-01
    const blockRes = await request(app)
      .patch(`/api/admin/trips/${tripId}/seats/block`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ seatIds: ["KHA-01"], blocked: true });
    expect(blockRes.status).toBe(200);

    // Passenger cannot hold a blocked seat
    const holdBlocked = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${passengerJwt}`)
      .send({ tripId, fromStopIndex: 0, toStopIndex: 1, seatIds: ["KHA-01"] });
    expect(holdBlocked.status).toBe(409);

    // Admin unblocks KHA-01 -> passenger can now hold it
    const unblockRes = await request(app)
      .patch(`/api/admin/trips/${tripId}/seats/block`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ seatIds: ["KHA-01"], blocked: false });
    expect(unblockRes.status).toBe(200);

    const holdOk = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${passengerJwt}`)
      .send({ tripId, fromStopIndex: 0, toStopIndex: 1, seatIds: ["KHA-01"] });
    expect(holdOk.status).toBe(201);

    // Audit logs recorded every admin action
    const logsRes = await request(app)
      .get("/api/admin/audit-logs")
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(logsRes.status).toBe(200);
    const actions = (logsRes.body.data.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toContain("STATION_CREATED");
    expect(actions).toContain("TRAIN_CREATED");
    expect(actions).toContain("TRIPS_GENERATED");
    expect(actions).toContain("SEATS_BLOCKED");
    expect(actions).toContain("SEATS_UNBLOCKED");
  });

  it("cancels an entire trip with 100% refunds, clears holds, prevents blocking booked seats, and reports analytics", async () => {
    const trainId = new ObjectId();
    const tripId = new ObjectId();
    const departureAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const journeyDate = departureAt.toISOString().slice(0, 10);

    const fake = createFakeAdminDb({
      trips: [
        {
          _id: tripId,
          trainId,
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
              stationCode: "CGP",
              stationName: "Chattogram",
              arrivalOffsetMin: 300,
              departureOffsetMin: 300,
              distanceKm: 320,
            },
          ],
          ratePerKm: { AC_BERTH: 4.2, AC_CHAIR: 2.5, FIRST_CHAIR: 1.9, SHOVAN_CHAIR: 1.2 },
          seats: generateCoachSeats("KHA", 2, 4).map((s) => ({
            ...s,
            coachCode: "KHA",
            seatClass: "AC_CHAIR" as const,
            blocked: false,
            reservations: [],
          })),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    });
    const app = createApp({ auth, db: fake.db });

    // Passenger 1 books KHA-01
    const hold1 = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${passengerJwt}`)
      .send({
        tripId: tripId.toHexString(),
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-01"],
      });
    expect(hold1.status).toBe(201);

    const checkout1 = await request(app)
      .post("/api/bookings/checkout")
      .set("Authorization", `Bearer ${passengerJwt}`)
      .send({
        holdId: hold1.body.data.hold.holdId,
        idempotencyKey: "admin-cancel-test-idem-1",
        simulatedOutcome: "SUCCESS",
        methodHint: "SIMULATED_CARD",
        passengers: [
          {
            seatId: "KHA-01",
            name: "Tariqul Islam",
            age: 29,
            gender: "MALE",
            phone: "+8801711223344",
            email: "tariq@example.com",
          },
        ],
      });
    expect(checkout1.status).toBe(201);
    const totalPaid = checkout1.body.data.booking.totalAmountBDT as number;

    // Attempting to maintenance-block a BOOKED seat fails cleanly (409)
    const blockBooked = await request(app)
      .patch(`/api/admin/trips/${tripId.toHexString()}/seats/block`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ seatIds: ["KHA-01"], blocked: true });
    expect(blockBooked.status).toBe(409);

    // Passenger 2 creates an active hold on KHA-02
    const hold2 = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${passenger2Jwt}`)
      .send({
        tripId: tripId.toHexString(),
        fromStopIndex: 0,
        toStopIndex: 1,
        seatIds: ["KHA-02"],
      });
    expect(hold2.status).toBe(201);

    // Analytics before cancel shows gross revenue & active hold
    const analyticsBefore = await request(app)
      .get("/api/admin/analytics")
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(analyticsBefore.status).toBe(200);
    expect(analyticsBefore.body.data.analytics.grossRevenueBDT).toBe(totalPaid);
    expect(analyticsBefore.body.data.analytics.netRevenueBDT).toBe(totalPaid);
    expect(analyticsBefore.body.data.analytics.activeHoldsCount).toBe(1);

    // Admin cancels the entire trip -> 100% refund + hold cleared + trip CANCELLED
    const cancelRes = await request(app)
      .post(`/api/admin/trips/${tripId.toHexString()}/cancel`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ reason: "Signal maintenance corridor shutdown" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe("CANCELLED");
    expect(cancelRes.body.data.cancelledBookingCount).toBe(1);
    expect(cancelRes.body.data.totalRefundedBDT).toBe(totalPaid);
    expect(cancelRes.body.data.clearedHoldCount).toBe(1);

    // Double cancel is rejected (409)
    const cancelAgain = await request(app)
      .post(`/api/admin/trips/${tripId.toHexString()}/cancel`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({});
    expect(cancelAgain.status).toBe(409);

    // Admin bookings filter shows CANCELLED_BY_ADMIN with 100% refundAmountBDT
    const adminBookings = await request(app)
      .get("/api/admin/bookings?status=CANCELLED_BY_ADMIN")
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(adminBookings.status).toBe(200);
    expect(adminBookings.body.data.bookings).toHaveLength(1);
    expect(adminBookings.body.data.bookings[0].refundAmountBDT).toBe(totalPaid);

    // Analytics after cancel reflects 100% refund & 0 net revenue
    const analyticsAfter = await request(app)
      .get("/api/admin/analytics")
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(analyticsAfter.body.data.analytics.totalRefundedBDT).toBe(totalPaid);
    expect(analyticsAfter.body.data.analytics.netRevenueBDT).toBe(0);
    expect(analyticsAfter.body.data.analytics.bookingsByStatus.CANCELLED_BY_ADMIN).toBe(1);
    expect(analyticsAfter.body.data.analytics.tripsByStatus.CANCELLED).toBe(1);
  });
});
