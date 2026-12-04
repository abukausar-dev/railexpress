# Implementation Plan — RailExpress

Ordered engineering milestones aligning the codebase with `docs/product/` and `docs/architecture/`.

---

## Milestone M2: Auth Migration (Better Auth + JWT) & DB Schema Alignment
- **Server:**
  - Install `better-auth` (and `jose` if verifying JWKS JWTs).
  - Configure `betterAuth` with `mongodbAdapter(db)`, `requireEmailVerification: true`, `sendVerificationEmail` / `sendResetPassword` via `mailer.ts`, Google OAuth2 provider, `additionalFields` (`phone`, protected `role`), and the `jwt()` plugin.
  - Mount `toNodeHandler(auth)` at `/api/auth` before `express.json()`.
  - Update `requireAuth` middleware to resolve Better Auth session (`auth.api.getSession`) or Bearer JWT (`jwt` plugin JWKS), plus `requireVerifiedEmail` and `requireAdmin`.
  - Add `PATCH /api/profile` (and retire legacy Phase 4 custom auth routes/files).
  - Update `server/src/types/db.ts`, `collections.ts`, `indexes.ts`, and `seed.ts` with `seat_holds` (`userId` unique + TTL), `CANCELLED_BY_USER | CANCELLED_BY_ADMIN`, and `TIMED_OUT` payment status.
- **Client:**
  - Replace custom `authApi.ts` calls with `createAuthClient` (`better-auth/react` + `jwtClient` if needed) wired to `NEXT_PUBLIC_API_URL`.
  - Update `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/profile`, and `AuthProvider` / `Navbar`.

---

## Milestone M3: Multi-Stop Search & 3D Cutaway Coach Seat Map
- **Server:**
  - `GET /api/stations` — active station catalog.
  - `GET /api/trains/search` — validates `7–10` day advance window, `from !== to`, matches `fromStopIndex < toStopIndex`, computes `boardingDepartureAt` (`Asia/Dhaka`), `bookable` (`>= 30m`), distance-based `BDT` fares, and live segment seat counts.
  - `GET /api/trips/:tripId/seats` — returns coach layouts and computed segment statuses (`AVAILABLE | LOCKED | BOOKED | BLOCKED`).
- **Client:**
  - Live `/search` results page with intermediate stop timelines and class availability.
  - `/trips/[tripId]` interactive **Three.js 3D cutaway coach** with directly clickable 3D seat meshes, coach switcher (`KA`/`KHA`/`GA`/`GHA`), and a stateful **2D Seat-Grid toggle**.

---

## Milestone M4: Atomic Seat Holds, Simulated Checkout, PNR E-Ticket & Cancellation
- **Server:**
  - `POST /api/holds`, `GET /api/holds/active`, `DELETE /api/holds/:holdId` — atomic `seat_holds` + `trips.findOneAndUpdate` locking (max `6` seats, `1` hold/user, `10m` TTL, `30m` cutoff, lazy expired lock pruning).
  - `PaymentGateway` interface + `SimulatedPaymentGateway` (`SUCCESS | FAILED | TIMEOUT`) with `idempotencyKey` protection.
  - `POST /api/bookings/checkout` — ACID transaction confirming booking, generating unique `PNR` + **signed QR JWT**, persisting `payments`, and clearing `seat_holds`.
  - `GET /api/bookings`, `GET /api/bookings/:pnr`, `GET /api/bookings/verify` (public PNR + contact or QR JWT), `POST /api/bookings/:pnr/cancel` (`>= 2h` boarding cutoff + tiered refunds `90%`/`75%`/`50%`).
- **Client:**
  - `/checkout` page with live 10-minute countdown timer, per-seat passenger form (`Name`, `Age`, `Gender`, `Phone/Email`, optional `NID/Passport`), payment outcome simulator, and retry flow.
  - `/bookings`, `/bookings/[pnr]` (printable E-Ticket with QR code), and `/verify-pnr` public verifier.

---

## Milestone M5: Operations Admin Console & Production Hardening
- **Server:**
  - `/api/admin/*` (`requireAuth` + `requireAdmin`): analytics KPIs, stations/trains/trips CRUD, seat maintenance block/unblock, trip cancellation (ACID 100% refund batch update), bookings search, and immutable `audit_logs`.
- **Client:**
  - `/admin` dashboard guarded by `ADMIN` role with analytics cards and management tabs.
- **Hardening:** Rate limiters on holds/checkout/verify, full concurrency & E2E verification, and final documentation update.
