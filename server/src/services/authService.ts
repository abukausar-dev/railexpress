import { ObjectId, type Collection } from "mongodb";
import { getEnv } from "../config/env.js";
import { getCollections } from "../db/collections.js";
import { getDb } from "../db/mongo.js";
import { AppError } from "../middlewares/errorHandler.js";
import { toPublicUser, type PublicUser } from "../types/auth.js";
import type { UserDoc } from "../types/db.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../utils/jwt.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import { generateOpaqueToken, hashToken } from "../utils/tokens.js";
import { sendAuthEmail } from "./mailer.js";

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;

export interface AuthTokensResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

function usersCollection(): Collection<UserDoc> {
  return getCollections(getDb()).users;
}

async function issueSessionTokens(
  users: Collection<UserDoc>,
  userDoc: UserDoc
): Promise<AuthTokensResult> {
  if (!userDoc._id) {
    throw new AppError(500, "USER_ID_MISSING", "User record is missing an ID");
  }

  const userId = userDoc._id.toHexString();
  const accessToken = signAccessToken({
    userId,
    email: userDoc.email,
    role: userDoc.role,
  });
  const refreshToken = signRefreshToken(userId);

  await users.updateOne(
    { _id: userDoc._id },
    {
      $set: {
        refreshTokenHash: hashToken(refreshToken),
        updatedAt: new Date(),
      },
    }
  );

  return {
    user: toPublicUser(userDoc),
    accessToken,
    refreshToken,
  };
}

async function sendVerificationLink(email: string, name: string, rawToken: string) {
  const env = getEnv();
  const verifyUrl = `${env.CLIENT_ORIGIN}/verify-email?token=${encodeURIComponent(rawToken)}`;

  await sendAuthEmail({
    to: email,
    subject: "Verify your RailExpress account",
    text: `Hi ${name},\n\nVerify your RailExpress email by opening this link (valid for 24 hours):\n${verifyUrl}\n`,
    html: `<p>Hi ${name},</p><p>Verify your RailExpress account by clicking the link below (valid for 24 hours):</p><p><a href="${verifyUrl}">Verify Email Address</a></p>`,
  });
}

async function sendPasswordResetLink(email: string, name: string, rawToken: string) {
  const env = getEnv();
  const resetUrl = `${env.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(rawToken)}`;

  await sendAuthEmail({
    to: email,
    subject: "Reset your RailExpress password",
    text: `Hi ${name},\n\nReset your RailExpress password using this link (valid for 30 minutes):\n${resetUrl}\n`,
    html: `<p>Hi ${name},</p><p>Reset your RailExpress password using the link below (valid for 30 minutes):</p><p><a href="${resetUrl}">Reset Password</a></p>`,
  });
}

export async function registerUser(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<{ user: PublicUser; message: string }> {
  const users = usersCollection();
  const existing = await users.findOne({ email: input.email });
  if (existing) {
    throw new AppError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists");
  }

  const now = new Date();
  const passwordHash = await hashPassword(input.password);
  const { rawToken, tokenHash } = generateOpaqueToken();

  const newUser: UserDoc = {
    name: input.name,
    email: input.email,
    phone: input.phone ? input.phone : null,
    passwordHash,
    emailVerified: false,
    verificationTokenHash: tokenHash,
    verificationExpiresAt: new Date(now.getTime() + VERIFICATION_TTL_MS),
    resetTokenHash: null,
    resetExpiresAt: null,
    refreshTokenHash: null,
    role: "USER",
    createdAt: now,
    updatedAt: now,
  };

  const result = await users.insertOne(newUser);
  newUser._id = result.insertedId;

  await sendVerificationLink(newUser.email, newUser.name, rawToken);

  return {
    user: toPublicUser(newUser),
    message: "Account created. Please check your email to verify your address.",
  };
}

export async function verifyEmailToken(rawToken: string): Promise<{ verified: true }> {
  const users = usersCollection();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const user = await users.findOne({
    verificationTokenHash: tokenHash,
    verificationExpiresAt: { $gt: now },
  });

  if (!user || !user._id) {
    throw new AppError(
      400,
      "INVALID_VERIFICATION_TOKEN",
      "Verification link is invalid or has expired"
    );
  }

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        emailVerified: true,
        verificationTokenHash: null,
        verificationExpiresAt: null,
        updatedAt: now,
      },
    }
  );

  return { verified: true };
}

