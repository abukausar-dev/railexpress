import { toNodeHandler } from "better-auth/node";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Db } from "mongodb";
import { getAuth, type RailExpressAuth } from "./auth/betterAuth.js";
import { getEnv } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import { createRateLimiter } from "./middlewares/rateLimit.js";
import { adminRouter } from "./routes/admin.js";
import { bookingsRouter } from "./routes/bookings.js";
import { healthRouter } from "./routes/health.js";
import { holdsRouter } from "./routes/holds.js";
import { profileRouter } from "./routes/profile.js";
import { stationsRouter } from "./routes/stations.js";
import { trainsRouter } from "./routes/trains.js";
import { tripsRouter } from "./routes/trips.js";

export interface CreateAppOptions {
  auth?: RailExpressAuth;
  db?: Db;
}

export function createApp(options: CreateAppOptions = {}) {
  const env = getEnv();
  const app = express();

  if (options.auth) {
    app.locals.auth = options.auth;
  }
  if (options.db) {
    app.locals.db = options.db;
  }

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    })
  );

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 40,
    keyPrefix: "better-auth",
    skipInTest: true,
  });

  // Mount Better Auth handler BEFORE express.json() so raw request bodies stay intact
  app.all("/api/auth/*splat", authRateLimiter, (req, res, next) => {
    const authInstance = options.auth ?? getAuth();
    return toNodeHandler(authInstance)(req, res).catch(next);
  });

  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.use("/api/admin", adminRouter);
  app.use("/api/health", healthRouter);
  app.use("/api/holds", holdsRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/stations", stationsRouter);
  app.use("/api/trains", trainsRouter);
  app.use("/api/trips", tripsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
