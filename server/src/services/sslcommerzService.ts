import crypto from "node:crypto";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { getEnv } from "../config/env.js";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  PaymentProvidersStatusDto,
  SslCommerzInitBodyInput,
  SslCommerzInitResponseDto,
} from "../types/booking.js";
import type { PaymentDoc } from "../types/db.js";
import {
  formatBookingDto,
  formatPaymentDto,
  settleHoldIntoBooking,
  validateHoldForCheckout,
} from "./bookingService.js";
import {
  createSslCommerzGatewayFromEnv,
  getSslCommerzConfigFromEnv,
  type SslCommerzGateway,
} from "./payment/SslCommerzGateway.js";
import { getStripeConfigFromEnv } from "./payment/StripeGateway.js";

function parseObjectId(raw: string, fieldName: string): ObjectId {
  if (!ObjectId.isValid(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid ${fieldName} format.`);
  }
  return new ObjectId(raw);
}

function generateSslTranId(): string {
  const random = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `RXSSL-${Date.now().toString(36).toUpperCase()}-${random}`;
}

export function getPaymentProvidersStatus(): PaymentProvidersStatusDto {
  const sslCfg = getSslCommerzConfigFromEnv();
  const stripeCfg = getStripeConfigFromEnv();
  return {
    simulatedEnabled: true,
    sslcommerzEnabled: sslCfg !== null,
    sslcommerzMode: sslCfg?.isLive ? "LIVE" : "SANDBOX",
    stripeEnabled: stripeCfg !== null,
    stripeMode: stripeCfg?.secretKey.startsWith("sk_live_") ? "LIVE" : "TEST",
  };
}

export interface SslCommerzServiceOptions {
  mongoClient?: MongoClient;
  gateway?: SslCommerzGateway;
  now?: Date;
}

function resolveGateway(override?: SslCommerzGateway): SslCommerzGateway {
  const gateway = override ?? createSslCommerzGatewayFromEnv();
  if (!gateway) {
    throw new AppError(
      503,
      "PAYMENT_GATEWAY_NOT_CONFIGURED",
      "SSLCommerz is not configured on this server. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWD."
    );
  }
  return gateway;
}

export async function initiateSslCommerzCheckout(
  db: Db,
  userIdRaw: string,
  input: SslCommerzInitBodyInput,
  options: SslCommerzServiceOptions = {}
): Promise<SslCommerzInitResponseDto> {
  const gateway = resolveGateway(options.gateway);
  const now = options.now ?? new Date();
  const userId = parseObjectId(userIdRaw, "userId");
  const cols = getCollections(db);

  // Check idempotency key before creating a new hosted session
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

  const tranId = generateSslTranId();
  const env = getEnv();
  const serverBase = (env.SERVER_PUBLIC_URL ?? env.BETTER_AUTH_URL).replace(
    /\/+$/,
    ""
  );

  const primaryPassenger = ctx.passengers[0]!;
  const paymentId = new ObjectId();
  const pendingPayment: PaymentDoc = {
    _id: paymentId,
    idempotencyKey: input.idempotencyKey,
    holdId: ctx.hold.holdId,
    bookingId: null,
    userId,
    provider: "SSLCOMMERZ",
    providerTxnId: tranId,
    methodHint: "SSLCOMMERZ",
    amountBDT: ctx.totalAmountBDT,
    refundAmountBDT: 0,
    status: "PENDING",
    pendingCheckout: {
      passengers: ctx.passengers,
      methodHint: "SSLCOMMERZ",
    },
    createdAt: now,
    updatedAt: now,
  };

  await cols.payments.insertOne(pendingPayment);

  try {
    const session = await gateway.initSession({
      tranId,
      amountBDT: ctx.totalAmountBDT,
      successUrl: `${serverBase}/api/webhooks/sslcommerz/success`,
      failUrl: `${serverBase}/api/webhooks/sslcommerz/fail`,
      cancelUrl: `${serverBase}/api/webhooks/sslcommerz/cancel`,
      ipnUrl: `${serverBase}/api/webhooks/sslcommerz/ipn`,
      customerName: primaryPassenger.name,
      customerEmail: primaryPassenger.email,
      customerPhone: primaryPassenger.phone,
      productName: `${ctx.trip.trainNumber} ${ctx.fromStop.stationCode}-${ctx.toStop.stationCode} (${ctx.hold.seatIds.join(",")})`,
      valueA: ctx.hold.holdId,
      valueB: userId.toHexString(),
    });

    return {
      gatewayPageUrl: session.gatewayPageUrl,
      tranId,
      payment: formatPaymentDto(pendingPayment),
    };
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : "SSLCommerz session initialization failed.";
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

export interface SslCommerzCallbackPayload {
  tran_id?: string;
  val_id?: string;
  status?: string;
  amount?: string;
  currency?: string;
  bank_tran_id?: string;
  error?: string;
}

export async function finalizeSslCommerzPayment(
  db: Db,
  payload: SslCommerzCallbackPayload,
  options: SslCommerzServiceOptions = {}
): Promise<{
  alreadyFinalized: boolean;
  pnr: string;
  bookingId: string;
}> {
  const tranId = payload.tran_id?.trim();
  const valId = payload.val_id?.trim();
  if (!tranId || !valId) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "SSLCommerz callback is missing required tran_id or val_id."
    );
  }

  const cols = getCollections(db);
  const payment = await cols.payments.findOne({
    provider: "SSLCOMMERZ",
    providerTxnId: tranId,
  });

  if (!payment || !payment._id) {
    throw new AppError(404, "NOT_FOUND", "SSLCommerz payment record not found.");
  }

  // Idempotent replay: IPN and browser success redirect often both fire
  if (payment.status === "PAID" && payment.bookingId) {
    const existingBooking = await cols.bookings.findOne({
      _id: payment.bookingId,
    });
    if (existingBooking) {
      return {
        alreadyFinalized: true,
        pnr: existingBooking.pnr,
        bookingId: existingBooking._id!.toHexString(),
      };
    }
  }

  if (payment.status !== "PENDING") {
    throw new AppError(
      409,
      "PAYMENT_ALREADY_FINALIZED",
      `Payment is already in terminal state ${payment.status}.`
    );
  }

  const gateway = resolveGateway(options.gateway);
  const now = options.now ?? new Date();

  // Always verify server-to-server with SSLCommerz Validator API (never trust raw POST body)
  const validation = await gateway.validateTransaction({
    valId,
    expectedTranId: tranId,
    expectedAmountBDT: payment.amountBDT,
  });

  const passengers = payment.pendingCheckout?.passengers;
  if (!passengers || passengers.length === 0) {
    throw new AppError(
      409,
      "CHECKOUT_STATE_MISSING",
      "Pending passenger details are no longer available for this transaction."
    );
  }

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
        valId: validation.valId,
        ...(validation.bankTranId ? { bankTranId: validation.bankTranId } : {}),
        status: "PAID",
      },
      existingPaymentId: payment._id,
      now,
      ...(options.mongoClient ? { mongoClient: options.mongoClient } : {}),
    });

    // Ensure QR signing succeeds cleanly
    await formatBookingDto(bookingDoc);

    return {
      alreadyFinalized: false,
      pnr: bookingDoc.pnr,
      bookingId: bookingDoc._id!.toHexString(),
    };
  } catch (err) {
    // Handle concurrent IPN + browser success callback race gracefully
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
            alreadyFinalized: true,
            pnr: existingBooking.pnr,
            bookingId: existingBooking._id!.toHexString(),
          };
        }
      }
    }
    throw err;
  }
}

export async function markSslCommerzPaymentFailed(
  db: Db,
  payload: SslCommerzCallbackPayload,
  outcome: "FAILED" | "CANCELLED",
  now: Date = new Date()
): Promise<{ tranId: string | null; updated: boolean }> {
  const tranId = payload.tran_id?.trim() ?? null;
  if (!tranId) {
    return { tranId: null, updated: false };
  }

  const cols = getCollections(db);
  const failureReason =
    outcome === "CANCELLED"
      ? "Payment cancelled by passenger on SSLCommerz."
      : payload.error?.trim() || "Payment failed on SSLCommerz.";

  // Preserve active seat_holds so the passenger can retry immediately
  const res = await cols.payments.updateOne(
    {
      provider: "SSLCOMMERZ",
      providerTxnId: tranId,
      status: "PENDING",
    },
    {
      $set: {
        status: "FAILED",
        failureReason,
        updatedAt: now,
      },
      $unset: { pendingCheckout: "" },
    }
  );

  return { tranId, updated: res.modifiedCount > 0 };
}
