import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import { getAuth, type RailExpressAuth } from "../auth/betterAuth.js";
import type { UserRole } from "../types/db.js";
import { AppError } from "./errorHandler.js";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  name: string;
}

export type AuthenticatedRequest = Request & {
  auth?: AuthenticatedContext;
};

export function resolveRequestAuth(req: Request): RailExpressAuth {
  const localsAuth = req.app?.locals?.auth as RailExpressAuth | undefined;
  return localsAuth ?? getAuth();
}

function normalizeRole(value: unknown): UserRole {
  return value === "ADMIN" ? "ADMIN" : "USER";
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    return token.length > 0 ? token : null;
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const auth = resolveRequestAuth(req);

  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });

  if (session?.user) {
    const userRecord = session.user as Record<string, unknown>;
    req.auth = {
      userId: session.user.id,
      email: session.user.email,
      role: normalizeRole(userRecord.role),
      emailVerified: Boolean(session.user.emailVerified),
      name: session.user.name,
    };
    next();
    return;
  }

  const bearerToken = extractBearerToken(req);
  if (!bearerToken) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  let verified: { payload?: Record<string, unknown> | null } | null = null;
  try {
    verified = await auth.api.verifyJWT({
      body: { token: bearerToken },
    });
  } catch {
    throw new AppError(401, "INVALID_TOKEN", "Invalid or expired Bearer JWT");
  }

  const payload = verified?.payload;
  if (!payload || typeof payload.sub !== "string" || typeof payload.email !== "string") {
    throw new AppError(401, "INVALID_TOKEN", "Invalid or expired Bearer JWT");
  }

  req.auth = {
    userId: payload.sub,
    email: payload.email,
    role: normalizeRole(payload.role),
    emailVerified: Boolean(payload.emailVerified),
    name: typeof payload.name === "string" ? payload.name : "",
  };
  next();
}

export function requireVerifiedEmail(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  if (!req.auth.emailVerified) {
    throw new AppError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Please verify your email address before continuing."
    );
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
    }
    if (!allowedRoles.includes(req.auth.role)) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You do not have permission to perform this action"
      );
    }
    next();
  };
}

export const requireAdmin = requireRole("ADMIN");
