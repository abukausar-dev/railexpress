import type { ClientSession, Db, MongoClient } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  AdminAnalyticsDto,
  AdminAuditLogsQueryInput,
  AdminBookingsQueryInput,
  AdminCancelTripResponseDto,
  AuditLogDto,
  BlockSeatsResultDto,
} from "../types/admin.js";
import type { BookingDto } from "../types/booking.js";
import { parseObjectId } from "../utils/objectId.js";
import { isReservationActive } from "../utils/segments.js";
import { recordAuditLog } from "./auditService.js";
import { formatBookingDto } from "./bookingService.js";
import type { PaymentGateway } from "./payment/PaymentGateway.js";
import { simulatedPaymentGateway } from "./payment/SimulatedPaymentGateway.js";
import { createSslCommerzGatewayFromEnv } from "./payment/SslCommerzGateway.js";
import { createStripeGatewayFromEnv } from "./payment/StripeGateway.js";
import { sendBookingCancelledEmail } from "./mailer.js";

export async function toggleTripSeatBlocks(
  db: Db,
  actorIdRaw: string,
  tripIdRaw: string,
  seatIds: string[],
  blocked: boolean,
  now: Date = new Date(),
): Promise<BlockSeatsResultDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const tripId = parseObjectId(tripIdRaw, "tripId");
  const cols = getCollections(db);

  const uniqueSeatIds = [...new Set(seatIds)];
  const trip = await cols.trips.findOne({ _id: tripId });
  if (!trip) {
    throw new AppError(404, "NOT_FOUND", "Trip not found.");
  }
  if (trip.status !== "SCHEDULED") {
    throw new AppError(
      409,
      "TRIP_CANCELLED",
      "Cannot modify maintenance seat blocks on a cancelled trip.",
    );
  }

  const seatMap = new Map(trip.seats.map((s) => [s.seatId, s]));
  for (const seatId of uniqueSeatIds) {
    const seat = seatMap.get(seatId);
    if (!seat) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Seat ${seatId} does not exist on this trip.`,
      );
    }
    if (blocked && seat.reservations.some((r) => isReservationActive(r, now))) {
      throw new AppError(
        409,
        "SEAT_HAS_ACTIVE_BOOKING",
        `Seat ${seatId} already has an active reservation or hold and cannot be maintenance-blocked.`,
      );
    }
  }

  const updateRes = await cols.trips.updateOne(
    { _id: tripId },
    {
      $set: {
        "seats.$[target].blocked": blocked,
        updatedAt: now,
      },
    },
    {
      arrayFilters: [{ "target.seatId": { $in: uniqueSeatIds } }],
    },
  );

  await recordAuditLog(db, {
    actorId,
    actorRole: "ADMIN",
    action: blocked ? "SEATS_BLOCKED" : "SEATS_UNBLOCKED",
    resourceType: "TRIP",
    resourceId: tripId.toHexString(),
    metadata: { seatIds: uniqueSeatIds, blocked },
    createdAt: now,
  });

  return {
    tripId: tripId.toHexString(),
    seatIds: uniqueSeatIds,
    blocked,
    modifiedCount: updateRes.modifiedCount,
  };
}

export async function cancelTripByAdmin(
  db: Db,
  actorIdRaw: string,
  tripIdRaw: string,
  options: {
    reason?: string;
    mongoClient?: MongoClient;
    gateway?: PaymentGateway;
    now?: Date;
  } = {},
): Promise<AdminCancelTripResponseDto> {
  const actorId = parseObjectId(actorIdRaw, "actorId");
  const tripId = parseObjectId(tripIdRaw, "tripId");
  const now = options.now ?? new Date();
  const cols = getCollections(db);

  const trip = await cols.trips.findOne({ _id: tripId });
  if (!trip) {
    throw new AppError(404, "NOT_FOUND", "Trip not found.");
  }
  if (trip.status === "CANCELLED") {
    throw new AppError(409, "ALREADY_CANCELLED", "Trip has already been cancelled.");
  }

  const confirmedBookings = await cols.bookings
    .find({ tripId, status: "CONFIRMED" })
    .toArray();

  const bookingIds = confirmedBookings
    .map((b) => b._id)
    .filter((id): id is NonNullable<typeof id> => Boolean(id));

  const paidPayments =
    bookingIds.length > 0
      ? await cols.payments
          .find({ bookingId: { $in: bookingIds }, status: "PAID" })
          .toArray()
      : [];

  const paymentByBookingId = new Map(
    paidPayments
      .filter((p) => p.bookingId)
      .map((p) => [p.bookingId!.toHexString(), p]),
  );

  let totalRefundedBDT = 0;
  for (const booking of confirmedBookings) {
    totalRefundedBDT += booking.totalAmountBDT;
    const paidPayment = booking._id
      ? paymentByBookingId.get(booking._id.toHexString())
      : undefined;
    if (paidPayment) {
      const refundGateway: PaymentGateway =
        options.gateway ??
        (paidPayment.provider === "SSLCOMMERZ"
          ? createSslCommerzGatewayFromEnv() ?? simulatedPaymentGateway
          : paidPayment.provider === "STRIPE"
            ? createStripeGatewayFromEnv() ?? simulatedPaymentGateway
            : simulatedPaymentGateway);
      await refundGateway.refundPayment({
        providerTxnId: paidPayment.providerTxnId,
        ...(paidPayment.bankTranId ? { bankTranId: paidPayment.bankTranId } : {}),
        ...(paidPayment.stripePaymentIntentId
          ? { stripePaymentIntentId: paidPayment.stripePaymentIntentId }
          : {}),
        refundAmountBDT: booking.totalAmountBDT,
        reason: options.reason
          ? `Admin trip cancel: ${options.reason}`
          : "Admin trip cancellation (100% refund)",
      });
    }
  }

  let clearedHoldCount = 0;

  const applyTripCancel = async (session?: ClientSession) => {
    const opt = session ? { session } : {};

    await cols.trips.updateOne(
      { _id: tripId },
      {
        $set: {
          status: "CANCELLED",
          "seats.$[].reservations": [],
          updatedAt: now,
        },
      },
      opt,
    );

    const holdDel = await cols.seatHolds.deleteMany({ tripId }, opt);
    clearedHoldCount = holdDel.deletedCount;

    for (const booking of confirmedBookings) {
      if (!booking._id) continue;
      await cols.bookings.updateOne(
        { _id: booking._id },
        {
          $set: {
            status: "CANCELLED_BY_ADMIN",
            refundAmountBDT: booking.totalAmountBDT,
            cancelledAt: now,
            updatedAt: now,
          },
        },
        opt,
      );

      const paidPayment = paymentByBookingId.get(booking._id.toHexString());
      if (paidPayment?._id) {
        await cols.payments.updateOne(
          { _id: paidPayment._id },
          {
            $set: {
              status: "REFUNDED",
              refundAmountBDT: booking.totalAmountBDT,
              updatedAt: now,
            },
          },
          opt,
        );
      }
    }

    await recordAuditLog(
      db,
      {
        actorId,
        actorRole: "ADMIN",
        action: "TRIP_CANCELLED_BY_ADMIN",
        resourceType: "TRIP",
        resourceId: tripId.toHexString(),
        metadata: {
          trainNumber: trip.trainNumber,
          journeyDate: trip.journeyDate,
          reason: options.reason ?? null,
          cancelledBookingCount: confirmedBookings.length,
          totalRefundedBDT,
          clearedHoldCount,
        },
        createdAt: now,
      },
      session,
    );
  };

  if (options.mongoClient) {
    const session = options.mongoClient.startSession();
    try {
      await session.withTransaction(async () => {
        await applyTripCancel(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applyTripCancel();
  }

  // Notify affected passengers (best-effort, non-blocking)
  await Promise.all(
    confirmedBookings
      .filter((b) => b.passengers[0]?.email)
      .map((b) =>
        sendBookingCancelledEmail({
          to: b.passengers[0]!.email,
          pnr: b.pnr,
          cancelledSeatIds: b.seatIds,
          refundAmountBDT: b.totalAmountBDT,
          reason: options.reason ?? "Trip cancelled by RailExpress Operations (100% refund).",
        })
      )
  );

  return {
    tripId: tripId.toHexString(),
    trainNumber: trip.trainNumber,
    trainName: trip.trainName,
    journeyDate: trip.journeyDate,
    status: "CANCELLED",
    cancelledBookingCount: confirmedBookings.length,
    totalRefundedBDT,
    clearedHoldCount,
  };
}

export async function listAdminBookings(
  db: Db,
  query: AdminBookingsQueryInput,
): Promise<BookingDto[]> {
  const cols = getCollections(db);
  const filter: Record<string, unknown> = {};
  if (query.status) {
    filter.status = query.status;
  }
  if (query.pnr) {
    filter.pnr = { $regex: query.pnr.trim().toUpperCase(), $options: "i" };
  }
  if (query.tripId) {
    filter.tripId = parseObjectId(query.tripId, "tripId");
  }

  const docs = await cols.bookings
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(query.limit)
    .toArray();

  return Promise.all(docs.map(formatBookingDto));
}

export async function getAdminAnalytics(db: Db): Promise<AdminAnalyticsDto> {
  const cols = getCollections(db);

  const [bookings, trips, activeHoldsCount] = await Promise.all([
    cols.bookings.find().toArray(),
    cols.trips.find().toArray(),
    cols.seatHolds.countDocuments({ expiresAt: { $gt: new Date() } }),
  ]);

  let grossRevenueBDT = 0;
  let totalRefundedBDT = 0;
  const bookingsByStatus: AdminAnalyticsDto["bookingsByStatus"] = {
    CONFIRMED: 0,
    CANCELLED_BY_USER: 0,
    CANCELLED_BY_ADMIN: 0,
  };

  for (const b of bookings) {
    grossRevenueBDT += b.totalAmountBDT;
    totalRefundedBDT += b.refundAmountBDT;
    bookingsByStatus[b.status] += 1;
  }

  const tripsByStatus: AdminAnalyticsDto["tripsByStatus"] = {
    SCHEDULED: 0,
    CANCELLED: 0,
  };
  let totalScheduledSeatCapacity = 0;
  let bookedSeatsOnScheduledTrips = 0;

  for (const trip of trips) {
    tripsByStatus[trip.status] += 1;
    if (trip.status === "SCHEDULED") {
      totalScheduledSeatCapacity += trip.seats.length;
      bookedSeatsOnScheduledTrips += trip.seats.filter((s) =>
        s.reservations.some((r) => r.status === "BOOKED"),
      ).length;
    }
  }

  const occupancyPercentage =
    totalScheduledSeatCapacity > 0
      ? Number(
          ((bookedSeatsOnScheduledTrips / totalScheduledSeatCapacity) * 100).toFixed(1),
        )
      : 0;

  return {
    grossRevenueBDT,
    totalRefundedBDT,
    netRevenueBDT: Math.max(0, grossRevenueBDT - totalRefundedBDT),
    bookingsByStatus,
    tripsByStatus,
    totalTrips: trips.length,
    occupancyPercentage,
    activeHoldsCount,
  };
}

export async function listAdminAuditLogs(
  db: Db,
  query: AdminAuditLogsQueryInput,
): Promise<AuditLogDto[]> {
  const cols = getCollections(db);
  const filter: Record<string, unknown> = {};
  if (query.resourceType) {
    filter.resourceType = query.resourceType.toUpperCase();
  }
  if (query.action) {
    filter.action = query.action.toUpperCase();
  }

  const docs = await cols.auditLogs
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(query.limit)
    .toArray();

  return docs.map((doc) => ({
    id: doc._id ? doc._id.toHexString() : `${doc.action}-${doc.createdAt.toISOString()}`,
    actorId: doc.actorId ? doc.actorId.toHexString() : null,
    actorRole: doc.actorRole,
    action: doc.action,
    resourceType: doc.resourceType,
    resourceId: doc.resourceId,
    ...(doc.metadata ? { metadata: doc.metadata } : {}),
    createdAt: doc.createdAt.toISOString(),
  }));
}
