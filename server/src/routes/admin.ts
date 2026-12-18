import { Router, type Response } from "express";
import { resolveRequestDb, resolveRequestMongoClient } from "../db/mongo.js";
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from "../middlewares/auth.js";
import {
  createAdminStation,
  createAdminTrain,
  generateAdminTrips,
  getAdminTripSeatDetails,
  listAdminStations,
  listAdminTrains,
  listAdminTrips,
  updateAdminStation,
  updateAdminTrain,
} from "../services/adminCatalogService.js";
import {
  cancelTripByAdmin,
  getAdminAnalytics,
  listAdminAuditLogs,
  listAdminBookings,
  toggleTripSeatBlocks,
} from "../services/adminOpsService.js";
import {
  cancelBookingByAdmin,
  listAdminUsers,
  updateAdminUserRole,
} from "../services/adminInlineOpsService.js";
import {
  AdminAuditLogsQuerySchema,
  AdminBookingsQuerySchema,
  AdminCancelBookingSchema,
  AdminCancelTripSchema,
  AdminTripsQuerySchema,
  AdminUpdateUserRoleSchema,
  BlockSeatsSchema,
  CreateStationSchema,
  CreateTrainSchema,
  GenerateTripsSchema,
  UpdateStationSchema,
  UpdateTrainSchema,
  type AdminAnalyticsDto,
  type AdminCancelBookingResponseDto,
  type AdminCancelTripResponseDto,
  type AdminStationDto,
  type AdminTrainDto,
  type AdminTripDetailDto,
  type AdminTripSummaryDto,
  type AdminUserDto,
  type AuditLogDto,
  type BlockSeatsResultDto,
  type GenerateTripsResultDto,
} from "../types/admin.js";
import type { ApiSuccessResponse } from "../types/api.js";
import type { BookingDto } from "../types/booking.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("ADMIN"));

adminRouter.get(
  "/analytics",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ analytics: AdminAnalyticsDto }>>,
  ) => {
    const db = resolveRequestDb(req);
    const analytics = await getAdminAnalytics(db);
    res.json({ success: true, data: { analytics } });
  },
);

adminRouter.get(
  "/stations",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ stations: AdminStationDto[] }>>,
  ) => {
    const db = resolveRequestDb(req);
    const stations = await listAdminStations(db);
    res.json({ success: true, data: { stations } });
  },
);

adminRouter.post(
  "/stations",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ station: AdminStationDto }>>,
  ) => {
    const body = CreateStationSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const station = await createAdminStation(db, req.auth!.userId, body);
    res.status(201).json({ success: true, data: { station } });
  },
);

adminRouter.patch(
  "/stations/:id",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ station: AdminStationDto }>>,
  ) => {
    const body = UpdateStationSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const station = await updateAdminStation(
      db,
      req.auth!.userId,
      String(req.params.id ?? ""),
      body,
    );
    res.json({ success: true, data: { station } });
  },
);

adminRouter.get(
  "/trains",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ trains: AdminTrainDto[] }>>,
  ) => {
    const db = resolveRequestDb(req);
    const trains = await listAdminTrains(db);
    res.json({ success: true, data: { trains } });
  },
);

adminRouter.post(
  "/trains",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ train: AdminTrainDto }>>,
  ) => {
    const body = CreateTrainSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const train = await createAdminTrain(db, req.auth!.userId, body);
    res.status(201).json({ success: true, data: { train } });
  },
);

adminRouter.patch(
  "/trains/:id",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ train: AdminTrainDto }>>,
  ) => {
    const body = UpdateTrainSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const train = await updateAdminTrain(
      db,
      req.auth!.userId,
      String(req.params.id ?? ""),
      body,
    );
    res.json({ success: true, data: { train } });
  },
);

adminRouter.get(
  "/trips",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ trips: AdminTripSummaryDto[] }>>,
  ) => {
    const query = AdminTripsQuerySchema.parse(req.query);
    const db = resolveRequestDb(req);
    const trips = await listAdminTrips(db, query);
    res.json({ success: true, data: { trips } });
  },
);

adminRouter.get(
  "/trips/:tripId",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ trip: AdminTripDetailDto }>>,
  ) => {
    const db = resolveRequestDb(req);
    const trip = await getAdminTripSeatDetails(db, String(req.params.tripId ?? ""));
    res.json({ success: true, data: { trip } });
  },
);

adminRouter.post(
  "/trips/generate",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<GenerateTripsResultDto>>,
  ) => {
    const body = GenerateTripsSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const result = await generateAdminTrips(db, req.auth!.userId, body);
    res.json({ success: true, data: result });
  },
);

adminRouter.patch(
  "/trips/:tripId/seats/block",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<BlockSeatsResultDto>>,
  ) => {
    const body = BlockSeatsSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const result = await toggleTripSeatBlocks(
      db,
      req.auth!.userId,
      String(req.params.tripId ?? ""),
      body.seatIds,
      body.blocked,
    );
    res.json({ success: true, data: result });
  },
);

adminRouter.post(
  "/trips/:tripId/cancel",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<AdminCancelTripResponseDto>>,
  ) => {
    const body = AdminCancelTripSchema.parse(req.body ?? {});
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const result = await cancelTripByAdmin(
      db,
      req.auth!.userId,
      String(req.params.tripId ?? ""),
      {
        ...(body.reason ? { reason: body.reason } : {}),
        ...(mongoClient ? { mongoClient } : {}),
      },
    );
    res.json({ success: true, data: result });
  },
);

adminRouter.get(
  "/bookings",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ bookings: BookingDto[] }>>,
  ) => {
    const query = AdminBookingsQuerySchema.parse(req.query);
    const db = resolveRequestDb(req);
    const bookings = await listAdminBookings(db, query);
    res.json({ success: true, data: { bookings } });
  },
);

adminRouter.get(
  "/audit-logs",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ logs: AuditLogDto[] }>>,
  ) => {
    const query = AdminAuditLogsQuerySchema.parse(req.query);
    const db = resolveRequestDb(req);
    const logs = await listAdminAuditLogs(db, query);
    res.json({ success: true, data: { logs } });
  },
);

adminRouter.post(
  "/bookings/:pnr/cancel",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<AdminCancelBookingResponseDto>>,
  ) => {
    const body = AdminCancelBookingSchema.parse(req.body ?? {});
    const db = resolveRequestDb(req);
    const mongoClient = resolveRequestMongoClient(req);
    const result = await cancelBookingByAdmin(
      db,
      req.auth!.userId,
      String(req.params.pnr ?? ""),
      {
        ...(body.reason ? { reason: body.reason } : {}),
        ...(mongoClient ? { mongoClient } : {}),
      },
    );
    res.json({ success: true, data: result });
  },
);

adminRouter.get(
  "/users",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ users: AdminUserDto[] }>>,
  ) => {
    const db = resolveRequestDb(req);
    const users = await listAdminUsers(db);
    res.json({ success: true, data: { users } });
  },
);

adminRouter.patch(
  "/users/:id/role",
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ user: AdminUserDto }>>,
  ) => {
    const body = AdminUpdateUserRoleSchema.parse(req.body);
    const db = resolveRequestDb(req);
    const user = await updateAdminUserRole(
      db,
      req.auth!.userId,
      String(req.params.id ?? ""),
      body.role,
    );
    res.json({ success: true, data: { user } });
  },
);
