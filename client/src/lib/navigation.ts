import type { SeatSelectionState } from "./seatSelection";

const SEAT_DRAFT_PREFIX = "railexpress:seat-draft:";

/**
 * Validates a ?next= redirect target so only safe same-origin relative paths
 * (starting with a single `/`) are accepted — blocks open redirects (`//evil.com`, `https://...`).
 */
export function getSafeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  if (/[\r\n]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function buildLoginRedirectUrl(nextPath: string): string {
  const safe = getSafeNextPath(nextPath);
  if (!safe) return "/login";
  return `/login?next=${encodeURIComponent(safe)}`;
}

export function getDefaultPostLoginPath(role?: string | null): string {
  return role === "ADMIN" ? "/admin" : "/bookings";
}

export function savePendingSeatSelection(
  tripKey: string,
  selection: SeatSelectionState,
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${SEAT_DRAFT_PREFIX}${tripKey}`,
      JSON.stringify(selection),
    );
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function consumePendingSeatSelection(
  tripKey: string,
): SeatSelectionState | null {
  if (typeof window === "undefined") return null;
  try {
    const key = `${SEAT_DRAFT_PREFIX}${tripKey}`;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    window.sessionStorage.removeItem(key);
    const parsed = JSON.parse(raw) as Partial<SeatSelectionState>;
    if (
      parsed &&
      Array.isArray(parsed.seatIds) &&
      parsed.seatIds.every((s) => typeof s === "string")
    ) {
      return {
        coachCode: typeof parsed.coachCode === "string" ? parsed.coachCode : null,
        seatIds: parsed.seatIds,
      };
    }
    return null;
  } catch {
    return null;
  }
}
