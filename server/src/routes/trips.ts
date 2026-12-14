import { Router, type Request, type Response } from "express";
import { resolveRequestDb } from "../db/mongo.js";
import { getTripSeatMap } from "../services/tripSeatService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import { TripSeatsQuerySchema, type TripSeatMapDto } from "../types/search.js";

export const tripsRouter = Router();

tripsRouter.get(
  "/:tripId/seats",
  async (
    req: Request<{ tripId: string }>,
    res: Response<ApiSuccessResponse<TripSeatMapDto>>
  ) => {
    const query = TripSeatsQuerySchema.parse(req.query);
    const db = resolveRequestDb(req);
    const seatMap = await getTripSeatMap(db, req.params.tripId, query);

    res.status(200).json({
      success: true,
      data: seatMap,
    });
  }
);
