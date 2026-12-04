# Test Strategy — RailExpress

All automated suites run independently inside `server/` and `client/` using **Vitest** (plus **Supertest** on `server/`).

---

## 1. Unit Tests
- **Segment & Pricing Engine (`server/`):**
  - `segmentsOverlap`: adjacent `[0, 1)` vs `[1, 3)` (no conflict), partial `[0, 2)` vs `[1, 3)` (conflict), containment `[0, 3)` vs `[1, 2)` (conflict).
  - Boarding-stop cutoffs: `29m` vs `31m` before boarding departure (`30m` booking cutoff); `119m` vs `121m` (`2h` cancellation cutoff).
  - Tiered refunds: `>= 48h` (90%), `24h–<48h` (75%), `2h–<24h` (50%), `< 2h` (rejected), admin trip cancel (100%).
  - Distance-based `BDT` fare calculation per `SeatClass`.
- **Client Validation & Helpers (`client/`):**
  - Search schema (`from !== to`, `7–10` day date window), max `6` seat limit, passenger form schema, `formatBDT()`, and refund preview math.

## 2. HTTP Integration & RBAC Tests (`server/`, Vitest + Supertest)
- **Better Auth + JWT:** Register → email verify → sign-in cookie session → JWT Bearer token via `/api/auth/token` → password reset → Google OAuth state validation → `401` unauthenticated / `403` unverified / `403` non-admin.
- **Search & Availability:** Multi-stop search accuracy (`Stop 0 → Stop 1` booked leaves `Stop 1 → Stop 3` available while `Stop 0 → Stop 2` shows booked).
- **Simulated Checkout & Cancellation:** `FAILED` / `TIMED_OUT` preserves `seat_holds` for retry; duplicate `idempotencyKey` returns idempotent result; whole-PNR cancel frees segments; public PNR verification masks PII.
- **Admin Operations:** Non-admin `403`; admin block seat prevents hold; admin cancel trip invalidates holds and marks confirmed PNRs `100%` refundable.

## 3. Concurrency & Contention Tests (Critical Proof Point)
- Execute `Promise.all` parallel `POST /api/holds` requests against the same `(tripId, seatId)` on overlapping segments: assert **exactly 1 succeeds (`201`)** and all others receive `409 SEAT_CONFLICT`.
- Execute parallel hold requests by the **same user** on two different trips: assert `1` succeeds and the second fails with `409 ACTIVE_HOLD_EXISTS`.

## 4. Build, Static & Manual E2E Checks
- **Commands in both `server/` and `client/`:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
- **Manual Browser Verification:** Test Three.js 3D cutaway seat picking + 2D toggle on desktop & mobile viewports, live countdown expiry, payment retry, printable QR e-ticket, and admin trip cancellation.
