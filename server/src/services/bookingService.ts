import crypto from "node:crypto";
import { ObjectId, type ClientSession, type Db, type MongoClient } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  BookingDto,
  CancelBookingResponseDto,
  CheckoutBodyInput,
  CheckoutResponseDto,
  PaymentDto,
  VerifiedBookingDto,
  VerifyBookingQueryInput,
} from "../types/booking.js";
import type {
  AuditLogDoc,
  BookingDoc,
  BookingPassenger,
  PaymentDoc,
  SeatHoldDoc,
  TrainStop,
  TripDoc,
  UserRole,
} from "../types/db.js";
import {
  calculateCancellationRefund,
  getStopTimestamp,
  isBookingOpenForBoardingStop,
} from "../utils/segments.js";
import { signQrTicketToken, verifyQrTicketToken } from "../utils/qrTicket.js";
import {
  sendBookingCancelledEmail,
  sendBookingConfirmedEmail,
} from "./mailer.js";
import type { PaymentGateway } from "./payment/PaymentGateway.js";
import { simulatedPaymentGateway } from "./payment/SimulatedPaymentGateway.js";
import { createSslCommerzGatewayFromEnv } from "./payment/SslCommerzGateway.js";
import { createStripeGatewayFromEnv } from "./payment/StripeGateway.js";

function parseObjectId(raw: string, fieldName: string): ObjectId {
  if (!ObjectId.isValid(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName} format.`);
  }
  return new ObjectId(raw);
}

function generatePnr(journeyDate: string): string {
  const compactDate = journeyDate.replace(/-/g, "").slice(2); // YYMMDD
  const randomCode = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `RX-${compactDate}-${randomCode}`;
}

export async function formatBookingDto(doc: BookingDoc): Promise<BookingDto> {
  const qrToken = await signQrTicketToken({
    pnr: doc.pnr,
    tripId: doc.tripId.toHexString(),
    trainNumber: doc.trainNumber,
    fromStationCode: doc.fromStationCode,
    toStationCode: doc.toStationCode,
    boardingDepartureAt: doc.boardingDepartureAt.toISOString(),
    seatIds: doc.seatIds,
    totalAmountBDT: doc.totalAmountBDT,
  });

  return {
    id: doc._id ? doc._id.toHexString() : doc.pnr,
    pnr: doc.pnr,
    userId: doc.userId.toHexString(),
    tripId: doc.tripId.toHexString(),
    trainNumber: doc.trainNumber,
    trainName: doc.trainName,
    fromStopIndex: doc.fromStopIndex,
    toStopIndex: doc.toStopIndex,
    fromStationCode: doc.fromStationCode,
    fromStationName: doc.fromStationName,
    toStationCode: doc.toStationCode,
    toStationName: doc.toStationName,
    boardingDepartureAt: doc.boardingDepartureAt.toISOString(),
    alightingArrivalAt: doc.alightingArrivalAt.toISOString(),
    seatIds: doc.seatIds,
    passengers: doc.passengers,
    totalAmountBDT: doc.totalAmountBDT,
    refundAmountBDT: doc.refundAmountBDT,
    status: doc.status,
    ...(doc.cancelledAt ? { cancelledAt: doc.cancelledAt.toISOString() } : {}),
    qrToken,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function formatPaymentDto(doc: PaymentDoc): PaymentDto {
  return {
    id: doc._id ? doc._id.toHexString() : doc.providerTxnId,
    idempotencyKey: doc.idempotencyKey,
    holdId: doc.holdId,
    provider: doc.provider,
    providerTxnId: doc.providerTxnId,
    methodHint: doc.methodHint,
    amountBDT: doc.amountBDT,
    refundAmountBDT: doc.refundAmountBDT,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  };
}

function assertPassengersMatchHoldSeats(
  passengers: CheckoutBodyInput["passengers"],
  holdSeatIds: string[]
): BookingPassenger[] {
  if (passengers.length !== holdSeatIds.length) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Passenger count (${passengers.length}) must match held seat count (${holdSeatIds.length}).`
    );
  }

  const heldSet = new Set(holdSeatIds);
  const seenSeats = new Set<string>();

  for (const p of passengers) {
    if (!heldSet.has(p.seatId)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Passenger seatId ${p.seatId} is not part of this active hold.`
      );
    }
    if (seenSeats.has(p.seatId)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Duplicate passenger entry for seat ${p.seatId}.`
      );
    }
    seenSeats.add(p.seatId);
  }

  return passengers.map((p) => ({
    seatId: p.seatId,
    name: p.name,
    age: p.age,
    gender: p.gender,
    phone: p.phone,
    email: p.email.toLowerCase(),
    ...(p.nidOrPassport ? { nidOrPassport: p.nidOrPassport } : {}),
  }));
}

