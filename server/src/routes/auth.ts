import { Router, type Request, type Response } from "express";
import { getEnv } from "../config/env.js";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth.js";
import { AppError } from "../middlewares/errorHandler.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import {
  completeGoogleOAuth,
  forgotPassword,
  getCurrentUser,
  getGoogleOAuthUrl,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
  resendVerificationEmail,
  resetPassword,
  updateCurrentUser,
  verifyEmailToken,
} from "../services/authService.js";
import type { ApiSuccessResponse } from "../types/api.js";
import {
  ForgotPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResendVerificationSchema,
  ResetPasswordSchema,
  UpdateProfileSchema,
  VerifyEmailSchema,
  type PublicUser,
} from "../types/auth.js";
import {
  OAUTH_STATE_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  clearOAuthStateCookie,
  setAuthCookies,
  setOAuthStateCookie,
  signOAuthStateToken,
  verifyOAuthStateToken,
} from "../utils/jwt.js";

export const authRouter = Router();

const authStrictLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: "auth-strict",
  skipInTest: true,
});

authRouter.post(
  "/register",
  authStrictLimiter,
  async (
    req: Request,
    res: Response<ApiSuccessResponse<{ user: PublicUser; message: string }>>
  ) => {
    const input = RegisterSchema.parse(req.body);
    const result = await registerUser(input);
    res.status(201).json({ success: true, data: result });
  }
);

authRouter.post(
  "/verify-email",
  async (req: Request, res: Response<ApiSuccessResponse<{ verified: true }>>) => {
    const { token } = VerifyEmailSchema.parse(req.body);
    const result = await verifyEmailToken(token);
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.post(
  "/resend-verification",
  authStrictLimiter,
  async (req: Request, res: Response<ApiSuccessResponse<{ message: string }>>) => {
    const { email } = ResendVerificationSchema.parse(req.body);
    const result = await resendVerificationEmail(email);
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.post(
  "/login",
  authStrictLimiter,
  async (req: Request, res: Response<ApiSuccessResponse<{ user: PublicUser }>>) => {
    const input = LoginSchema.parse(req.body);
    const session = await loginUser(input);
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.status(200).json({ success: true, data: { user: session.user } });
  }
);

authRouter.post(
  "/refresh",
  async (req: Request, res: Response<ApiSuccessResponse<{ user: PublicUser }>>) => {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const rawRefresh = cookies?.[REFRESH_COOKIE_NAME];
    if (typeof rawRefresh !== "string" || !rawRefresh) {
      throw new AppError(401, "NO_REFRESH_TOKEN", "Refresh token is missing");
    }

    const session = await refreshSession(rawRefresh);
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.status(200).json({ success: true, data: { user: session.user } });
  }
);

authRouter.post(
  "/logout",
  async (req: Request, res: Response<ApiSuccessResponse<{ loggedOut: true }>>) => {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const rawRefresh = cookies?.[REFRESH_COOKIE_NAME];
    await logoutUser(typeof rawRefresh === "string" ? rawRefresh : undefined);
    clearAuthCookies(res);
    res.status(200).json({ success: true, data: { loggedOut: true } });
  }
);

authRouter.post(
  "/forgot-password",
  authStrictLimiter,
  async (req: Request, res: Response<ApiSuccessResponse<{ message: string }>>) => {
    const { email } = ForgotPasswordSchema.parse(req.body);
    const result = await forgotPassword(email);
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.post(
  "/reset-password",
  authStrictLimiter,
  async (req: Request, res: Response<ApiSuccessResponse<{ reset: true }>>) => {
    const { token, newPassword } = ResetPasswordSchema.parse(req.body);
    const result = await resetPassword(token, newPassword);
    clearAuthCookies(res);
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.get("/google", (_req: Request, res: Response) => {
  const env = getEnv();
  try {
    const stateToken = signOAuthStateToken();
    const url = getGoogleOAuthUrl(stateToken);
    setOAuthStateCookie(res, stateToken);
    res.redirect(url);
  } catch {
    res.redirect(`${env.CLIENT_ORIGIN}/login?error=google_not_configured`);
  }
});

authRouter.get("/google/callback", async (req: Request, res: Response) => {
  const env = getEnv();
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieState =
    typeof cookies?.[OAUTH_STATE_COOKIE_NAME] === "string"
      ? cookies[OAUTH_STATE_COOKIE_NAME]
      : "";

  clearOAuthStateCookie(res);

  if (!code || !state || !cookieState || state !== cookieState) {
    res.redirect(`${env.CLIENT_ORIGIN}/login?error=google_oauth_invalid_state`);
    return;
  }

  try {
    verifyOAuthStateToken(state);
    const session = await completeGoogleOAuth(code);
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.redirect(`${env.CLIENT_ORIGIN}/?auth=google_success`);
  } catch {
    res.redirect(`${env.CLIENT_ORIGIN}/login?error=google_oauth_failed`);
  }
});

authRouter.get(
  "/me",
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ user: PublicUser }>>
  ) => {
    const user = await getCurrentUser(req.auth!.userId);
    res.status(200).json({ success: true, data: { user } });
  }
);

authRouter.patch(
  "/me",
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response<ApiSuccessResponse<{ user: PublicUser }>>
  ) => {
    const input = UpdateProfileSchema.parse(req.body);
    const user = await updateCurrentUser(req.auth!.userId, input);
    res.status(200).json({ success: true, data: { user } });
  }
);
