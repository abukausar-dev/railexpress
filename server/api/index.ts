import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../src/app.js";
import { getEnv } from "../src/config/env.js";
import { connectDatabase } from "../src/db/mongo.js";
import { ensureUpcomingTripsForHorizon } from "../src/services/tripHorizonService.js";

const app = createApp();
let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const env = getEnv();
      if (env.MONGODB_URI) {
        const db = await connectDatabase();
        await ensureUpcomingTripsForHorizon(db);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  await ensureInitialized();
  app(req as never, res as never);
}