export interface ValidatedCheckoutContext {
  hold: SeatHoldDoc;
  trip: TripDoc;
  fromStop: TrainStop;
  toStop: TrainStop;
  boardingDepartureAt: Date;
  alightingArrivalAt: Date;
  passengers: BookingPassenger[];
  totalAmountBDT: number;
}

/**
 * Validates hold ownership/expiry, passenger-seat match, trip state, 30m cutoff and
 * maintenance blocks. Shared by simulated and hosted (SSLCommerz) checkout flows.
 */
export async function validateHoldForCheckout(
  db: Db,
  userId: ObjectId,
  holdId: string,
  passengerInputs: CheckoutBodyInput["passengers"],
  now: Date
): Promise<ValidatedCheckoutContext> {
  const cols = getCollections(db);
  const hold = await cols.seatHolds.findOne({ holdId });
  if (!hold) {
    throw new AppError(
      409,
      "HOLD_EXPIRED",
      "Seat hold was not found or has already expired."
    );
  }

  if (!hold.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to check out this seat hold."
    );
  }

  if (hold.expiresAt.getTime() <= now.getTime()) {
    await releaseExpiredHold(db, hold, now);
    throw new AppError(
      409,
      "HOLD_EXPIRED",
      "Seat hold has expired. Please select your seats again."
    );
  }

  const passengers = assertPassengersMatchHoldSeats(passengerInputs, hold.seatIds);

  const trip = await cols.trips.findOne({
    _id: hold.tripId,
    status: "SCHEDULED",
  });
  if (!trip) {
    throw new AppError(404, "NOT_FOUND", "Scheduled trip not found.");
  }

  const fromStop = trip.stops.find((s) => s.stopIndex === hold.fromStopIndex);
  const toStop = trip.stops.find((s) => s.stopIndex === hold.toStopIndex);
  if (!fromStop || !toStop) {
    throw new AppError(400, "VALIDATION_ERROR", "Trip stop metadata invalid.");
  }

  const boardingDepartureAt = getStopTimestamp(
    trip.departureAt,
    fromStop.departureOffsetMin
  );
  const alightingArrivalAt = getStopTimestamp(
    trip.departureAt,
    toStop.arrivalOffsetMin
  );
  if (!isBookingOpenForBoardingStop(boardingDepartureAt, now)) {
    throw new AppError(
      400,
      "BOOKING_CUTOFF_PASSED",
      "Online booking closed 30 minutes before boarding stop departure."
    );
  }

  for (const seatId of hold.seatIds) {
    const seat = trip.seats.find((s) => s.seatId === seatId);
    if (!seat || seat.blocked) {
      throw new AppError(
        409,
        "SEAT_CONFLICT",
        `Seat ${seatId} is currently blocked or unavailable.`
      );
    }
  }

  // Recompute total server-side strictly from authoritative hold fare
  const totalAmountBDT = hold.unitFareBDT * hold.seatIds.length;

  return {
    hold,
    trip,
    fromStop,
    toStop,
    boardingDepartureAt,
    alightingArrivalAt,
    passengers,
    totalAmountBDT,
  };
}

