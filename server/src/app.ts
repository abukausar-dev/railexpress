import { toNodeHandler } from "better-auth/node";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import * as helmetModule from "helmet";
import type { Db } from "mongodb";

const helmetFn: () => express.RequestHandler =
  (
    helmetModule as unknown as {
      default?: () => express.RequestHandler;
    }
  ).default ?? (helmetModule as unknown as () => express.RequestHandler);
import { getAuth, type RailExpressAuth } from "./auth/betterAuth.js";
import { getEnv } from "./config/env.js";
import { connectDatabase } from "./db/mongo.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import { createRateLimiter } from "./middlewares/rateLimit.js";
import { ensureUpcomingTripsForHorizon } from "./services/tripHorizonService.js";
import { adminRouter } from "./routes/admin.js";
import { bookingsRouter } from "./routes/bookings.js";
import { healthRouter } from "./routes/health.js";
import { holdsRouter } from "./routes/holds.js";
import { paymentsRouter } from "./routes/payments.js";
import { profileRouter } from "./routes/profile.js";
import { stationsRouter } from "./routes/stations.js";
import { trainsRouter } from "./routes/trains.js";
import { tripsRouter } from "./routes/trips.js";
import { webhooksRouter } from "./routes/webhooks.js";
import type { SslCommerzGateway } from "./services/payment/SslCommerzGateway.js";
import type { StripeGateway } from "./services/payment/StripeGateway.js";

export interface CreateAppOptions {
  auth?: RailExpressAuth;
  db?: Db;
  sslCommerzGateway?: SslCommerzGateway;
  stripeGateway?: StripeGateway;
}

let serverlessInitPromise: Promise<void> | null = null;

function ensureServerlessDb(): Promise<void> {
  if (!serverlessInitPromise) {
    serverlessInitPromise = (async () => {
      const env = getEnv();
      if (env.MONGODB_URI) {
        const db = await connectDatabase();
        await ensureUpcomingTripsForHorizon(db);
      }
    })().catch((err) => {
      serverlessInitPromise = null;
      throw err;
    });
  }
  return serverlessInitPromise;
}

export function createApp(options: CreateAppOptions = {}) {
  const env = getEnv();
  const app = express();

  if (process.env.VERCEL === "1" && !options.db) {
    app.use((_req, _res, next) => {
      ensureServerlessDb().then(() => next(), next);
    });
  }

  if (options.auth) {
    app.locals.auth = options.auth;
  }
  if (options.db) {
    app.locals.db = options.db;
  }
  if (options.sslCommerzGateway) {
    app.locals.sslCommerzGateway = options.sslCommerzGateway;
  }
  if (options.stripeGateway) {
    app.locals.stripeGateway = options.stripeGateway;
  }

  app.use(helmetFn());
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

  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(cookieParser());

  app.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        service: "railexpress-api",
        status: "ok",
        health: "/api/health",
      },
    });
  });

  app.use("/api/admin", adminRouter);
  app.use("/api/health", healthRouter);
  app.use("/api/holds", holdsRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/webhooks", webhooksRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/stations", stationsRouter);
  app.use("/api/trains", trainsRouter);
  app.use("/api/trips", tripsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const defaultApp = createApp();
export default defaultApp;
