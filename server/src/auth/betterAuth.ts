import { betterAuth, type BetterAuthOptions } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { getEnv } from "../config/env.js";
import { getDb, getMongoClient } from "../db/mongo.js";
import { sendAuthEmail } from "../services/mailer.js";

const VERIFICATION_EXPIRES_SEC = 24 * 60 * 60;
const RESET_EXPIRES_SEC = 30 * 60;

export type RailExpressAuth = ReturnType<typeof createAuth>;

let cachedAuth: RailExpressAuth | null = null;

export function createAuth(databaseOverride?: BetterAuthOptions["database"]) {
  const env = getEnv();

  const database =
    databaseOverride ??
    mongodbAdapter(getDb(), {
      client: getMongoClient(),
    });

  const socialProviders =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          },
        }
      : undefined;

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    trustedOrigins: [env.CLIENT_ORIGIN],
    database,
    user: {
      additionalFields: {
        phone: {
          type: "string",
          required: false,
          input: true,
        },
        role: {
          type: "string",
          required: false,
          defaultValue: "USER",
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: RESET_EXPIRES_SEC,
      async sendResetPassword({ user, token }) {
        const resetUrl = `${env.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
        await sendAuthEmail({
          to: user.email,
          subject: "Reset your RailExpress password",
          text: `Hi ${user.name},\n\nReset your RailExpress password using this link (valid for 30 minutes):\n${resetUrl}\n`,
          html: `<p>Hi ${user.name},</p><p>Reset your RailExpress password using the link below (valid for 30 minutes):</p><p><a href="${resetUrl}">Reset Password</a></p>`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: VERIFICATION_EXPIRES_SEC,
      async sendVerificationEmail({ user, token }) {
        const verifyUrl = `${env.CLIENT_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
        await sendAuthEmail({
          to: user.email,
          subject: "Verify your RailExpress account",
          text: `Hi ${user.name},\n\nVerify your RailExpress email by opening this link (valid for 24 hours):\n${verifyUrl}\n`,
          html: `<p>Hi ${user.name},</p><p>Verify your RailExpress account by clicking the link below (valid for 24 hours):</p><p><a href="${verifyUrl}">Verify Email Address</a></p>`,
        });
      },
    },
    ...(socialProviders ? { socialProviders } : {}),
    advanced: {
      useSecureCookies: env.NODE_ENV === "production",
      defaultCookieAttributes: {
        sameSite: env.NODE_ENV === "production" ? "none" : "lax",
        secure: env.NODE_ENV === "production",
        httpOnly: true,
      },
    },
    plugins: [
      jwt({
        jwt: {
          expirationTime: "15m",
          definePayload: ({ user }) => ({
            sub: user.id,
            email: user.email,
            emailVerified: user.emailVerified,
            role: (user.role as string | undefined) ?? "USER",
            name: user.name,
          }),
        },
      }),
    ],
  });
}

export function getAuth(): RailExpressAuth {
  if (!cachedAuth) {
    cachedAuth = createAuth();
  }
  return cachedAuth;
}

export function resetAuthCache(): void {
  cachedAuth = null;
}