export async function releaseExpiredHold(
  db: Db,
  hold: SeatHoldDoc,
  now: Date
): Promise<void> {
  const cols = getCollections(db);
  await cols.seatHolds.deleteOne({ holdId: hold.holdId });
  await cols.trips.updateOne(
    { _id: hold.tripId },
    {
      $pull: { "seats.$[].reservations": { holdId: hold.holdId } },
      $set: { updatedAt: now },
    }
  );
}

/**
 * ACID settlement: LOCKED -> BOOKED segments, CONFIRMED booking, PAID payment,
 * hold deletion and audit log. When `existingPaymentId` is provided (hosted gateways),
 * the PENDING payment is atomically transitioned to PAID first so replays abort.
 */
export async function settleHoldIntoBooking(
  db: Db,
  ctx: ValidatedCheckoutContext,
  options: {
    userId: ObjectId;
    paymentDoc: PaymentDoc;
    now: Date;
    existingPaymentId?: ObjectId;
    mongoClient?: MongoClient;
  }
): Promise<{ bookingDoc: BookingDoc; paymentDoc: PaymentDoc }> {
  const cols = getCollections(db);
  const { hold, trip, fromStop, toStop, passengers, totalAmountBDT } = ctx;
  const { userId, now } = options;
  const bookingId = new ObjectId();
  const pnr = generatePnr(trip.journeyDate);

  const bookingDoc: BookingDoc = {
    _id: bookingId,
    pnr,
    userId,
    tripId: hold.tripId,
    trainId: trip.trainId,
    trainNumber: trip.trainNumber,
    trainName: trip.trainName,
    fromStopIndex: hold.fromStopIndex,
    toStopIndex: hold.toStopIndex,
    fromStationCode: fromStop.stationCode,
    fromStationName: fromStop.stationName,
    toStationCode: toStop.stationCode,
    toStationName: toStop.stationName,
    boardingDepartureAt: ctx.boardingDepartureAt,
    alightingArrivalAt: ctx.alightingArrivalAt,
    seatIds: [...hold.seatIds],
    passengers,
    totalAmountBDT,
    refundAmountBDT: 0,
    status: "CONFIRMED",
    createdAt: now,
    updatedAt: now,
  };

  const paymentDoc: PaymentDoc = {
    ...options.paymentDoc,
    bookingId,
    status: "PAID",
    updatedAt: now,
  };

  const auditDoc: AuditLogDoc = {
    actorId: userId,
    actorRole: "USER",
    action: "BOOKING_CONFIRMED",
    resourceType: "BOOKING",
    resourceId: pnr,
    metadata: {
      holdId: hold.holdId,
      seatIds: hold.seatIds,
      totalAmountBDT,
      provider: paymentDoc.provider,
      providerTxnId: paymentDoc.providerTxnId,
    },
    createdAt: now,
  };

  const applySettlement = async (session?: ClientSession) => {
    const opt = session ? { session } : {};

    if (options.existingPaymentId) {
      const claimed = await cols.payments.findOneAndUpdate(
        { _id: options.existingPaymentId, status: "PENDING" },
        {
          $set: {
            status: "PAID",
            bookingId,
            providerTxnId: paymentDoc.providerTxnId,
            ...(paymentDoc.valId ? { valId: paymentDoc.valId } : {}),
            ...(paymentDoc.bankTranId ? { bankTranId: paymentDoc.bankTranId } : {}),
            ...(paymentDoc.stripeSessionId
              ? { stripeSessionId: paymentDoc.stripeSessionId }
              : {}),
            ...(paymentDoc.stripePaymentIntentId
              ? { stripePaymentIntentId: paymentDoc.stripePaymentIntentId }
              : {}),
            updatedAt: now,
          },
          $unset: { pendingCheckout: "" },
        },
        { ...opt, returnDocument: "after" }
      );
      if (!claimed) {
        throw new AppError(
          409,
          "PAYMENT_ALREADY_FINALIZED",
          "This payment has already been processed."
        );
      }
    }

    await cols.trips.updateOne(
      { _id: hold.tripId },
      {
        $set: {
          "seats.$[seat].reservations.$[res].status": "BOOKED",
          "seats.$[seat].reservations.$[res].bookingId": bookingId,
          updatedAt: now,
        },
        $unset: {
          "seats.$[seat].reservations.$[res].holdId": "",
          "seats.$[seat].reservations.$[res].expiresAt": "",
        },
      },
      {
        arrayFilters: [
          { "seat.seatId": { $in: hold.seatIds } },
          { "res.holdId": hold.holdId, "res.status": "LOCKED" },
        ],
        ...opt,
      }
    );

    await cols.bookings.insertOne(bookingDoc, opt);
    if (!options.existingPaymentId) {
      await cols.payments.insertOne(paymentDoc, opt);
    }
    await cols.seatHolds.deleteOne({ holdId: hold.holdId }, opt);
    await cols.auditLogs.insertOne(auditDoc, opt);
  };

  if (options.mongoClient) {
    const session = options.mongoClient.startSession();
    try {
      await session.withTransaction(async () => {
        await applySettlement(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applySettlement();
  }

  if (bookingDoc.passengers[0]?.email) {
    await sendBookingConfirmedEmail({
      to: bookingDoc.passengers[0].email,
      pnr: bookingDoc.pnr,
      trainLabel: `#${bookingDoc.trainNumber} ${bookingDoc.trainName}`,
      corridor: `${bookingDoc.fromStationCode} -> ${bookingDoc.toStationCode}`,
      seatIds: bookingDoc.seatIds,
      totalAmountBDT: bookingDoc.totalAmountBDT,
    });
  }

  return { bookingDoc, paymentDoc };
}

export async function checkoutBooking(
  db: Db,
  userIdRaw: string,
  input: CheckoutBodyInput,
  options: {
    mongoClient?: MongoClient;
    gateway?: PaymentGateway;
    now?: Date;
  } = {}
): Promise<CheckoutResponseDto> {
  const now = options.now ?? new Date();
  const gateway = options.gateway ?? simulatedPaymentGateway;
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);

  // 1. Idempotency replay check before initiating a new payment or hold mutation
  const existingPayment = await cols.payments.findOne({
    idempotencyKey: input.idempotencyKey,
  });

  if (existingPayment) {
    if (!existingPayment.userId.equals(userId)) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Idempotency key belongs to another user."
      );
    }

    if (existingPayment.status === "PAID" && existingPayment.bookingId) {
      const existingBooking = await cols.bookings.findOne({
        _id: existingPayment.bookingId,
      });
      if (existingBooking) {
        return {
          booking: await formatBookingDto(existingBooking),
          payment: formatPaymentDto(existingPayment),
        };
      }
    }

    if (existingPayment.status === "FAILED") {
      throw new AppError(
        402,
        "PAYMENT_FAILED",
        existingPayment.failureReason ?? "Payment declined for this idempotency key."
      );
    }

    if (existingPayment.status === "TIMED_OUT") {
      throw new AppError(
        504,
        "PAYMENT_TIMEOUT",
        existingPayment.failureReason ?? "Payment timed out for this idempotency key."
      );
    }
  }

  // 2-3. Validate hold ownership/expiry, passengers, trip state, cutoff & blocked seats
  const ctx = await validateHoldForCheckout(
    db,
    userId,
    input.holdId,
    input.passengers,
    now
  );
  const { hold, totalAmountBDT } = ctx;

  // 4. Execute payment via PaymentGateway abstraction
  const payResult = await gateway.initiatePayment({
    holdId: hold.holdId,
    userId: userId.toHexString(),
    amountBDT: totalAmountBDT,
    idempotencyKey: input.idempotencyKey,
    methodHint: input.methodHint,
    simulatedOutcome: input.simulatedOutcome,
  });

  if (payResult.status !== "PAID") {
    // Preserve active seat_holds + LOCKED trip segments on failure/timeout (BR-007)
    const failedPayment: PaymentDoc = {
      _id: new ObjectId(),
      idempotencyKey: input.idempotencyKey,
      holdId: hold.holdId,
      bookingId: null,
      userId,
      provider: payResult.provider,
      providerTxnId: payResult.providerTxnId,
      methodHint: input.methodHint,
      amountBDT: totalAmountBDT,
      refundAmountBDT: 0,
      status: payResult.status,
      failureReason: payResult.failureReason,
      createdAt: now,
      updatedAt: now,
    };
    await cols.payments.insertOne(failedPayment);

    throw new AppError(
      payResult.status === "FAILED" ? 402 : 504,
      payResult.status === "FAILED" ? "PAYMENT_FAILED" : "PAYMENT_TIMEOUT",
      payResult.failureReason ?? "Payment could not be completed. Your hold is preserved."
    );
  }

  // 5. Commit ACID booking confirmation (LOCKED -> BOOKED, booking + payment + hold delete + audit)
  const paymentDoc: PaymentDoc = {
    _id: new ObjectId(),
    idempotencyKey: input.idempotencyKey,
    holdId: hold.holdId,
    bookingId: null,
    userId,
    provider: payResult.provider,
    providerTxnId: payResult.providerTxnId,
    methodHint: input.methodHint,
    amountBDT: totalAmountBDT,
    refundAmountBDT: 0,
    status: "PAID",
    createdAt: now,
    updatedAt: now,
  };

  const { bookingDoc, paymentDoc: settledPayment } = await settleHoldIntoBooking(
    db,
    ctx,
    {
      userId,
      paymentDoc,
      now,
      ...(options.mongoClient ? { mongoClient: options.mongoClient } : {}),
    }
  );

  return {
    booking: await formatBookingDto(bookingDoc),
    payment: formatPaymentDto(settledPayment),
  };
}

export async function getBookingByPnrForViewer(
  db: Db,
  pnrRaw: string,
  viewerUserIdRaw: string,
  viewerRole: UserRole
): Promise<BookingDto> {
  const userId = parseObjectId(viewerUserIdRaw, "userId");
  const cols = getCollections(db);
  const pnr = pnrRaw.trim().toUpperCase();

  const booking = await cols.bookings.findOne({ pnr });
  if (!booking) {
    throw new AppError(404, "NOT_FOUND", "Booking not found.");
  }

  if (viewerRole !== "ADMIN" && !booking.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to view this e-ticket."
    );
  }

  return formatBookingDto(booking);
}

