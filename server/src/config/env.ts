import { z } from "zod";

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    CLIENT_ORIGIN: z.string().url().default("http://localhost:3000"),
    MONGODB_URI: z.string().trim().min(1).optional(),
    MONGODB_DB_NAME: z.string().trim().min(1).default("railexpress"),
    JWT_SECRET: z
      .string()
      .min(16)
      .default("railexpress-dev-access-secret-minimum-32-chars"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(16)
      .default("railexpress-dev-refresh-secret-minimum-32-chars"),
    GOOGLE_CLIENT_ID: z.string().trim().optional(),
    GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
    GOOGLE_CALLBACK_URL: z
      .string()
      .url()
      .default("http://localhost:5000/api/auth/google/callback"),
    SMTP_HOST: z.string().trim().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.string().trim().optional(),
    EMAIL_FROM: z
      .string()
      .trim()
      .default("RailExpress <no-reply@railexpress.bd>"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (!process.env.JWT_SECRET || env.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_SECRET"],
          message: "JWT_SECRET must be explicitly set (32+ chars) in production",
        });
      }
      if (!process.env.JWT_REFRESH_SECRET || env.JWT_REFRESH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message:
            "JWT_REFRESH_SECRET must be explicitly set (32+ chars) in production",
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