export async function resendVerificationEmail(
  email: string
): Promise<{ message: string }> {
  const users = usersCollection();
  const user = await users.findOne({ email });

  if (user && user._id && !user.emailVerified) {
    const { rawToken, tokenHash } = generateOpaqueToken();
    const now = new Date();
    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          verificationTokenHash: tokenHash,
          verificationExpiresAt: new Date(now.getTime() + VERIFICATION_TTL_MS),
          updatedAt: now,
        },
      }
    );
    await sendVerificationLink(user.email, user.name, rawToken);
  }

  return {
    message: "If an unverified account exists for that email, a verification link has been sent.",
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<AuthTokensResult> {
  const users = usersCollection();
  const user = await users.findOne({ email: input.email });

  if (!user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (!user.passwordHash) {
    throw new AppError(
      400,
      "PASSWORD_NOT_SET",
      "This account uses Google Sign-In. Sign in with Google or reset your password."
    );
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (!user.emailVerified) {
    throw new AppError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Please verify your email address before signing in."
    );
  }

  return issueSessionTokens(users, user);
}

export async function refreshSession(
  rawRefreshToken: string
): Promise<AuthTokensResult> {
  const payload = verifyRefreshToken(rawRefreshToken);
  if (!ObjectId.isValid(payload.sub)) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
  }

  const users = usersCollection();
  const user = await users.findOne({ _id: new ObjectId(payload.sub) });
  if (!user || !user._id || !user.refreshTokenHash) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Session expired. Please sign in again.");
  }

  const incomingHash = hashToken(rawRefreshToken);
  if (incomingHash !== user.refreshTokenHash) {
    // Revoke active refresh session if token reuse is detected
    await users.updateOne(
      { _id: user._id },
      { $set: { refreshTokenHash: null, updatedAt: new Date() } }
    );
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Session is no longer valid.");
  }

  return issueSessionTokens(users, user);
}

export async function logoutUser(rawRefreshToken?: string): Promise<void> {
  if (!rawRefreshToken) return;
  try {
    const payload = verifyRefreshToken(rawRefreshToken);
    if (!ObjectId.isValid(payload.sub)) return;
    await usersCollection().updateOne(
      { _id: new ObjectId(payload.sub) },
      { $set: { refreshTokenHash: null, updatedAt: new Date() } }
    );
  } catch {
    // Ignore invalid/expired token on logout
  }
}

export async function forgotPassword(email: string): Promise<{ message: string }> {
  const users = usersCollection();
  const user = await users.findOne({ email });

  if (user && user._id) {
    const { rawToken, tokenHash } = generateOpaqueToken();
    const now = new Date();
    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          resetTokenHash: tokenHash,
          resetExpiresAt: new Date(now.getTime() + RESET_TTL_MS),
          updatedAt: now,
        },
      }
    );
    await sendPasswordResetLink(user.email, user.name, rawToken);
  }

  return {
    message: "If an account exists for that email, a password reset link has been sent.",
  };
}

export async function resetPassword(
  rawToken: string,
  newPassword: string
): Promise<{ reset: true }> {
  const users = usersCollection();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const user = await users.findOne({
    resetTokenHash: tokenHash,
    resetExpiresAt: { $gt: now },
  });

  if (!user || !user._id) {
    throw new AppError(
      400,
      "INVALID_RESET_TOKEN",
      "Password reset link is invalid or has expired"
    );
  }

  const passwordHash = await hashPassword(newPassword);
  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        emailVerified: true,
        resetTokenHash: null,
        resetExpiresAt: null,
        refreshTokenHash: null,
        updatedAt: now,
      },
    }
  );

  return { reset: true };
}

