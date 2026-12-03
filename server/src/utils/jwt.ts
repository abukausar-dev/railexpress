import { randomUUID } from "node:crypto";
import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";
import { getEnv } from "../config/env.js";
import { AppError } from "../middlewares/errorHandler.js";
import type { UserRole } from "../types/db.js";

export const ACCESS_COOKIE_NAME = "re_access_token";
export const REFRESH_COOKIE_NAME = "re_refresh_token";
export const OAUTH_STATE_COOKIE_NAME = "re_oauth_state";

const ACCESS_MAX_AGE_MS = 15 * 60 * 1000;
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000;

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: "refresh";
}

export interface OAuthStatePayload {
  nonce: string;
  type: "oauth_state";
}

export function signAccessToken(input: {
  userId: string;
  email: string;
  role: UserRole;
}): string {
  const env = getEnv();
  return jwt.sign(
    {
      sub: input.userId,
      email: input.email,
      role: input.role,
      type: "access",
    } satisfies AccessTokenPayload,
    env.JWT_SECRET,
    { expiresIn: "15m" }
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
    if (decoded.type !== "access" || !decoded.sub || !decoded.role) {
      throw new AppError(401, "INVALID_TOKEN", "Invalid access token");
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, "INVALID_TOKEN", "Invalid or expired access token");
  }
}

export function signRefreshToken(userId: string): string {
  const env = getEnv();
  return jwt.sign(
    {
      sub: userId,
      jti: randomUUID(),
      type: "refresh",
    } satisfies RefreshTokenPayload,
    env.JWT_REFRESH_SECRET,
    { expiresIn: "7d" }
  );
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(
      token,
      env.JWT_REFRESH_SECRET
    ) as RefreshTokenPayload;
    if (decoded.type !== "refresh" || !decoded.sub) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      401,
      "INVALID_REFRESH_TOKEN",
      "Invalid or expired refresh token"
    );
  }
}

export function signOAuthStateToken(): string {
  const env = getEnv();
  return jwt.sign(
    { nonce: randomUUID(), type: "oauth_state" } satisfies OAuthStatePayload,
    env.JWT_SECRET,
    { expiresIn: "10m" }
  );
}

export function verifyOAuthStateToken(token: string): OAuthStatePayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as OAuthStatePayload;
    if (decoded.type !== "oauth_state" || !decoded.nonce) {
      throw new AppError(400, "INVALID_OAUTH_STATE", "Invalid OAuth state");
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(400, "INVALID_OAUTH_STATE", "Invalid or expired OAuth state");
  }
}

function baseCookieOptions(): CookieOptions {
  const env = getEnv();
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
  };
}

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string
): void {
  const base = baseCookieOptions();
  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...base,
    maxAge: ACCESS_MAX_AGE_MS,
  });
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...base,
    maxAge: REFRESH_MAX_AGE_MS,
  });
}

export function clearAuthCookies(res: Response): void {
  const base = baseCookieOptions();
  res.clearCookie(ACCESS_COOKIE_NAME, base);
  res.clearCookie(REFRESH_COOKIE_NAME, base);
}

export function setOAuthStateCookie(res: Response, stateToken: string): void {
  res.cookie(OAUTH_STATE_COOKIE_NAME, stateToken, {
    ...baseCookieOptions(),
    maxAge: OAUTH_STATE_MAX_AGE_MS,
  });
}

export function clearOAuthStateCookie(res: Response): void {
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, baseCookieOptions());
}
