import { Router, type Response } from "express";
import { resolveRequestDb } from "../db/mongo.js";
import {
  requireAuth,
  requireVerifiedEmail,
  type AuthenticatedRequest,
} from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import {
  createSeatHold,
  getActiveHoldForUser,
  releaseHoldByUser,
} from "../services/holdService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import { CreateHoldBodySchema, type HoldDto } from "../types/booking.js";

export const holdsRouter = Router();

const holdRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: "holds",
  skipInTest: true,
});

holdsRouter.use(holdRateLimiter);
holdsRouter.use(requireAuth, requireVerifiedEmail);

holdsRouter.post(
  "/",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ hold: HoldDto }>>
  ) => {
    const body = CreateHoldBodySchema.parse(req.body);
    const db = resolveRequestDb(req);
    const hold = await createSeatHold(db, req.auth!.userId, body);

    res.status(201).json({
      success: true,
      data: { hold },
    });
  }
);

holdsRouter.get(
  "/active",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ hold: HoldDto | null }>>
  ) => {
    const db = resolveRequestDb(req);
    const hold = await getActiveHoldForUser(db, req.auth!.userId);

    res.status(200).json({
      success: true,
      data: { hold },
    });
  }
);

holdsRouter.delete(
  "/:holdId",
  async (
    req: AuthenticatedRequest & { params: { holdId: string } },
    res: Response<ApiSuccessResponse<{ released: true }>>
  ) => {
    const db = resolveRequestDb(req);
    const result = await releaseHoldByUser(
      db,
      req.params.holdId,
      req.auth!.userId
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);
