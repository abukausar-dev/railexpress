import type { Db } from "mongodb";
import { getCollections } from "./collections.js";

export async function ensureDatabaseIndexes(db: Db): Promise<void> {
  const cols = getCollections(db);

  await Promise.all([
    cols.users.createIndex({ email: 1 }, { unique: true }),
    cols.users.createIndex({ googleId: 1 }, { unique: true, sparse: true }),

    cols.stations.createIndex({ code: 1 }, { unique: true }),
    cols.stations.createIndex({ active: 1 }),

    cols.trains.createIndex({ trainNumber: 1 }, { unique: true }),
    cols.trains.createIndex({ active: 1 }),

    cols.trips.createIndex({ trainId: 1, journeyDate: 1 }, { unique: true }),
    cols.trips.createIndex({ journeyDate: 1, status: 1 }),
    cols.trips.createIndex({ "stops.stationCode": 1, journeyDate: 1 }),

    cols.seatHolds.createIndex({ userId: 1 }, { unique: true }),
    cols.seatHolds.createIndex({ holdId: 1 }, { unique: true }),
    cols.seatHolds.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),

    cols.bookings.createIndex({ pnr: 1 }, { unique: true }),
    cols.bookings.createIndex({ userId: 1, createdAt: -1 }),
    cols.bookings.createIndex({ tripId: 1, status: 1 }),

    cols.payments.createIndex({ idempotencyKey: 1 }, { unique: true }),
    cols.payments.createIndex({ bookingId: 1 }),
    cols.payments.createIndex({ holdId: 1 }),

    cols.auditLogs.createIndex({ createdAt: -1 }),
    cols.auditLogs.createIndex({ resourceType: 1, resourceId: 1 }),
  ]);
}
