import type { Db } from "mongodb";
import type {
  AuditLogDoc,
  BookingDoc,
  PaymentDoc,
  SeatHoldDoc,
  StationDoc,
  TrainDoc,
  TripDoc,
  UserDoc,
} from "../types/db.js";

export const COLLECTION_NAMES = {
  users: "users",
  stations: "stations",
  trains: "trains",
  trips: "trips",
  seatHolds: "seat_holds",
  bookings: "bookings",
  payments: "payments",
  auditLogs: "audit_logs",
} as const;

export function getCollections(db: Db) {
  return {
    users: db.collection<UserDoc>(COLLECTION_NAMES.users),
    stations: db.collection<StationDoc>(COLLECTION_NAMES.stations),
    trains: db.collection<TrainDoc>(COLLECTION_NAMES.trains),
    trips: db.collection<TripDoc>(COLLECTION_NAMES.trips),
    seatHolds: db.collection<SeatHoldDoc>(COLLECTION_NAMES.seatHolds),
    bookings: db.collection<BookingDoc>(COLLECTION_NAMES.bookings),
    payments: db.collection<PaymentDoc>(COLLECTION_NAMES.payments),
    auditLogs: db.collection<AuditLogDoc>(COLLECTION_NAMES.auditLogs),
  };
}
