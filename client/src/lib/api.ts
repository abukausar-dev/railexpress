import type { ApiResponse, HealthResponse } from "@/types/api";

export const CLIENT_ENV = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000",
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "RailExpress",
} as const;

export async function apiFetch<T>(
  path: string,
  init?: RequestInit
): Promise<ApiResponse<T>> {
  const url = `${CLIENT_ENV.apiUrl}${path}`;
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await res.json()) as ApiResponse<T>;
  return payload;
}

export async function fetchApiHealth(): Promise<ApiResponse<HealthResponse>> {
  return apiFetch<HealthResponse>("/api/health", { cache: "no-store" });
}
