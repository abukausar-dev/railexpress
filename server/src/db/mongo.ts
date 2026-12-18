import { MongoClient, type Db } from "mongodb";
import { getEnv } from "../config/env.js";
import { AppError } from "../middlewares/errorHandler.js";
import type { DatabaseStatus } from "../types/api.js";
import { ensureDatabaseIndexes } from "./indexes.js";

let clientInstance: MongoClient | null = null;
let dbInstance: Db | null = null;

export async function connectDatabase(overrideUri?: string): Promise<Db> {
  if (dbInstance) {
    return dbInstance;
  }

  const env = getEnv();
  const uri = overrideUri ?? env.MONGODB_URI;
  if (!uri) {
    throw new AppError(
      500,
      "MONGODB_URI_MISSING",
      "MONGODB_URI is required to connect to MongoDB Atlas."
    );
  }

  const client = new MongoClient(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  const db = client.db(env.MONGODB_DB_NAME);
  await db.command({ ping: 1 });
  await ensureDatabaseIndexes(db);

  clientInstance = client;
  dbInstance = db;
  return db;
}

export function getDb(): Db {
  if (!dbInstance) {
    throw new AppError(
      503,
      "DATABASE_UNAVAILABLE",
      "Database connection is not initialized."
    );
  }
  return dbInstance;
}

export function resolveRequestDb(req: { app?: { locals?: { db?: Db } } }): Db {
  return req.app?.locals?.db ?? getDb();
}

export function resolveRequestMongoClient(req: {
  app?: { locals?: { db?: Db; mongoClient?: MongoClient } };
}): MongoClient | undefined {
  if (req.app?.locals?.mongoClient) {
    return req.app.locals.mongoClient;
  }
  // When a mock DB is injected in tests without mongoClient, skip ClientSession
  if (req.app?.locals?.db) {
    return undefined;
  }
  return clientInstance ?? undefined;
}

export function getMongoClient(): MongoClient {
  if (!clientInstance) {
    throw new AppError(
      503,
      "DATABASE_UNAVAILABLE",
      "Database client is not initialized."
    );
  }
  return clientInstance;
}

export async function getDatabaseStatus(): Promise<DatabaseStatus> {
  const env = getEnv();
  if (!env.MONGODB_URI && !dbInstance) {
    return "not_configured";
  }
  if (!dbInstance) {
    return "disconnected";
  }

  try {
    await dbInstance.command({ ping: 1 });
    return "connected";
  } catch {
    return "disconnected";
  }
}

export async function closeDatabase(): Promise<void> {
  if (clientInstance) {
    await clientInstance.close();
    clientInstance = null;
    dbInstance = null;
  }
}
