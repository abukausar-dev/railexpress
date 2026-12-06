import { Router, type Request, type Response } from "express";
import { resolveRequestDb } from "../db/mongo.js";
import { listActiveStations } from "../services/searchService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import type { StationDto } from "../types/search.js";

export const stationsRouter = Router();

stationsRouter.get(
  "/",
  async (
    req: Request,
    res: Response<ApiSuccessResponse<{ stations: StationDto[] }>>
  ) => {
    const db = resolveRequestDb(req);
    const stations = await listActiveStations(db);
    res.status(200).json({
      success: true,
      data: { stations },
    });
  }
);
