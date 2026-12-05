import { z } from "zod";

export type UserRole = "USER" | "ADMIN";

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  role: UserRole;
}

const PasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long")
  .regex(/[A-Za-z]/, "Password must include at least one letter")
  .regex(/[0-9]/, "Password must include at least one number");

export const RegisterFormSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email address"),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\-\s]{7,20}$/, "Enter a valid phone number")
      .optional()
      .or(z.literal("")),
    password: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const LoginFormSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const ForgotPasswordFormSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const ResetPasswordFormSchema = z
  .object({
    token: z.string().trim().min(10, "Reset token is missing or invalid"),
    newPassword: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const ChangePasswordFormSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: PasswordSchema,
});
