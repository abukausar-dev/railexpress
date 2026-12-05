import { inferAdditionalFields, jwtClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { CLIENT_ENV, apiFetch } from "@/lib/api";
import type { ApiResponse } from "@/types/api";
import type { PublicUser } from "@/types/auth";

export const authClient = createAuthClient({
  baseURL: CLIENT_ENV.apiUrl,
  basePath: "/api/auth",
  fetchOptions: {
    credentials: "include",
  },
  plugins: [
    inferAdditionalFields({
      user: {
        phone: { type: "string", required: false },
        role: { type: "string", required: false },
      },
    }),
    jwtClient(),
  ],
});

export async function updateUserProfile(input: {
  name?: string;
  phone?: string | null;
}): Promise<ApiResponse<{ user: PublicUser }>> {
  return apiFetch("/api/profile", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
