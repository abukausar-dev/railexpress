import crypto from "node:crypto";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { getEnv } from "../config/env.js";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  StripeInitBodyInput,
  StripeInitResponseDto,
  StripeSessionStatusDto,
} from "../types/booking.js";
import type { PaymentDoc } from "../types/db.js";
import {
  formatBookingDto,
  formatPaymentDto,
  settleHoldIntoBooking,
  validateHoldForCheckout,
} from "./bookingService.js";
import {
  createStripeGatewayFromEnv,
  type StripeGateway,
} from "./payment/StripeGateway.js";

function parseObjectId(raw: string, fieldName: string): ObjectId {
  if (!ObjectId.isValid(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName} format.`);
  }
  return new ObjectId(raw);
}

export interface StripeServiceOptions {
  mongoClient?: MongoClient;
  gateway?: StripeGateway;
  now?: Date;
}

function resolveStripeGateway(override?: StripeGateway): StripeGateway {
  const gateway = override ?? createStripeGatewayFromEnv();
  if (!gateway) {
    throw new AppError(
      503,
      "PAYMENT_GATEWAY_NOT_CONFIGURED",
      "Stripe is not configured on this server. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET."
    );
  }
  return gateway;
}

export async function initiateStripeCheckout(
  db: Db,
  userIdRaw: string,
  input: StripeInitBodyInput,
  options: StripeServiceOptions = {}
): Promise<StripeInitResponseDto> {
  const gateway = resolveStripeGateway(options.gateway);
  const now = options.now ?? new Date();
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);

  const existing = await cols.payments.findOne({
    idempotencyKey: input.idempotencyKey,
  });
  if (existing) {
    if (!existing.userId.equals(userId)) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Idempotency key belongs to another user."
      );
    }
    if (existing.status === "PAID") {
      throw new AppError(
        409,
        "PAYMENT_ALREADY_FINALIZED",
        "This checkout idempotency key has already been paid."
      );
    }
    if (existing.status === "FAILED" || existing.status === "TIMED_OUT") {
      throw new AppError(
        409,
        "PAYMENT_ATTEMPT_CLOSED",
        "This payment attempt already ended. Retry with a fresh idempotency key."
      );
    }
  }

  const ctx = await validateHoldForCheckout(
    db,
    userId,
    input.holdId,
    input.passengers,
    now
  );

  const env = getEnv();
  const clientOrigin = env.CLIENT_ORIGIN.replace(/\/+$/, "");
  const primaryPassenger = ctx.passengers[0]!;
  const paymentId = new ObjectId();
  const placeholderTxnId = `RXSTR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  const pendingPayment: PaymentDoc = {
    _id: paymentId,
    idempotencyKey: input.idempotencyKey,
    holdId: ctx.hold.holdId,
    bookingId: null,
    userId,
    provider: "STRIPE",
    providerTxnId: placeholderTxnId,
    methodHint: "STRIPE",
    amountBDT: ctx.totalAmountBDT,
    refundAmountBDT: 0,
    status: "PENDING",
    pendingCheckout: {
      passengers: ctx.passengers,
      methodHint: "STRIPE",
    },
    createdAt: now,
    updatedAt: now,
  };

  await cols.payments.insertOne(pendingPayment);

  try {
    const session = await gateway.createCheckoutSession({
      idempotencyKey: input.idempotencyKey,
      amountBDT: ctx.totalAmountBDT,
      productName: `${ctx.trip.trainNumber} ${ctx.fromStop.stationCode}-${ctx.toStop.stationCode} (${ctx.hold.seatIds.join(", ")})`,
      customerEmail: primaryPassenger.email,
      successUrl: `${clientOrigin}/checkout?payment=stripe_success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${clientOrigin}/checkout?payment=stripe_cancelled&session_id={CHECKOUT_SESSION_ID}`,
      metadata: {
        paymentId: paymentId.toHexString(),
        holdId: ctx.hold.holdId,
        userId: userId.toHexString(),
      },
    });

    await cols.payments.updateOne(
      { _id: paymentId },
      {
        $set: {
          providerTxnId: session.sessionId,
          stripeSessionId: session.sessionId,
          ...(session.paymentIntentId
            ? { stripePaymentIntentId: session.paymentIntentId }
            : {}),
          updatedAt: now,
        },
      }
    );

    const updatedPayment: PaymentDoc = {
      ...pendingPayment,
      providerTxnId: session.sessionId,
      stripeSessionId: session.sessionId,
    };

    return {
      checkoutUrl: session.checkoutUrl,
      sessionId: session.sessionId,
      payment: formatPaymentDto(updatedPayment),
    };
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : "Stripe checkout session creation failed.";
    await cols.payments.updateOne(
      { _id: paymentId, status: "PENDING" },
      {
        $set: {
          status: "FAILED",
          failureReason: reason,
          updatedAt: new Date(),
        },
        $unset: { pendingCheckout: "" },
      }
    );
    throw err;
  }
}

export async function handleStripeWebhookEvent(
  db: Db,
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  options: StripeServiceOptions = {}
): Promise<{
  received: true;
  eventType: string;
  pnr?: string;
  alreadyFinalized?: boolean;
}> {
  const gateway = resolveStripeGateway(options.gateway);
  const now = options.now ?? new Date();
  const event = gateway.verifyWebhookSignature(rawBody, signatureHeader, {
    nowMs: now.getTime(),
  });

  const cols = getCollections(db);
  const obj = event.data.object;

  if (event.type === "checkout.session.completed") {
    const sessionId = obj.id?.trim();
    if (!sessionId) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_PAYLOAD",
        "Stripe checkout.session.completed event is missing session id."
      );
    }

    if (obj.payment_status && obj.payment_status !== "paid") {
      return { received: true, eventType: event.type };
    }

    const payment = await cols.payments.findOne({
      provider: "STRIPE",
      providerTxnId: sessionId,
    });
    if (!payment || !payment._id) {
      throw new AppError(404, "NOT_FOUND", "Stripe payment record not found.");
    }

    // Idempotent replay
    if (payment.status === "PAID" && payment.bookingId) {
      const existingBooking = await cols.bookings.findOne({
        _id: payment.bookingId,
      });
      if (existingBooking) {
        return {
          received: true,
          eventType: event.type,
          pnr: existingBooking.pnr,
          alreadyFinalized: true,
        };
      }
    }

    if (payment.status !== "PENDING") {
      return {
        received: true,
        eventType: event.type,
        alreadyFinalized: true,
      };
    }

    // Verify currency & amount_total strictly against server-authoritative BDT total
    const expectedPaisa = Math.round(payment.amountBDT * 100);
    const currency = (obj.currency ?? "").toLowerCase();
    if (
      currency !== "bdt" ||
      typeof obj.amount_total !== "number" ||
      obj.amount_total !== expectedPaisa
    ) {
      throw new AppError(
        400,
        "PAYMENT_VALIDATION_FAILED",
        "Stripe webhook amount or currency does not match the server-computed fare."
      );
    }

    const passengers = payment.pendingCheckout?.passengers;
    if (!passengers || passengers.length === 0) {
      throw new AppError(
        409,
        "CHECKOUT_STATE_MISSING",
        "Pending passenger details are no longer available for this Stripe session."
      );
    }

    const paymentIntentId =
      typeof obj.payment_intent === "string"
        ? obj.payment_intent
        : obj.payment_intent?.id;

    const ctx = await validateHoldForCheckout(
      db,
      payment.userId,
      payment.holdId,
      passengers,
      now
    );

    try {
      const { bookingDoc } = await settleHoldIntoBooking(db, ctx, {
        userId: payment.userId,
        paymentDoc: {
          ...payment,
          stripeSessionId: sessionId,
          ...(paymentIntentId
            ? { stripePaymentIntentId: paymentIntentId }
            : {}),
          status: "PAID",
        },
        existingPaymentId: payment._id,
        now,
        ...(options.mongoClient ? { mongoClient: options.mongoClient } : {}),
      });

      await formatBookingDto(bookingDoc);

      return {
        received: true,
        eventType: event.type,
        pnr: bookingDoc.pnr,
        alreadyFinalized: false,
      };
    } catch (err) {
      if (
        err instanceof AppError &&
        err.code === "PAYMENT_ALREADY_FINALIZED"
      ) {
        const refreshed = await cols.payments.findOne({ _id: payment._id });
        if (refreshed?.status === "PAID" && refreshed.bookingId) {
          const existingBooking = await cols.bookings.findOne({
            _id: refreshed.bookingId,
          });
          if (existingBooking) {
            return {
              received: true,
              eventType: event.type,
              pnr: existingBooking.pnr,
              alreadyFinalized: true,
            };
          }
        }
      }
      throw err;
    }
  }

  if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const sessionId = obj.id?.trim();
    if (sessionId) {
      // Preserve active seat_holds so passenger can retry payment
      await cols.payments.updateOne(
        {
          provider: "STRIPE",
          providerTxnId: sessionId,
          status: "PENDING",
        },
        {
          $set: {
            status: "FAILED",
            failureReason:
              event.type === "checkout.session.expired"
                ? "Stripe Checkout session expired."
                : "Stripe payment failed.",
            updatedAt: now,
          },
          $unset: { pendingCheckout: "" },
        }
      );
    }
  }

  return { received: true, eventType: event.type };
}

export async function getStripeSessionStatusForUser(
  db: Db,
  userIdRaw: string,
  sessionIdRaw: string
): Promise<StripeSessionStatusDto> {
  const userId = parseObjectId(userIdRaw, "userId");
  const sessionId = sessionIdRaw.trim();
  const cols = getCollections(db);

  const payment = await cols.payments.findOne({
    provider: "STRIPE",
    providerTxnId: sessionId,
  });

  if (!payment) {
    throw new AppError(404, "NOT_FOUND", "Stripe checkout session not found.");
  }

  if (!payment.userId.equals(userId)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You are not authorized to inspect this Stripe checkout session."
    );
  }

  let pnr: string | undefined;
  if (payment.status === "PAID" && payment.bookingId) {
    const booking = await cols.bookings.findOne({ _id: payment.bookingId });
    pnr = booking?.pnr;
  }

  return {
    sessionId,
    status: payment.status,
    ...(pnr ? { pnr } : {}),
    ...(payment.failureReason ? { failureReason: payment.failureReason } : {}),
  };
}
