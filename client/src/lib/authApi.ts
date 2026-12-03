import { CLIENT_ENV, apiFetch } from "@/lib/api";
import type { ApiResponse } from "@/types/api";
import type { PublicUser } from "@/types/auth";

export function getGoogleOAuthStartUrl(): string {
  return `${CLIENT_ENV.apiUrl}/api/auth/google`;
}

export async function registerAccount(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<ApiResponse<{ user: PublicUser; message: string }>> {
  return apiFetch("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function verifyEmailAccount(
  token: string
): Promise<ApiResponse<{ verified: true }>> {
  return apiFetch("/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export async function resendVerificationEmail(
  email: string
): Promise<ApiResponse<{ message: string }>> {
  return apiFetch("/api/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function loginAccount(input: {
  email: string;
  password: string;
}): Promise<ApiResponse<{ user: PublicUser }>> {
  return apiFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function refreshSession(): Promise<ApiResponse<{ user: PublicUser }>> {
  return apiFetch("/api/auth/refresh", {
    method: "POST",
  });
}

export async function logoutAccount(): Promise<ApiResponse<{ loggedOut: true }>> {
  return apiFetch("/api/auth/logout", {
    method: "POST",
  });
}

export async function forgotPasswordRequest(
  email: string
): Promise<ApiResponse<{ message: string }>> {
  return apiFetch("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordRequest(
  token: string,
  newPassword: string
): Promise<ApiResponse<{ reset: true }>> {
  return apiFetch("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, newPassword }),
  });
}

export async function fetchCurrentUserWithRefresh(): Promise<PublicUser | null> {
  try {
    const me = await apiFetch<{ user: PublicUser }>("/api/auth/me", {
      cache: "no-store",
    });
    if (me.success) {
      return me.data.user;
    }

    if (me.error.code === "UNAUTHORIZED" || me.error.code === "INVALID_TOKEN") {
      const refreshed = await refreshSession();
      if (refreshed.success) {
        return refreshed.data.user;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function updateProfile(input: {
  name?: string;
  phone?: string | null;
  currentPassword?: string;
  newPassword?: string;
}): Promise<ApiResponse<{ user: PublicUser }>> {
  return apiFetch("/api/auth/me", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