export async function verifyPublicBooking(
  db: Db,
  query: VerifyBookingQueryInput
): Promise<VerifiedBookingDto> {
  const cols = getCollections(db);

  let targetPnr = query.pnr?.trim().toUpperCase();
  if (query.qrToken) {
    const claims = await verifyQrTicketToken(query.qrToken);
    targetPnr = claims.pnr.toUpperCase();
  }

  if (!targetPnr) {
    throw new AppError(400, "VALIDATION_ERROR", "Missing PNR or QR token.");
  }

  const booking = await cols.bookings.findOne({ pnr: targetPnr });
  if (!booking) {
    throw new AppError(404, "NOT_FOUND", "Booking PNR not found.");
  }

  if (!query.qrToken) {
    const contactInput = (query.contact ?? "").trim().toLowerCase();
    const matchesContact = booking.passengers.some(
      (p) =>
        p.email.trim().toLowerCase() === contactInput ||
        p.phone.trim().toLowerCase() === contactInput
    );
    if (!matchesContact) {
      throw new AppError(
        404,
        "NOT_FOUND",
        "Booking PNR not found or contact details do not match."
      );
    }
  }

  return {
    valid: booking.status === "CONFIRMED",
    pnr: booking.pnr,
    status: booking.status,
    trainNumber: booking.trainNumber,
    trainName: booking.trainName,
    fromStationCode: booking.fromStationCode,
    fromStationName: booking.fromStationName,
    toStationCode: booking.toStationCode,
    toStationName: booking.toStationName,
    boardingDepartureAt: booking.boardingDepartureAt.toISOString(),
    alightingArrivalAt: booking.alightingArrivalAt.toISOString(),
    seatIds: booking.seatIds,
    passengerCount: booking.passengers.length,
    totalAmountBDT: booking.totalAmountBDT,
  };
}

