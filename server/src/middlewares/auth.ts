import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../types/db.js";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "../utils/jwt.js";
import { AppError } from "./errorHandler.js";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  role: UserRole;
}

export type AuthenticatedRequest = Request & {
  auth?: AuthenticatedContext;
};

function extractAccessToken(req: Request): string | null {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.[ACCESS_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.length > 0) {
    return cookieToken;
  }

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    return bearer.length > 0 ? bearer : null;
  }

  return null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const token = extractAccessToken(req);
  if (!token) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const payload = verifyAccessToken(token);
  req.auth = {
    userId: payload.sub,
    email: payload.email,
    role: payload.role,
  };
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
