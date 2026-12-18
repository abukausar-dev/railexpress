import type { ClientSession, Db, ObjectId } from "mongodb";
import { getCollections } from "../db/collections.js";
import type { AuditLogDoc, UserRole } from "../types/db.js";

export interface RecordAuditLogInput {
  actorId: ObjectId | null;
  actorRole: UserRole | "SYSTEM";
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
}

/**
 * Appends an immutable audit entry to audit_logs (participating in session if provided).
 */
export async function recordAuditLog(
  db: Db,
  input: RecordAuditLogInput,
  session?: ClientSession,
): Promise<AuditLogDoc> {
  const cols = getCollections(db);
  const doc: AuditLogDoc = {
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    ...(input.metadata ? { metadata: input.metadata } : {}),
    createdAt: input.createdAt ?? new Date(),
  };

  await cols.auditLogs.insertOne(doc, session ? { session } : undefined);
  return doc;
}