export async function listUserBookings(
  db: Db,
  userIdRaw: string
): Promise<BookingDto[]> {
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);
  const docs = await cols.bookings
    .find({ userId })
    .sort({ createdAt: -1 })
    .toArray();

  return Promise.all(docs.map((doc) => formatBookingDto(doc)));
}

export async function cancelBookingByUser(
  db: Db,
  pnrRaw: string,
  userIdRaw: string,
  options: {
    mongoClient?: MongoClient;
    gateway?: PaymentGateway;
    now?: Date;
  } = {}
): Promise<CancelBookingResponseDto> {
  const now = options.now ?? new Date();
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);
  const pnr = pnrRaw.trim().toUpperCase();

  const booking = await cols.bookings.findOne({ pnr });
  if (!booking) {
    throw new AppError(404, "NOT_FOUND", "Booking not found.");
  }

  if (!booking.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to cancel this booking."
    );
  }

  if (booking.status !== "CONFIRMED") {
    throw new AppError(
      409,
      "ALREADY_CANCELLED",
      "This booking has already been cancelled."
    );
  }

  const refund = calculateCancellationRefund(
    booking.boardingDepartureAt,
    booking.totalAmountBDT,
    now
  );

  if (!refund.eligible) {
    throw new AppError(
      400,
      "CANCELLATION_CUTOFF_PASSED",
      "Online cancellation closes 2 hours before boarding stop departure."
    );
  }

  const paidPayment = await cols.payments.findOne({
    bookingId: booking._id!,
    status: "PAID",
  });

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
      refundAmountBDT: refund.refundAmountBDT,
      reason: `User cancellation (${refund.refundPercentage}% tier)`,
    });
  }

  const updatedBooking: BookingDoc = {
    ...booking,
    status: "CANCELLED_BY_USER",
    refundAmountBDT: refund.refundAmountBDT,
    cancelledAt: now,
    updatedAt: now,
  };

  const auditDoc: AuditLogDoc = {
    actorId: userId,
    actorRole: "USER",
    action: "BOOKING_CANCELLED_BY_USER",
    resourceType: "BOOKING",
    resourceId: booking.pnr,
    metadata: {
      refundAmountBDT: refund.refundAmountBDT,
      refundPercentage: refund.refundPercentage,
      seatIds: booking.seatIds,
    },
    createdAt: now,
  };

  const applyCancel = async (session?: ClientSession) => {
    const opt = session ? { session } : {};
    await cols.bookings.updateOne(
      { _id: booking._id! },
      {
        $set: {
          status: "CANCELLED_BY_USER",
          refundAmountBDT: refund.refundAmountBDT,
          cancelledAt: now,
          updatedAt: now,
        },
      },
      opt
    );

    if (paidPayment?._id) {
      await cols.payments.updateOne(
        { _id: paidPayment._id },
        {
          $set: {
            status: "REFUNDED",
            refundAmountBDT: refund.refundAmountBDT,
            updatedAt: now,
          },
        },
        opt
      );
    }

    await cols.trips.updateOne(
      { _id: booking.tripId },
      {
        $pull: {
          "seats.$[].reservations": {
            bookingId: booking._id!,
            status: "BOOKED",
          },
        },
        $set: { updatedAt: now },
      },
      opt
    );

    await cols.auditLogs.insertOne(auditDoc, opt);
  };

  if (options.mongoClient) {
    const session = options.mongoClient.startSession();
    try {
      await session.withTransaction(async () => {
        await applyCancel(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applyCancel();
  }

  if (booking.passengers[0]?.email) {
    await sendBookingCancelledEmail({
      to: booking.passengers[0].email,
      pnr: booking.pnr,
      cancelledSeatIds: booking.seatIds,
      refundAmountBDT: refund.refundAmountBDT,
    });
  }

  return {
    booking: await formatBookingDto(updatedBooking),
    refundAmountBDT: refund.refundAmountBDT,
    refundPercentage: refund.refundPercentage,
  };
}
