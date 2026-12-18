import { Router, type Request, type Response } from "express";
import { resolveRequestDb, resolveRequestMongoClient } from "../db/mongo.js";
import {
  requireAuth,
  requireVerifiedEmail,
  type AuthenticatedRequest,
} from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import {
  cancelBookingByUser,
  checkoutBooking,
  getBookingByPnrForViewer,
  listUserBookings,
  verifyPublicBooking,
} from "../services/bookingService.js";
import {
  cancelBookingSeatsByUser,
  rescheduleBookingByUser,
} from "../services/bookingModificationService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import {
  CancelSeatsBodySchema,
  CheckoutBodySchema,
  RescheduleBookingBodySchema,
  VerifyBookingQuerySchema,
  type BookingDto,
  type CancelBookingResponseDto,
  type CancelSeatsResponseDto,
  type CheckoutResponseDto,
  type RescheduleBookingResponseDto,
  type VerifiedBookingDto,
} from "../types/booking.js";

export const bookingsRouter = Router();

const checkoutRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  keyPrefix: "checkout",
  skipInTest: true,
});

const verifyRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: "pnr-verify",
  skipInTest: true,
});

const cancelRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 15,
  keyPrefix: "booking-cancel",
  skipInTest: true,
});

bookingsRouter.get(
  "/verify",
  verifyRateLimiter,
  async (
    req: Request,
    res: Response<ApiSuccessResponse<VerifiedBookingDto>>
  ) => {
    const query = VerifyBookingQuerySchema.parse(req.query);
    const db = resolveRequestDb(req);
    const verified = await verifyPublicBooking(db, query);

    res.status(200).json({
      success: true,
      data: verified,
    });
  }
);

bookingsRouter.post(
  "/checkout",
  checkoutRateLimiter,
  requireAuth,
  requireVerifiedEmail,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<CheckoutResponseDto>>
  ) => {
    const body = CheckoutBodySchema.parse(req.body);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);

    const result = await checkoutBooking(db, req.auth!.userId, body, {
      mongoClient,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  }
);

bookingsRouter.get(
  "/",
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ bookings: BookingDto[] }>>
  ) => {
    const db = resolveRequestDb(req);
    const bookings = await listUserBookings(db, req.auth!.userId);

    res.status(200).json({
      success: true,
      data: { bookings },
    });
  }
);

bookingsRouter.get(
  "/:pnr",
  requireAuth,
  async (
    req: AuthenticatedRequest & { params: { pnr: string } },
    res: Response<ApiSuccessResponse<{ booking: BookingDto }>>
  ) => {
    const db = resolveRequestDb(req);
    const booking = await getBookingByPnrForViewer(
      db,
      req.params.pnr,
      req.auth!.userId,
      req.auth!.role
    );

    res.status(200).json({
      success: true,
      data: { booking },
    });
  }
);

bookingsRouter.post(
  "/:pnr/cancel",
  cancelRateLimiter,
  requireAuth,
  requireVerifiedEmail,
  async (
    req: AuthenticatedRequest & { params: { pnr: string } },
    res: Response<ApiSuccessResponse<CancelBookingResponseDto>>
  ) => {
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const result = await cancelBookingByUser(
      db,
      req.params.pnr,
      req.auth!.userId,
      { mongoClient }
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

bookingsRouter.post(
  "/:pnr/cancel-seats",
  cancelRateLimiter,
  requireAuth,
  requireVerifiedEmail,
  async (
    req: AuthenticatedRequest & { params: { pnr: string } },
    res: Response<ApiSuccessResponse<CancelSeatsResponseDto>>
  ) => {
    const body = CancelSeatsBodySchema.parse(req.body);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const result = await cancelBookingSeatsByUser(
      db,
      req.params.pnr,
      req.auth!.userId,
      body,
      { mongoClient }
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

bookingsRouter.post(
  "/:pnr/reschedule",
  cancelRateLimiter,
  requireAuth,
  requireVerifiedEmail,
  async (
    req: AuthenticatedRequest & { params: { pnr: string } },
    res: Response<ApiSuccessResponse<RescheduleBookingResponseDto>>
  ) => {
    const body = RescheduleBookingBodySchema.parse(req.body);
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const result = await rescheduleBookingByUser(
      db,
      req.params.pnr,
      req.auth!.userId,
      body,
      { mongoClient }
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);
