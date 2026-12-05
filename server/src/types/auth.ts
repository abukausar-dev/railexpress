import { z } from "zod";
import type { UserRole } from "./db.js";

export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\-\s]{7,20}$/, "Enter a valid phone number")
      .nullable()
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.phone !== undefined, {
    message: "Provide at least one field to update",
  });

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  role: UserRole;
}
