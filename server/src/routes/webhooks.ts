import { Router, type Request, type Response } from "express";
import { getEnv } from "../config/env.js";
import { resolveRequestDb, resolveRequestMongoClient } from "../db/mongo.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import type { SslCommerzGateway } from "../services/payment/SslCommerzGateway.js";
import type { StripeGateway } from "../services/payment/StripeGateway.js";
import {
  finalizeSslCommerzPayment,
  markSslCommerzPaymentFailed,
  type SslCommerzCallbackPayload,
} from "../services/sslcommerzService.js";
import { handleStripeWebhookEvent } from "../services/stripeService.js";
import type { ApiSuccessResponse } from "../types/api.js";

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

export const webhooksRouter = Router();

const webhookRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 60,
  keyPrefix: "sslcommerz-webhook",
  skipInTest: true,
});

function extractSslPayload(req: Request): SslCommerzCallbackPayload {
  const source =
    req.body && typeof req.body === "object" && Object.keys(req.body).length > 0
      ? (req.body as Record<string, unknown>)
      : (req.query as Record<string, unknown>);

  const pick = (key: string): string | undefined => {
    const value = source[key];
    return typeof value === "string" && value.trim().length > 0
      ? value.trim()
      : undefined;
  };

  return {
    tran_id: pick("tran_id"),
    val_id: pick("val_id"),
    status: pick("status"),
    amount: pick("amount"),
    currency: pick("currency"),
    bank_tran_id: pick("bank_tran_id"),
    error: pick("error"),
  };
}

function resolveInjectedSslGateway(req: Request): SslCommerzGateway | undefined {
  return req.app.locals.sslCommerzGateway as SslCommerzGateway | undefined;
}

function resolveInjectedStripeGateway(req: Request): StripeGateway | undefined {
  return req.app.locals.stripeGateway as StripeGateway | undefined;
}

/**
 * Server-to-server SSLCommerz IPN endpoint.
 * Always verifies val_id with SSLCommerz Validator API before settling booking.
 */
webhooksRouter.post(
  "/sslcommerz/ipn",
  webhookRateLimiter,
  async (
    req: Request,
    res: Response<
      ApiSuccessResponse<{
        status: string;
        pnr?: string;
        alreadyFinalized?: boolean;
      }>
    >
  ) => {
    const payload = extractSslPayload(req);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const injectedGateway = resolveInjectedSslGateway(req);

    const upperStatus = (payload.status ?? "").toUpperCase();
    if (upperStatus === "FAILED" || upperStatus === "CANCELLED") {
      await markSslCommerzPaymentFailed(
        db,
        payload,
        upperStatus === "CANCELLED" ? "CANCELLED" : "FAILED"
      );
      res.status(200).json({
        success: true,
        data: { status: upperStatus },
      });
      return;
    }

    const settled = await finalizeSslCommerzPayment(db, payload, {
      mongoClient,
      ...(injectedGateway ? { gateway: injectedGateway } : {}),
    });

    res.status(200).json({
      success: true,
      data: {
        status: "VALIDATED",
        pnr: settled.pnr,
        alreadyFinalized: settled.alreadyFinalized,
      },
    });
  }
);

/**
 * SSLCommerz browser redirect callback on payment success.
 * Validates + settles booking idempotently, then redirects user to /bookings/:pnr.
 */
webhooksRouter.post(
  "/sslcommerz/success",
  webhookRateLimiter,
  async (req: Request, res: Response) => {
    const env = getEnv();
    const clientOrigin = env.CLIENT_ORIGIN.replace(/\/+$/, "");
    const payload = extractSslPayload(req);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const injectedGateway = resolveInjectedSslGateway(req);

    try {
      const settled = await finalizeSslCommerzPayment(db, payload, {
        mongoClient,
        ...(injectedGateway ? { gateway: injectedGateway } : {}),
      });
      res.redirect(
        303,
        `${clientOrigin}/bookings/${encodeURIComponent(settled.pnr)}?payment=sslcommerz_success`
      );
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : "Payment verification failed.";
      const params = new URLSearchParams({
        payment: "failed",
        reason,
      });
      res.redirect(303, `${clientOrigin}/checkout?${params.toString()}`);
    }
  }
);

/**
 * SSLCommerz browser redirect callback on payment failure.
 * Marks PENDING payment FAILED and preserves active seat hold for retry.
 */
webhooksRouter.post(
  "/sslcommerz/fail",
  webhookRateLimiter,
  async (req: Request, res: Response) => {
    const env = getEnv();
    const clientOrigin = env.CLIENT_ORIGIN.replace(/\/+$/, "");
    const payload = extractSslPayload(req);
    const db = resolveRequestDb(req);

    const { tranId } = await markSslCommerzPaymentFailed(db, payload, "FAILED");
    const params = new URLSearchParams({
      payment: "failed",
      ...(tranId ? { tranId } : {}),
      ...(payload.error ? { reason: payload.error } : {}),
    });
    res.redirect(303, `${clientOrigin}/checkout?${params.toString()}`);
  }
);

/**
 * SSLCommerz browser redirect callback when passenger cancels on gateway page.
 * Marks PENDING payment FAILED and preserves active seat hold for retry.
 */
webhooksRouter.post(
  "/sslcommerz/cancel",
  webhookRateLimiter,
  async (req: Request, res: Response) => {
    const env = getEnv();
    const clientOrigin = env.CLIENT_ORIGIN.replace(/\/+$/, "");
    const payload = extractSslPayload(req);
    const db = resolveRequestDb(req);

    const { tranId } = await markSslCommerzPaymentFailed(
      db,
      payload,
      "CANCELLED"
    );
    const params = new URLSearchParams({
      payment: "cancelled",
      ...(tranId ? { tranId } : {}),
    });
    res.redirect(303, `${clientOrigin}/checkout?${params.toString()}`);
  }
);

/**
 * Stripe Webhook Handler (verified with HMAC-SHA256 Stripe-Signature on raw body).
 */
webhooksRouter.post(
  "/stripe",
  webhookRateLimiter,
  async (
    req: RawBodyRequest,
    res: Response<
      ApiSuccessResponse<{
        received: true;
        eventType: string;
        pnr?: string;
        alreadyFinalized?: boolean;
      }>
    >
  ) => {
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const injectedGateway = resolveInjectedStripeGateway(req);
    const rawBody =
      req.rawBody ??
      (Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(
            typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {}),
            "utf8"
          ));
    const sigHeader = req.header("stripe-signature");

    const result = await handleStripeWebhookEvent(db, rawBody, sigHeader, {
      mongoClient,
      ...(injectedGateway ? { gateway: injectedGateway } : {}),
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);
