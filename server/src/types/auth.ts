import { z } from "zod";
import type { UserDoc, UserRole } from "./db.js";

const PasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\-\s]{7,20}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
  password: PasswordSchema,
});

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const VerifyEmailSchema = z.object({
  token: z.string().trim().min(10, "Verification token is required"),
});

export const ResendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const ResetPasswordSchema = z.object({
  token: z.string().trim().min(10, "Reset token is required"),
  newPassword: PasswordSchema,
});

export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\-\s]{7,20}$/, "Enter a valid phone number")
      .nullable()
      .optional(),
    currentPassword: z.string().min(1).optional(),
    newPassword: PasswordSchema.optional(),
  })
  .refine(
    (data) =>
      Boolean(
        data.name !== undefined ||
          data.phone !== undefined ||
          data.newPassword !== undefined
      ),
    { message: "Provide at least one field to update" }
  );

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  role: UserRole;
  hasPassword: boolean;
  googleLinked: boolean;
  createdAt: string;
}

export function toPublicUser(doc: UserDoc): PublicUser {
  return {
    id: doc._id ? doc._id.toHexString() : "",
    name: doc.name,
    email: doc.email,
    phone: doc.phone ?? null,
    emailVerified: doc.emailVerified,
    role: doc.role,
    hasPassword: Boolean(doc.passwordHash),
    googleLinked: Boolean(doc.googleId),
    createdAt: doc.createdAt.toISOString(),
  };
}
