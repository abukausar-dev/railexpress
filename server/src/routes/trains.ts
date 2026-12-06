import { Router, type Request, type Response } from "express";
import { resolveRequestDb } from "../db/mongo.js";
import { searchScheduledTrips } from "../services/searchService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import { TrainSearchQuerySchema, type SearchTripDto } from "../types/search.js";

export const trainsRouter = Router();

trainsRouter.get(
  "/search",
  async (
    req: Request,
    res: Response<ApiSuccessResponse<{ trips: SearchTripDto[] }>>
  ) => {
    const query = TrainSearchQuerySchema.parse(req.query);
    const db = resolveRequestDb(req);
    const trips = await searchScheduledTrips(db, query);

    res.status(200).json({
      success: true,
      data: { trips },
    });
  }
);
