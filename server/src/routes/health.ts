import { Router, type Response } from "express";
import { getEnv } from "../config/env.js";
import { getDatabaseStatus } from "../db/mongo.js";
import type { ApiSuccessResponse, HealthResponse } from "../types/api.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res: Response<ApiSuccessResponse<HealthResponse>>) => {
  const env = getEnv();
  const database = await getDatabaseStatus();

  res.status(200).json({
    success: true,
    data: {
      ok: true,
      service: "railexpress-api",
      environment: env.NODE_ENV,
      database,
      timestamp: new Date().toISOString(),
      version: "0.1.0",
    },
  });
});
