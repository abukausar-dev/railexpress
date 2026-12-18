import { z } from "zod";

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    CLIENT_ORIGIN: z.string().url().default("http://localhost:3000"),
    MONGODB_URI: z.string().trim().min(1).optional(),
    MONGODB_DB_NAME: z.string().trim().min(1).default("railexpress"),
    BETTER_AUTH_SECRET: z
      .string()
      .min(16)
      .default("railexpress-dev-better-auth-secret-32-chars"),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:5000"),
    JWT_SECRET: z
      .string()
      .min(16)
      .default("railexpress-dev-qr-jwt-secret-min-32-chars"),
    GOOGLE_CLIENT_ID: z.string().trim().optional(),
    GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
    SMTP_HOST: z.string().trim().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.string().trim().optional(),
    EMAIL_FROM: z
      .string()
      .trim()
      .default("RailExpress <no-reply@railexpress.bd>"),
    SERVER_PUBLIC_URL: z.string().url().optional(),
    SSLCOMMERZ_STORE_ID: z.string().trim().min(1).optional(),
    SSLCOMMERZ_STORE_PASSWD: z.string().trim().min(1).optional(),
    SSLCOMMERZ_IS_LIVE: z
      .enum(["true", "false"])
      .optional()
      .transform((val) => val === "true"),
    STRIPE_SECRET_KEY: z.string().trim().min(1).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().trim().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (!process.env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["BETTER_AUTH_SECRET"],
          message:
            "BETTER_AUTH_SECRET must be explicitly set (32+ chars) in production",
        });
      }
      if (!process.env.JWT_SECRET || env.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_SECRET"],
          message: "JWT_SECRET must be explicitly set (32+ chars) in production",
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof EnvSchema>;

export function getEnv(): ServerEnv {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid server environment configuration: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`
    );
  }
  return parsed.data;
}
