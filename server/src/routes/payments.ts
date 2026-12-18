import { Router, type Request, type Response } from "express";
import { resolveRequestDb, resolveRequestMongoClient } from "../db/mongo.js";
import {
  requireAuth,
  requireVerifiedEmail,
  type AuthenticatedRequest,
} from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import type { SslCommerzGateway } from "../services/payment/SslCommerzGateway.js";
import type { StripeGateway } from "../services/payment/StripeGateway.js";
import {
  getPaymentProvidersStatus,
  initiateSslCommerzCheckout,
} from "../services/sslcommerzService.js";
import {
  getStripeSessionStatusForUser,
  initiateStripeCheckout,
} from "../services/stripeService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import {
  SslCommerzInitBodySchema,
  StripeInitBodySchema,
  type PaymentProvidersStatusDto,
  type SslCommerzInitResponseDto,
  type StripeInitResponseDto,
  type StripeSessionStatusDto,
} from "../types/booking.js";

export const paymentsRouter = Router();

const paymentInitRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  keyPrefix: "sslcommerz-init",
  skipInTest: true,
});

function resolveInjectedSslGateway(req: Request): SslCommerzGateway | undefined {
  return req.app.locals.sslCommerzGateway as SslCommerzGateway | undefined;
}

function resolveInjectedStripeGateway(req: Request): StripeGateway | undefined {
  return req.app.locals.stripeGateway as StripeGateway | undefined;
}

paymentsRouter.get(
  "/providers",
  (_req: Request, res: Response<ApiSuccessResponse<PaymentProvidersStatusDto>>) => {
    const status = getPaymentProvidersStatus();
    res.status(200).json({
      success: true,
      data: status,
    });
  }
);

paymentsRouter.post(
  "/sslcommerz/init",
  paymentInitRateLimiter,
  requireAuth,
  requireVerifiedEmail,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<SslCommerzInitResponseDto>>
  ) => {
    const body = SslCommerzInitBodySchema.parse(req.body);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const injectedGateway = resolveInjectedSslGateway(req);

    const result = await initiateSslCommerzCheckout(db, req.auth!.userId, body, {
      mongoClient,
      ...(injectedGateway ? { gateway: injectedGateway } : {}),
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  }
);

paymentsRouter.post(
  "/stripe/init",
  paymentInitRateLimiter,
  requireAuth,
  requireVerifiedEmail,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<StripeInitResponseDto>>
  ) => {
    const body = StripeInitBodySchema.parse(req.body);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const injectedGateway = resolveInjectedStripeGateway(req);

    const result = await initiateStripeCheckout(db, req.auth!.userId, body, {
      mongoClient,
      ...(injectedGateway ? { gateway: injectedGateway } : {}),
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  }
);

paymentsRouter.get(
  "/stripe/session/:sessionId",
  requireAuth,
  async (
    req: AuthenticatedRequest & { params: { sessionId: string } },
    res: Response<ApiSuccessResponse<StripeSessionStatusDto>>
  ) => {
    const db = resolveRequestDb(req);
    const status = await getStripeSessionStatusForUser(
      db,
      req.auth!.userId,
      req.params.sessionId
    );

    res.status(200).json({
      success: true,
      data: status,
    });
  }
);
