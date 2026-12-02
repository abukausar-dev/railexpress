import { Router, type Response } from "express";
import type { ApiSuccessResponse, HealthResponse } from "../types/api.js";
import { getEnv } from "../config/env.js";

export const healthRouter = Router();

healthRouter.get("/", (_req, res: Response<ApiSuccessResponse<HealthResponse>>) => {
  const env = getEnv();
  res.status(200).json({
    success: true,
    data: {
      ok: true,
      service: "railexpress-api",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      version: "0.1.0",
    },
  });
});