export function getGoogleOAuthUrl(stateToken: string): string {
  const env = getEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new AppError(
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google Sign-In is not configured on this server."
    );
  }

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_CALLBACK_URL,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    prompt: "select_account",
    state: stateToken,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

interface GoogleTokenResponse {
  access_token?: string;
}

interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
}

export async function completeGoogleOAuth(
  code: string
): Promise<AuthTokensResult> {
  const env = getEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new AppError(
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google Sign-In is not configured on this server."
    );
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.GOOGLE_CALLBACK_URL,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new AppError(401, "GOOGLE_AUTH_FAILED", "Failed to verify Google authorization code");
  }

  const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenData.access_token) {
    throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google did not return an access token");
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    throw new AppError(401, "GOOGLE_AUTH_FAILED", "Failed to fetch Google user profile");
  }

  const profile = (await userRes.json()) as GoogleUserInfo;
  if (!profile.email || !profile.sub) {
    throw new AppError(400, "GOOGLE_PROFILE_INCOMPLETE", "Google account email is unavailable");
  }

  const normalizedEmail = profile.email.trim().toLowerCase();
  const users = usersCollection();
  const now = new Date();

  let user: UserDoc | null = await users.findOne({
    $or: [{ googleId: profile.sub }, { email: normalizedEmail }],
  });

  if (user && user._id) {
    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          googleId: profile.sub,
          emailVerified: true,
          name: user.name || profile.name || "RailExpress Passenger",
          updatedAt: now,
        },
      }
    );
    user = await users.findOne({ _id: user._id });
  } else {
    const newUser: UserDoc = {
      name: profile.name?.trim() || "RailExpress Passenger",
      email: normalizedEmail,
      phone: null,
      passwordHash: null,
      googleId: profile.sub,
      emailVerified: true,
      role: "USER",
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await users.insertOne(newUser);
    newUser._id = inserted.insertedId;
    user = newUser;
  }

  if (!user) {
    throw new AppError(500, "USER_SAVE_FAILED", "Unable to persist Google user");
  }

  return issueSessionTokens(users, user);
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  if (!ObjectId.isValid(userId)) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid user session");
  }

  const user = await usersCollection().findOne({ _id: new ObjectId(userId) });
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User account not found");
  }

  return toPublicUser(user);
}

export async function updateCurrentUser(
  userId: string,
  input: {
    name?: string;
    phone?: string | null;
    currentPassword?: string;
    newPassword?: string;
  }
): Promise<PublicUser> {
  if (!ObjectId.isValid(userId)) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid user session");
  }

  const users = usersCollection();
  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user || !user._id) {
    throw new AppError(404, "USER_NOT_FOUND", "User account not found");
  }

  const updates: Partial<UserDoc> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) {
    updates.name = input.name;
  }
  if (input.phone !== undefined) {
    updates.phone = input.phone;
  }

  if (input.newPassword !== undefined) {
    if (user.passwordHash) {
      if (!input.currentPassword) {
        throw new AppError(
          400,
          "CURRENT_PASSWORD_REQUIRED",
          "Current password is required to set a new password"
        );
      }
      const matches = await verifyPassword(input.currentPassword, user.passwordHash);
      if (!matches) {
        throw new AppError(400, "INVALID_CURRENT_PASSWORD", "Current password is incorrect");
      }
    }
    updates.passwordHash = await hashPassword(input.newPassword);
  }

  await users.updateOne({ _id: user._id }, { $set: updates });
  const updated = await users.findOne({ _id: user._id });
  if (!updated) {
    throw new AppError(404, "USER_NOT_FOUND", "User account not found");
  }

  return toPublicUser(updated);
}
