import { Router, type Response } from "express";
import {
  requireAuth,
  resolveRequestAuth,
  type AuthenticatedRequest,
} from "../middlewares/auth.js";
import { AppError } from "../middlewares/errorHandler.js";
import type { ApiSuccessResponse } from "../types/api.js";
import { UpdateProfileSchema, type PublicUser } from "../types/auth.js";
import type { UserRole } from "../types/db.js";

export const profileRouter = Router();

function toPublicUser(user: Record<string, unknown>): PublicUser {
  const role: UserRole = user.role === "ADMIN" ? "ADMIN" : "USER";
  return {
    id: String(user.id ?? ""),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    phone: typeof user.phone === "string" ? user.phone : null,
    emailVerified: Boolean(user.emailVerified),
    role,
  };
}

profileRouter.get(
  "/",
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ user: PublicUser }>>
  ) => {
    const auth = resolveRequestAuth(req);
    const ctx = await auth.$context;
    const found = await ctx.internalAdapter.findUserById(req.auth!.userId);
    if (!found) {
      throw new AppError(404, "USER_NOT_FOUND", "User account not found");
    }

    res.status(200).json({
      success: true,
      data: { user: toPublicUser(found as unknown as Record<string, unknown>) },
    });
  }
);

profileRouter.patch(
  "/",
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ user: PublicUser }>>
  ) => {
    const input = UpdateProfileSchema.parse(req.body);
    const auth = resolveRequestAuth(req);
    const ctx = await auth.$context;

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.phone !== undefined) updates.phone = input.phone;

    const updated = await ctx.internalAdapter.updateUser(req.auth!.userId, updates);
    if (!updated) {
      throw new AppError(404, "USER_NOT_FOUND", "User account not found");
    }

    res.status(200).json({
      success: true,
      data: { user: toPublicUser(updated as unknown as Record<string, unknown>) },
    });
  }
);
