import "dotenv/config";
import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { closeDatabase, connectDatabase } from "./db/mongo.js";

async function bootstrap() {
  const env = getEnv();

  if (env.MONGODB_URI) {
    await connectDatabase();
    console.log(`[RailExpress DB] connected (${env.MONGODB_DB_NAME})`);
  } else {
    console.warn(
      "[RailExpress DB] MONGODB_URI not set in server/.env — running without database connection."
    );
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[RailExpress API] running at http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[RailExpress API] received ${signal}, shutting down...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch(async (err) => {
  console.error("[RailExpress API] Fatal startup error:", err);
  await closeDatabase();
  process.exit(1);
});
