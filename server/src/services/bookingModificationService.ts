import crypto from "node:crypto";
import { ObjectId, type ClientSession, type Db, type MongoClient } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type { SeatClass } from "../types/api.js";
import type {
  CancelSeatsBodyInput,
  CancelSeatsResponseDto,
  RescheduleBookingBodyInput,
  RescheduleBookingResponseDto,
} from "../types/booking.js";
import type {
  AuditLogDoc,
  BookingDoc,
  BookingPassenger,
  PaymentDoc,
  SeatSegmentReservation,
} from "../types/db.js";
import {
  calculateCancellationRefund,
  calculateSegmentFareBDT,
  getStopTimestamp,
  isBookingOpenForBoardingStop,
} from "../utils/segments.js";
import { cancelBookingByUser, formatBookingDto } from "./bookingService.js";
import {
  sendBookingCancelledEmail,
  sendBookingRescheduledEmail,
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

function resolveRefundGateway(
  paidPayment: PaymentDoc,
  override?: PaymentGateway
): PaymentGateway {
  if (override) return override;
  if (paidPayment.provider === "SSLCOMMERZ") {
    return createSslCommerzGatewayFromEnv() ?? simulatedPaymentGateway;
  }
  if (paidPayment.provider === "STRIPE") {
    return createStripeGatewayFromEnv() ?? simulatedPaymentGateway;
  }
  return simulatedPaymentGateway;
}

export async function cancelBookingSeatsByUser(
  db: Db,
  pnrRaw: string,
  userIdRaw: string,
  input: CancelSeatsBodyInput,
  options: {
    mongoClient?: MongoClient;
    gateway?: PaymentGateway;
    now?: Date;
  } = {}
): Promise<CancelSeatsResponseDto> {
  const now = options.now ?? new Date();
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);
  const pnr = pnrRaw.trim().toUpperCase();

  const booking = await cols.bookings.findOne({ pnr });
  if (!booking || !booking._id) {
    throw new AppError(404, "NOT_FOUND", "Booking not found.");
  }

  if (!booking.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to modify this booking."
    );
  }

  if (booking.status !== "CONFIRMED") {
    throw new AppError(
      409,
      "ALREADY_CANCELLED",
      "Only confirmed bookings can be partially cancelled."
    );
  }

  const bookingSeatSet = new Set(booking.seatIds);
  for (const seatId of input.seatIds) {
    if (!bookingSeatSet.has(seatId)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Seat ${seatId} does not belong to booking ${booking.pnr}.`
      );
    }
  }

  // Cancelling all remaining seats delegates cleanly to whole-PNR cancellation
  if (input.seatIds.length === booking.seatIds.length) {
    const full = await cancelBookingByUser(db, pnr, userIdRaw, options);
    return {
      booking: full.booking,
      cancelledSeatIds: [...input.seatIds],
      refundAmountBDT: full.refundAmountBDT,
      refundPercentage: full.refundPercentage,
    };
  }

  const cancelledBaseFareBDT = Math.round(
    (booking.totalAmountBDT * input.seatIds.length) / booking.seatIds.length
  );
  const refund = calculateCancellationRefund(
    booking.boardingDepartureAt,
    cancelledBaseFareBDT,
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
    bookingId: booking._id,
    status: "PAID",
  });

  if (paidPayment && refund.refundAmountBDT > 0) {
    const gateway = resolveRefundGateway(paidPayment, options.gateway);
    await gateway.refundPayment({
      providerTxnId: paidPayment.providerTxnId,
      ...(paidPayment.bankTranId ? { bankTranId: paidPayment.bankTranId } : {}),
      ...(paidPayment.stripePaymentIntentId
        ? { stripePaymentIntentId: paidPayment.stripePaymentIntentId }
        : {}),
      refundAmountBDT: refund.refundAmountBDT,
      reason: `Partial seat cancellation (${input.seatIds.join(", ")}) — ${refund.refundPercentage}% tier`,
    });
  }

  const cancelSet = new Set(input.seatIds);
  const remainingSeatIds = booking.seatIds.filter((s) => !cancelSet.has(s));
  const remainingPassengers = booking.passengers.filter(
    (p) => !cancelSet.has(p.seatId)
  );
  const newTotalAmountBDT = Math.max(
    0,
    booking.totalAmountBDT - cancelledBaseFareBDT
  );
  const newRefundAmountBDT = booking.refundAmountBDT + refund.refundAmountBDT;

  const updatedBooking: BookingDoc = {
    ...booking,
    seatIds: remainingSeatIds,
    passengers: remainingPassengers,
    totalAmountBDT: newTotalAmountBDT,
    refundAmountBDT: newRefundAmountBDT,
    updatedAt: now,
  };

  const auditDoc: AuditLogDoc = {
    actorId: userId,
    actorRole: "USER",
    action: "BOOKING_SEATS_PARTIALLY_CANCELLED",
    resourceType: "BOOKING",
    resourceId: booking.pnr,
    metadata: {
      cancelledSeatIds: input.seatIds,
      remainingSeatIds,
      cancelledBaseFareBDT,
      refundAmountBDT: refund.refundAmountBDT,
      refundPercentage: refund.refundPercentage,
    },
    createdAt: now,
  };

  const applyPartialCancel = async (session?: ClientSession) => {
    const opt = session ? { session } : {};

    await cols.trips.updateOne(
      { _id: booking.tripId },
      {
        $pull: {
          "seats.$[seat].reservations": {
            bookingId: booking._id,
            status: "BOOKED",
          },
        },
        $set: { updatedAt: now },
      },
      {
        arrayFilters: [{ "seat.seatId": { $in: input.seatIds } }],
        ...opt,
      }
    );

    await cols.bookings.updateOne(
      { _id: booking._id },
      {
        $set: {
          seatIds: remainingSeatIds,
          passengers: remainingPassengers,
          totalAmountBDT: newTotalAmountBDT,
          refundAmountBDT: newRefundAmountBDT,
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
            refundAmountBDT:
              paidPayment.refundAmountBDT + refund.refundAmountBDT,
            updatedAt: now,
          },
        },
        opt
      );
    }

    await cols.auditLogs.insertOne(auditDoc, opt);
  };

  if (options.mongoClient) {
    const session = options.mongoClient.startSession();
    try {
      await session.withTransaction(async () => {
        await applyPartialCancel(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applyPartialCancel();
  }

  if (booking.passengers[0]?.email) {
    await sendBookingCancelledEmail({
      to: booking.passengers[0].email,
      pnr: booking.pnr,
      cancelledSeatIds: input.seatIds,
      refundAmountBDT: refund.refundAmountBDT,
      isPartial: true,
    });
  }

  return {
    booking: await formatBookingDto(updatedBooking),
    cancelledSeatIds: [...input.seatIds],
    refundAmountBDT: refund.refundAmountBDT,
    refundPercentage: refund.refundPercentage,
  };
}

export async function rescheduleBookingByUser(
  db: Db,
  pnrRaw: string,
  userIdRaw: string,
  input: RescheduleBookingBodyInput,
  options: {
    mongoClient?: MongoClient;
    gateway?: PaymentGateway;
    now?: Date;
  } = {}
): Promise<RescheduleBookingResponseDto> {
  const now = options.now ?? new Date();
  const userId = parseObjectId(userIdRaw, "userId");
  const targetTripId = parseObjectId(input.targetTripId, "targetTripId");
  const cols = getCollections(db);
  const pnr = pnrRaw.trim().toUpperCase();

  const booking = await cols.bookings.findOne({ pnr });
  if (!booking || !booking._id) {
    throw new AppError(404, "NOT_FOUND", "Booking not found.");
  }

  if (!booking.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to reschedule this booking."
    );
  }

  if (booking.status !== "CONFIRMED") {
    throw new AppError(
      409,
      "ALREADY_CANCELLED",
      "Only confirmed bookings can be rescheduled."
    );
  }

  // Enforce 2-hour cutoff on the current journey before allowing reschedule
  const currentRefundCheck = calculateCancellationRefund(
    booking.boardingDepartureAt,
    booking.totalAmountBDT,
    now
  );
  if (!currentRefundCheck.eligible) {
    throw new AppError(
      400,
      "RESCHEDULE_CUTOFF_PASSED",
      "Rescheduling closes 2 hours before your current boarding stop departure."
    );
  }

  if (input.targetSeatIds.length !== booking.seatIds.length) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Select exactly ${booking.seatIds.length} replacement seat(s) to reschedule this booking.`
    );
  }

  if (
    booking.tripId.equals(targetTripId) &&
    input.targetSeatIds.every((s) => booking.seatIds.includes(s))
  ) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Choose a different trip or different seats to reschedule."
    );
  }

  const targetTrip = await cols.trips.findOne({
    _id: targetTripId,
    status: "SCHEDULED",
  });
  if (!targetTrip) {
    throw new AppError(404, "NOT_FOUND", "Target scheduled trip not found.");
  }

  const targetFromStop = targetTrip.stops.find(
    (s) => s.stationCode === booking.fromStationCode
  );
  const targetToStop = targetTrip.stops.find(
    (s) => s.stationCode === booking.toStationCode
  );
  if (
    !targetFromStop ||
    !targetToStop ||
    targetFromStop.stopIndex >= targetToStop.stopIndex
  ) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Target train does not serve corridor ${booking.fromStationCode} -> ${booking.toStationCode}.`
    );
  }

  const newBoardingDepartureAt = getStopTimestamp(
    targetTrip.departureAt,
    targetFromStop.departureOffsetMin
  );
  const newAlightingArrivalAt = getStopTimestamp(
    targetTrip.departureAt,
    targetToStop.arrivalOffsetMin
  );
  if (!isBookingOpenForBoardingStop(newBoardingDepartureAt, now)) {
    throw new AppError(
      400,
      "BOOKING_CUTOFF_PASSED",
      "Online booking for the target trip closed 30 minutes before boarding departure."
    );
  }

  const seatLookup = new Map(targetTrip.seats.map((s) => [s.seatId, s]));
  const selectedClasses = new Set<SeatClass>();
  for (const seatId of input.targetSeatIds) {
    const seat = seatLookup.get(seatId);
    if (!seat) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Seat ${seatId} does not exist on target trip.`
      );
    }
    if (seat.blocked) {
      throw new AppError(
        409,
        "SEAT_CONFLICT",
        `Seat ${seatId} is blocked for maintenance on the target trip.`
      );
    }
    selectedClasses.add(seat.seatClass);
  }

  if (selectedClasses.size !== 1) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "All replacement seats in a reschedule must belong to the same seat class."
    );
  }

  const [targetSeatClass] = Array.from(selectedClasses);
  const segmentDistanceKm = targetToStop.distanceKm - targetFromStop.distanceKm;
  const newUnitFareBDT = calculateSegmentFareBDT(
    segmentDistanceKm,
    targetSeatClass!,
    targetTrip.ratePerKm
  );
  const newTotalAmountBDT = newUnitFareBDT * input.targetSeatIds.length;
  const fareDifferenceBDT = newTotalAmountBDT - booking.totalAmountBDT;
  const refundAmountBDT =
    fareDifferenceBDT < 0 ? Math.abs(fareDifferenceBDT) : 0;

  const paidPayment = await cols.payments.findOne({
    bookingId: booking._id,
    status: "PAID",
  });

  // If upgrading to a more expensive class/train, settle & record the upgrade fare delta
  let upgradePaymentDoc: PaymentDoc | null = null;
  if (fareDifferenceBDT > 0) {
    const upgradeGateway = options.gateway ?? simulatedPaymentGateway;
    const upgradeIdempotencyKey = `reschedule-${booking.pnr}-${crypto.randomBytes(6).toString("hex")}`;
    const upgradePay = await upgradeGateway.initiatePayment({
      holdId: `reschedule-${booking.pnr}`,
      userId: userId.toHexString(),
      amountBDT: fareDifferenceBDT,
      idempotencyKey: upgradeIdempotencyKey,
      methodHint: "SIMULATED_CARD",
      simulatedOutcome: "SUCCESS",
    });
    if (upgradePay.status !== "PAID") {
      throw new AppError(
        402,
        "PAYMENT_FAILED",
        upgradePay.failureReason ?? "Upgrade fare settlement failed."
      );
    }
    upgradePaymentDoc = {
      _id: new ObjectId(),
      idempotencyKey: upgradeIdempotencyKey,
      holdId: `reschedule-${booking.pnr}`,
      bookingId: booking._id,
      userId,
      provider: upgradePay.provider,
      providerTxnId: upgradePay.providerTxnId,
      methodHint: "RESCHEDULE_UPGRADE",
      amountBDT: fareDifferenceBDT,
      refundAmountBDT: 0,
      status: "PAID",
      createdAt: now,
      updatedAt: now,
    };
  }

  // If downgrading to a cheaper class/train, refund the fare difference
  if (refundAmountBDT > 0 && paidPayment) {
    const gateway = resolveRefundGateway(paidPayment, options.gateway);
    await gateway.refundPayment({
      providerTxnId: paidPayment.providerTxnId,
      ...(paidPayment.bankTranId ? { bankTranId: paidPayment.bankTranId } : {}),
      ...(paidPayment.stripePaymentIntentId
        ? { stripePaymentIntentId: paidPayment.stripePaymentIntentId }
        : {}),
      refundAmountBDT,
      reason: `Reschedule fare difference refund (${booking.pnr})`,
    });
  }

  const newReservation: SeatSegmentReservation = {
    fromStopIndex: targetFromStop.stopIndex,
    toStopIndex: targetToStop.stopIndex,
    status: "BOOKED",
    userId,
    bookingId: booking._id,
  };

  const remappedPassengers: BookingPassenger[] = booking.passengers.map(
    (p, idx) => ({
      ...p,
      seatId: input.targetSeatIds[idx]!,
    })
  );

  const updatedBooking: BookingDoc = {
    ...booking,
    tripId: targetTripId,
    trainId: targetTrip.trainId,
    trainNumber: targetTrip.trainNumber,
    trainName: targetTrip.trainName,
    fromStopIndex: targetFromStop.stopIndex,
    toStopIndex: targetToStop.stopIndex,
    boardingDepartureAt: newBoardingDepartureAt,
    alightingArrivalAt: newAlightingArrivalAt,
    seatIds: [...input.targetSeatIds],
    passengers: remappedPassengers,
    totalAmountBDT: newTotalAmountBDT,
    refundAmountBDT: booking.refundAmountBDT + refundAmountBDT,
    updatedAt: now,
  };

  const auditDoc: AuditLogDoc = {
    actorId: userId,
    actorRole: "USER",
    action: "BOOKING_RESCHEDULED",
    resourceType: "BOOKING",
    resourceId: booking.pnr,
    metadata: {
      oldTripId: booking.tripId.toHexString(),
      newTripId: targetTripId.toHexString(),
      oldSeatIds: booking.seatIds,
      newSeatIds: input.targetSeatIds,
      fareDifferenceBDT,
      refundAmountBDT,
    },
    createdAt: now,
  };

  const applyReschedule = async (session?: ClientSession) => {
    const opt = session ? { session } : {};

    // 1. Atomically reserve target seats on targetTrip (zero overlap check)
    const seatConditions = input.targetSeatIds.map((seatId) => ({
      $elemMatch: {
        seatId,
        blocked: false,
        reservations: {
          $not: {
            $elemMatch: {
              fromStopIndex: { $lt: targetToStop.stopIndex },
              toStopIndex: { $gt: targetFromStop.stopIndex },
              $or: [
                { status: "BOOKED" },
                { status: "LOCKED", expiresAt: { $gt: now } },
              ],
            },
          },
        },
      },
    }));

    const lockedTarget = await cols.trips.findOneAndUpdate(
      {
        _id: targetTripId,
        status: "SCHEDULED",
        seats: { $all: seatConditions },
      },
      {
        $push: {
          "seats.$[targetSeat].reservations": newReservation,
        },
        $set: { updatedAt: now },
      },
      {
        arrayFilters: [{ "targetSeat.seatId": { $in: input.targetSeatIds } }],
        returnDocument: "after",
        ...opt,
      }
    );

    if (!lockedTarget) {
      throw new AppError(
        409,
        "SEAT_CONFLICT",
        "One or more replacement seats are no longer available for this segment."
      );
    }

    // 2. Release old BOOKED reservations on old trip
    await cols.trips.updateOne(
      { _id: booking.tripId },
      {
        $pull: {
          "seats.$[seat].reservations": {
            bookingId: booking._id,
            status: "BOOKED",
          },
        },
        $set: { updatedAt: now },
      },
      {
        arrayFilters: [{ "seat.seatId": { $in: booking.seatIds } }],
        ...opt,
      }
    );

    // 3. Update booking document
    await cols.bookings.updateOne(
      { _id: booking._id },
      {
        $set: {
          tripId: targetTripId,
          trainId: targetTrip.trainId,
          trainNumber: targetTrip.trainNumber,
          trainName: targetTrip.trainName,
          fromStopIndex: targetFromStop.stopIndex,
          toStopIndex: targetToStop.stopIndex,
          boardingDepartureAt: newBoardingDepartureAt,
          alightingArrivalAt: newAlightingArrivalAt,
          seatIds: [...input.targetSeatIds],
          passengers: remappedPassengers,
          totalAmountBDT: newTotalAmountBDT,
          refundAmountBDT: booking.refundAmountBDT + refundAmountBDT,
          updatedAt: now,
        },
      },
      opt
    );

    if (upgradePaymentDoc) {
      await cols.payments.insertOne(upgradePaymentDoc, opt);
    }

    if (refundAmountBDT > 0 && paidPayment?._id) {
      await cols.payments.updateOne(
        { _id: paidPayment._id },
        {
          $set: {
            refundAmountBDT: paidPayment.refundAmountBDT + refundAmountBDT,
            updatedAt: now,
          },
        },
        opt
      );
    }

    await cols.auditLogs.insertOne(auditDoc, opt);
  };

  if (options.mongoClient) {
    const session = options.mongoClient.startSession();
    try {
      await session.withTransaction(async () => {
        await applyReschedule(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applyReschedule();
  }

  if (remappedPassengers[0]?.email) {
    await sendBookingRescheduledEmail({
      to: remappedPassengers[0].email,
      pnr: booking.pnr,
      newTrainLabel: `#${targetTrip.trainNumber} ${targetTrip.trainName}`,
      newSeatIds: input.targetSeatIds,
      fareDifferenceBDT,
      refundAmountBDT,
    });
  }

  return {
    booking: await formatBookingDto(updatedBooking),
    fareDifferenceBDT,
    refundAmountBDT,
  };
}
