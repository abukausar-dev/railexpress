# Engineering Task Breakdown — RailExpress

Hierarchy: **Epic → Feature → User Story → Task → Subtask**

---

## Dependency Graph & Parallel Execution Rules

```mermaid
flowchart LR
    T101["TSK-0101 (DONE)"] --> T102["TSK-0102 (DONE)"]
    T102 --> T103["TSK-0103 (DONE)"]
    T103 --> T201["TSK-0201 (DONE)"]
    T201 --> T202["TSK-0202 (DONE)"]
    T201 --> T203["TSK-0203 (DONE)"]
    T103 --> T301["TSK-0301 (DONE)"]
    T103 --> T302["TSK-0302 (DONE)"]
    T301 --> T303["TSK-0303 (DONE)"]
    T302 --> T304["TSK-0304 (DONE)"]
    T201 --> T401["TSK-0401 (DONE)"]
    T103 --> T401
    T401 --> T402["TSK-0402 (DONE)"]
    T401 --> T403["TSK-0403 (DONE)"]
    T402 --> T403
    T304 --> T404["TSK-0404 (DONE)"]
    T403 --> T404
    T403 --> T501["TSK-0501: Passenger Cancel API"]
    T501 --> T502["TSK-0502: Passenger Dashboard UI"]
    T201 --> T601["TSK-0601: Admin Catalog APIs"]
    T403 --> T602["TSK-0602: Admin Ops & Cancel APIs"]
    T601 --> T603["TSK-0603: Admin Dashboard UI"]
    T602 --> T603
    T502 --> T701["TSK-0701: Concurrency & E2E Hardening"]
    T603 --> T701
```

### Safe Parallel Lanes *(Non-Conflicting File Ownership)*
| Parallel Group | Agent A (`server/`) | Agent B (`client/`) | Why Safe (Zero File Overlap) |
| --- | --- | --- | --- |
| **Lane 1 (After `TSK-0103`)** | `TSK-0201` (Better Auth server) | `TSK-0303` (Client `/search` shell using `API_SPECIFICATION.md` DTOs) | Server edits `server/src/auth/*` & `middlewares/`; Client edits `client/src/app/search/*` & `components/search/*` |
| **Lane 2 (After `TSK-0201` & `TSK-0301`)** | `TSK-0302` (`trips/:id/seats` API) | `TSK-0202` (Better Auth client migration) | Server edits `server/src/routes/trips.ts`; Client edits `client/src/lib/auth*` & `app/login..profile` |
| **Lane 3 (After `TSK-0302` & `TSK-0401`)** | `TSK-0402` + `TSK-0403` (Payment & Checkout API) | `TSK-0304` (3D Cutaway Coach + 2D Toggle UI) | Server edits `server/src/services/payment/*` & `bookings*`; Client edits `client/src/components/three/*` & `app/trips/*` |
| **Lane 4 (After `TSK-0403`)** | `TSK-0501` + `TSK-0601` + `TSK-0602` (Cancel & Admin APIs) | `TSK-0404` (Checkout, QR E-Ticket & Verify PNR UI) | Server edits `server/src/routes/admin*` & `bookings*`; Client edits `client/src/app/checkout*` & `bookings*` |

---

## EP-01: Repository & Database Foundation *(Planning Areas 1 & 2)*

### FT-01: Standalone Monorepo-Free Foundation *(US-001..US-010 enabler)*
- **TSK-0101 — Standalone Client & Server Foundation**
  - **Objective:** Establish independent `client/` (Next.js 15 + Tailwind v4 + Three.js) and `server/` (Express 5 + Zod) apps with `/api/health`.
  - **Dependencies:** None
  - **Scope:** Standalone package manifests, TypeScript strict configs, ESLint, Vitest + Supertest, `/api/health`, landing 3D hero shell.
  - **Out of scope:** Database persistence, authentication, booking endpoints.
  - **Expected file areas:** `client/src/app/page.tsx`, `client/src/components/three/*`, `server/src/app.ts`, `server/src/routes/health.ts`.
  - **Acceptance criteria:** `client/` and `server/` build, lint, typecheck, and pass smoke tests independently.
  - **Testing requirements:** Vitest + Supertest `/api/health` and client helper tests.
  - **Priority:** `P0`
  - **Status:** `DONE` (`b0dc466`, `f2a3487`)
  - **Subtasks:**
    - `ST-0101-1` Configure standalone `server/` and `client/` packages (`DONE`).
    - `ST-0101-2` Implement `/api/health` and 3D hero shell (`DONE`).

### FT-02: MongoDB Connection, Indexes & Seed Baseline *(US-001, US-008 enabler)*
- **TSK-0102 — MongoDB Singleton, Segment Helpers & Seed Script**
  - **Objective:** Connect native `mongodb` driver, initialize core indexes, implement segment overlap math, and seed synthetic Bangladesh stations/trains/trips.
  - **Dependencies:** `TSK-0101` (`DONE`)
  - **Scope:** `mongo.ts`, `indexes.ts`, `collections.ts`, `segments.ts`, `seed.ts`.
  - **Out of scope:** `seat_holds` collection, Better Auth collections, runtime REST endpoints.
  - **Expected file areas:** `server/src/db/*`, `server/src/types/db.ts`, `server/src/utils/segments.ts`.
  - **Acceptance criteria:** `pnpm seed` runs idempotently; segment overlap unit tests pass.
  - **Testing requirements:** Unit tests for `[a, b)` overlap, fare rounding, and seat generation.
  - **Priority:** `P0`
  - **Status:** `DONE` (`1fabace`)
  - **Subtasks:**
    - `ST-0102-1` Create MongoDB singleton and graceful shutdown (`DONE`).
    - `ST-0102-2` Write segment overlap & fare calculation helpers + `seed.ts` (`DONE`).

### FT-03: Schema & Cutoff Alignment for Approved MVP *(US-001, US-005, US-007, US-009)*
- **TSK-0103 — Align DB Types, `seat_holds` Collection & Boarding-Stop Cutoffs**
  - **Objective:** Update database types, collection indexes, and time/refund utilities to match the finalized `DATABASE_DESIGN.md` and `REQUIREMENTS.md` contracts.
  - **Dependencies:** `TSK-0102` (`DONE`)
  - **Scope:** Add `SeatHoldDoc` (`seat_holds` collection with `{ userId: 1 }` unique, `{ holdId: 1 }` unique, `{ expiresAt: 1 }` TTL), update `BookingStatus` (`CONFIRMED | CANCELLED_BY_USER | CANCELLED_BY_ADMIN`), update `PaymentStatus` (`PENDING | PAID | FAILED | TIMED_OUT | REFUNDED`), add `holdId` on `PaymentDoc` and `SeatSegmentReservation`, and implement `Asia/Dhaka` boarding-stop cutoff (`30m` / `2h`) + refund tier helpers.
  - **Out of scope:** HTTP routes, Better Auth migration, UI pages.
  - **Expected file areas:** `server/src/types/db.ts`, `server/src/db/collections.ts`, `server/src/db/indexes.ts`, `server/src/utils/segments.ts`, `server/tests/segments.test.ts`.
  - **Acceptance criteria:** `ensureDatabaseIndexes()` includes all `seat_holds` and `payments.holdId` indexes; cutoff helpers accurately reject `< 30m` booking and `< 2h` cancellation relative to boarding stop departure (`UTC+06:00`); refund tiers return `90% / 75% / 50% / 100%`.
  - **Testing requirements:** Vitest boundary unit tests (`29m` vs `31m`, `119m` vs `121m`, `23h` vs `24h` vs `48h`).
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0103-1` Add `SeatHoldDoc`, updated `BookingStatus` / `PaymentStatus`, and `holdId` fields in `server/src/types/db.ts` (`DONE`).
    - `ST-0103-2` Register `seat_holds` in `collections.ts` and add unique/TTL indexes in `indexes.ts` (`DONE`).
    - `ST-0103-3` Implement boarding-stop departure timestamp, `30m` booking cutoff, `2h` cancel cutoff, and tiered refund helpers + Vitest unit tests (`DONE`).

---

## EP-02: Authentication & Role Enforcement *(Planning Area 3 — US-004)*

### FT-04: Server Better Auth + JWT Hybrid Migration *(FR-005, FR-006, NFR-003)*
- **TSK-0201 — Replace Custom Server Auth with Better Auth + `jwt` Plugin**
  - **Objective:** Mount Better Auth (`toNodeHandler`) with the MongoDB adapter and `jwt` plugin on Express 5, replacing the legacy custom auth routes while supporting both `httpOnly` browser sessions and Bearer JWTs.
  - **Dependencies:** `TSK-0103`
  - **Scope:** Install `better-auth` (and `jose` if needed for JWKS verification); configure `server/src/auth/betterAuth.ts` (email/password, `requireEmailVerification: true`, `mailer.ts` verification & reset hooks, Google OAuth2, `phone` & protected `role` `additionalFields`, `jwt()` plugin); mount `/api/auth` before `express.json()`; update `requireAuth`, `requireVerifiedEmail`, `requireAdmin`; add `PATCH /api/profile`; remove obsolete `authService.ts` / `routes/auth.ts` / `utils/jwt.ts` / `utils/tokens.ts`.
  - **Out of scope:** Client UI pages (`TSK-0202`), booking/admin business endpoints.
  - **Expected file areas:** `server/package.json`, `server/src/config/env.ts`, `server/src/auth/*`, `server/src/middlewares/auth.ts`, `server/src/routes/profile.ts`, `server/src/app.ts`, `server/tests/auth.test.ts`.
  - **Acceptance criteria:** Public signup cannot set `role: "ADMIN"`; unverified users cannot obtain booking access (`403 EMAIL_NOT_VERIFIED`); `/api/auth/token` & `/api/auth/jwks` issue valid JWTs; `requireAuth` accepts valid Better Auth cookie sessions and Bearer JWTs; `requireAdmin` returns `403` for `USER`.
  - **Testing requirements:** Vitest + Supertest tests covering signup, verification gate, session cookie auth, Bearer JWT RBAC (`401`/`403`/`200`), and profile update.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0201-1` Install `better-auth` and `jose`, configure `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` in `env.ts` & `.env.example` (`DONE`).
    - `ST-0201-2` Implement `betterAuth` instance with MongoDB adapter, mailer hooks, Google OAuth2, and `jwt` plugin; mount `toNodeHandler` in `app.ts` (`DONE`).
    - `ST-0201-3` Update `requireAuth`, `requireVerifiedEmail`, `requireAdmin`, add `GET`/`PATCH /api/profile`, and remove legacy custom auth files (`DONE`).
    - `ST-0201-4` Rewrite `server/tests/auth.test.ts` to verify Better Auth + JWT + RBAC behavior (`DONE`).

### FT-05: Client Better Auth Integration *(US-004)*
- **TSK-0202 — Migrate Client AuthContext, Navbar & Auth Pages to Better Auth React Client**
  - **Objective:** Connect `client/` auth flows to Better Auth endpoints using `better-auth/react`.
  - **Dependencies:** `TSK-0201`
  - **Scope:** Install `better-auth` in `client/`; configure `createAuthClient` (`client/src/lib/authClient.ts`); update `AuthProvider`, `Navbar`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, and `/profile` (`PATCH /api/profile`).
  - **Out of scope:** Train search, 3D coach seat picker, checkout.
  - **Expected file areas:** `client/package.json`, `client/src/lib/authClient.ts`, `client/src/components/AuthProvider.tsx`, `client/src/components/Navbar.tsx`, `client/src/app/(auth pages)/*`.
  - **Acceptance criteria:** Users can register, trigger verification email, verify, sign in/out, trigger password reset, launch Google OAuth, and update profile name/phone.
  - **Testing requirements:** Client `typecheck`, `lint`, `vitest` form validation tests, and `next build`.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0202-1` Add `better-auth/react` client and update `AuthProvider` + `Navbar` (`DONE`).
    - `ST-0202-2` Wire `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, and `/profile` to Better Auth client actions (`DONE`).

### FT-06: Seeded Demo Users Alignment *(US-004, US-008)*
- **TSK-0203 — Align `seed.ts` Demo Accounts with Better Auth Schema**
  - **Objective:** Ensure seeded `admin@railexpress.bd` and `passenger@railexpress.bd` accounts work seamlessly with Better Auth sign-in.
  - **Dependencies:** `TSK-0103`, `TSK-0201`
  - **Scope:** Update `seed.ts` to create/upsert demo users via Better Auth internal API or compatible `user` + `account` (`providerId: "credential"`) records with `emailVerified: true` and `role: "ADMIN" | "USER"`.
  - **Out of scope:** Public registration UI, production user migration.
  - **Expected file areas:** `server/src/db/seed.ts`.
  - **Acceptance criteria:** Running `pnpm seed` twice creates no duplicates, and both demo accounts can log in via Better Auth `/api/auth/sign-in/email`.
  - **Testing requirements:** Seed user helper verification in `server/tests/`.
  - **Priority:** `P1`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0203-1` Update `seed.ts` user seeding for Better Auth `user` + `account` collections (`DONE` — extracted idempotent `seedDemoUsers` helper and verified in `auth.test.ts`).

---

## EP-03: Multi-Stop Search & 3D/2D Coach Seat Inventory *(Planning Areas 4–8 — US-001, US-002)*

### FT-07: Station & Multi-Stop Search API *(FR-001, FR-002, FR-003)*
- **TSK-0301 — Implement `GET /api/stations` & `GET /api/trains/search`**
  - **Objective:** Serve active Bangladesh stations and multi-stop trip search with distance-based `BDT` segment fares, 7–10 day horizon validation, 30-min boarding cutoff status, and live segment availability counts.
  - **Dependencies:** `TSK-0103`
  - **Scope:** Zod query validation (`from !== to`, `date` in 7–10 day window), stop-order matching (`fromStopIndex < toStopIndex`), computing `boardingDepartureAt`, `bookable`, `durationMinutes`, stop timeline, and per-class available seat count + `fareBDT`.
  - **Out of scope:** Admin station/train mutations (`TSK-0601`), seat locking (`TSK-0401`).
  - **Expected file areas:** `server/src/routes/stations.ts`, `server/src/routes/trains.ts`, `server/src/services/searchService.ts`, `server/src/types/search.ts`, `server/tests/search.test.ts`.
  - **Acceptance criteria:** Intermediate legs (e.g., `DAC → BB`, `BB → CGP`) return accurate segment distances/fares and exclude trips whose boarding stop departed or is `< 30m` away (or flag `bookable: false` cleanly per spec).
  - **Testing requirements:** Vitest + Supertest tests for invalid dates, `from === to`, intermediate leg matching, and multi-stop seat count updates when a sub-leg is booked.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0301-1` Add Zod search DTOs and `GET /api/stations` (`DONE`).
    - `ST-0301-2` Implement multi-stop segment search service and `GET /api/trains/search` + tests (`DONE`).

### FT-08: Trip Coach & Seat Availability API *(FR-004)*
- **TSK-0302 — Implement `GET /api/trips/:tripId/seats`**
  - **Objective:** Return coach-by-coach seat geometry (`row`, `col`, `isWindow`) and live segment statuses (`AVAILABLE | LOCKED | BOOKED | BLOCKED`) for `[fromStop, toStop)`.
  - **Dependencies:** `TSK-0103`, `TSK-0301`
  - **Scope:** Validate `tripId`, `fromStop`, `toStop`; compute segment status ignoring expired `LOCKED` entries (`expiresAt <= now`); return segment fares per class.
  - **Out of scope:** Creating/releasing seat locks (`TSK-0401`).
  - **Expected file areas:** `server/src/routes/trips.ts`, `server/src/services/tripSeatService.ts`, `server/tests/search.test.ts`.
  - **Acceptance criteria:** Returns `400` on invalid stop indices, `404` on unknown trip, and accurate status per seat for the exact requested leg.
  - **Testing requirements:** Supertest verification comparing overlapping vs. non-overlapping stop queries on the same trip.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0302-1` Implement `tripSeatService` grouping seats by coach with segment availability (`DONE`).
    - `ST-0302-2` Mount `GET /api/trips/:tripId/seats` and add Supertest coverage (`DONE`).

### FT-09: Client Multi-Stop Search Results UI *(US-001)*
- **TSK-0303 — Wire Search Widget to `/search` Results & Stop Timeline UI**
  - **Objective:** Connect homepage `SearchWidget` to a dedicated `/search` page showing matching trains, intermediate stop timelines, class fares in `৳`, and "Select Seats" actions.
  - **Dependencies:** `API_SPECIFICATION.md` (can run in parallel with server tasks `TSK-0201`/`TSK-0301`)
  - **Scope:** Client search types & API helper, `/search` route (`Suspense`-wrapped `useSearchParams`), loading/empty/error states, expandable stop timeline drawer.
  - **Out of scope:** 3D coach rendering (`TSK-0304`), checkout (`TSK-0404`).
  - **Expected file areas:** `client/src/types/search.ts`, `client/src/lib/searchApi.ts`, `client/src/components/SearchWidget.tsx`, `client/src/app/search/page.tsx`.
  - **Acceptance criteria:** Submitting search navigates to `/search?from=...&to=...&date=...`, displays station names from `/api/stations`, renders segment fares and seat counts, and links each result to `/trips/[tripId]?fromStop=...&toStop=...`.
  - **Testing requirements:** Client Vitest query-builder tests + `typecheck`, `lint`, `next build`.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0303-1` Add client station/search DTOs and `searchApi.ts` (`DONE`).
    - `ST-0303-2` Update `SearchWidget` navigation, dual Light/Dark modern UI theme, and `/search` results + timeline UI (`DONE`).

### FT-10: Interactive 3D Cutaway Coach & 2D Toggle *(US-002, FR-004, NFR-004)*
- **TSK-0304 — Build Interactive 3D Cutaway Coach with Clickable Seats & 2D Grid Toggle**
  - **Objective:** Build `/trips/[tripId]` allowing users to switch coaches (`KA`, `KHA`, `GA`, `GHA`), click seats directly in a Three.js 3D cutaway coach (or toggle to a 2D seat grid), enforce max `6` selected seats, and initiate a seat hold.
  - **Dependencies:** `TSK-0302`, `TSK-0303`
  - **Scope:** Dynamic `ssr: false` Three.js cutaway coach (`CoachCutawayScene.tsx`), clickable 3D seat meshes colored by `AVAILABLE / LOCKED / BOOKED / BLOCKED / SELECTED`, hover tooltips, stateful 2D grid component (`SeatGrid2D.tsx`), selection summary bar (`<= 6` seats, `BDT` subtotal, auth redirect if guest).
  - **Out of scope:** Payment checkout form (`TSK-0404`).
  - **Expected file areas:** `client/src/components/three/CoachCutawayScene.tsx`, `client/src/components/trips/SeatGrid2D.tsx`, `client/src/components/trips/CoachSelectorWorkspace.tsx`, `client/src/app/trips/[tripId]/page.tsx`.
  - **Acceptance criteria:** Clicking seats in 3D or 2D updates the same selection state (`max 6`), switching 3D ↔ 2D preserves selection, WebGL failure degrades cleanly to 2D, and unauthenticated users are guided to `/login` before locking.
  - **Testing requirements:** Unit tests for max-6-seat guard and selection state helpers + `next build`.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0304-1` Build Three.js cutaway coach interior with camera presets, hover HUD, Light/Dark themes & WebGL fallback (`DONE`).
    - `ST-0304-2` Build `SeatGrid2D`, coach tabs, max-6-seat single-class selection bar, and `/trips/[tripId]` page (`DONE`).

---

## EP-04: Seat Locking, Simulated Checkout & PNR E-Ticket *(Planning Areas 9–12 — US-003, US-005, US-006)*

### FT-11: Atomic 10-Min Seat Hold Engine *(FR-007, FR-008, NFR-001)*
- **TSK-0401 — Implement `POST /api/holds`, `GET /api/holds/active` & `DELETE /api/holds/:holdId`**
  - **Objective:** Atomically lock 1–6 non-overlapping seats for 10 minutes while enforcing 1 active hold per verified user and the 30-min boarding-stop cutoff.
  - **Dependencies:** `TSK-0103`, `TSK-0201`
  - **Scope:** Transaction/atomic `seat_holds` insert (`userId` unique; purge user's expired hold if present) + `trips.findOneAndUpdate` checking `!blocked` and `$nor` overlapping active reservations (`LOCKED` with `expiresAt > now` or `BOOKED`), lazy `$pull` of expired locks, `GET /api/holds/active`, owner-guarded `DELETE /api/holds/:holdId`.
  - **Out of scope:** Checkout confirmation (`TSK-0403`), admin trip cancellation (`TSK-0602`).
  - **Expected file areas:** `server/src/services/holdService.ts`, `server/src/routes/holds.ts`, `server/src/types/booking.ts`, `server/tests/holds.test.ts`.
  - **Acceptance criteria:** Enforces `emailVerified === true`, `1..6` seats, `>= 30m` boarding cutoff, `1` active hold/user (`409 ACTIVE_HOLD_EXISTS`), non-overlapping reuse succeeds, and parallel overlapping lock requests yield exactly 1 winner and `409 SEAT_CONFLICT` for losers.
  - **Testing requirements:** Vitest + Supertest integration + `Promise.all` concurrency race test.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0401-1` Implement atomic `holdService` (create, get active, release) with lazy expired-lock cleanup (`DONE`).
    - `ST-0401-2` Mount `/api/holds` routes with `requireAuth` + `requireVerifiedEmail` + rate limit, and write concurrency tests (`DONE`).

### FT-12: Payment Adapter & Simulated Gateway *(FR-010, NFR-002)*
- **TSK-0402 — Implement `PaymentGateway` Interface & `SimulatedPaymentGateway`**
  - **Objective:** Create a provider-agnostic payment abstraction supporting `SUCCESS`, `FAILED`, and `TIMEOUT` outcomes and `idempotencyKey` tracking.
  - **Dependencies:** `TSK-0401`
  - **Scope:** `PaymentGateway` interface (`initiatePayment`, `refundPayment`), `SimulatedPaymentGateway`, idempotency lookup/persistence in `payments` (`PENDING | PAID | FAILED | TIMED_OUT | REFUNDED`).
  - **Out of scope:** Live SSLCommerz/Stripe SDKs (`EP-08`).
  - **Expected file areas:** `server/src/services/payment/PaymentGateway.ts`, `server/src/services/payment/SimulatedPaymentGateway.ts`, `server/tests/payment.test.ts`.
  - **Acceptance criteria:** `FAILED` and `TIMED_OUT` persist `payments` audit records without consuming the active `seat_holds` record; `SUCCESS` returns `PAID` + `providerTxnId`.
  - **Testing requirements:** Unit tests for `SUCCESS`, `FAILED`, `TIMEOUT`, and refund simulation.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0402-1` Define `PaymentGateway` contract and `SimulatedPaymentGateway` (`DONE`).
    - `ST-0402-2` Add Vitest unit tests for simulated outcomes and refunds (`DONE`).

### FT-13: Checkout ACID Transaction, Signed QR PNR & Public Verify *(FR-009, FR-011, FR-012)*
- **TSK-0403 — Implement `POST /api/bookings/checkout` & `GET /api/bookings/verify`**
  - **Objective:** Confirm active holds inside a MongoDB ACID transaction, compute `BDT` fare server-side, issue unique `PNR` + signed QR JWT, and expose public PNR lookup.
  - **Dependencies:** `TSK-0401`, `TSK-0402`
  - **Scope:** Zod validation for per-seat passengers (`name`, `age`, `gender`, `phone`, `email`, optional `nidOrPassport`), idempotency handling, `SimulatedPaymentGateway` invocation, ACID transaction (`trips` `LOCKED → BOOKED`, insert `bookings`, update/insert `payments`, delete `seat_holds`), QR JWT signing/verification helper, `GET /api/bookings/verify` (rate-limited, masks PII).
  - **Out of scope:** Passenger cancellation (`TSK-0501`), client checkout UI (`TSK-0404`).
  - **Expected file areas:** `server/src/services/bookingService.ts`, `server/src/routes/bookings.ts`, `server/src/utils/qrTicket.ts`, `server/tests/checkout.test.ts`.
  - **Acceptance criteria:** Duplicate `idempotencyKey` returns original booking without double-booking; `FAILED`/`TIMEOUT` preserves hold for successful retry; expired hold returns `409`; signed QR JWT verifies cleanly; public `/verify` omits NID/Passport & account secrets.
  - **Testing requirements:** Supertest tests covering success, retry after failed/timed-out payment, idempotency, expired hold rejection, and public verify masking.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0403-1` Build `qrTicket.ts` (sign/verify E-Ticket QR JWT) and `bookingService.checkout()` (`DONE`).
    - `ST-0403-2` Mount `POST /api/bookings/checkout` & `GET /api/bookings/verify` + Supertest suite (`DONE`).

### FT-14: Client Checkout, Countdown, E-Ticket & Public Verifier *(US-003, US-006)*
- **TSK-0404 — Build `/checkout`, `/bookings/[pnr]` (QR Ticket) & `/verify-pnr` UI**
  - **Objective:** Deliver the complete passenger checkout flow with live 10-minute timer, passenger forms, simulated payment outcome tester, printable QR e-ticket, and public PNR verifier.
  - **Dependencies:** `TSK-0304`, `TSK-0403`
  - **Scope:** Install `qrcode.react` (or lightweight SVG QR generator); `/checkout` page (syncs with `/api/holds/active`, countdown timer, release button, max-6-seat passenger forms, `Simulated` payment method + outcome selector, retry on failure); `/bookings/[pnr]` printable ticket with QR; `/verify-pnr` page + Navbar link.
  - **Out of scope:** My Bookings history & cancel UI (`TSK-0502`), Admin UI (`TSK-0603`).
  - **Expected file areas:** `client/src/lib/bookingApi.ts`, `client/src/types/booking.ts`, `client/src/app/checkout/page.tsx`, `client/src/app/bookings/[pnr]/page.tsx`, `client/src/app/verify-pnr/page.tsx`.
  - **Acceptance criteria:** Refreshing `/checkout` preserves active hold & remaining countdown; simulating Failed/Timeout keeps user on checkout with retry button; Success navigates to printable QR ticket; `/verify-pnr` works for unauthenticated guests.
  - **Testing requirements:** Client Zod passenger validation tests + `typecheck`, `lint`, `next build`.
  - **Priority:** `P0`
  - **Status:** `DONE`
  - **Subtasks:**
    - `ST-0404-1` Add booking DTOs, API wrappers, real hold creation in `CoachSelectorWorkspace`, and `/checkout` with countdown + retry flow (`DONE`).
    - `ST-0404-2` Build `/bookings/[pnr]` printable QR E-Ticket and `/verify-pnr` public lookup + `Navbar` link (`DONE`).

---

## EP-05: Cancellation & Passenger Dashboard *(Planning Areas 13 & 14 — US-007)*

### FT-15: Passenger Bookings & Tiered Cancellation API *(FR-013)*
- **TSK-0501 — Implement `GET /api/bookings`, `GET /api/bookings/:pnr` & `POST /api/bookings/:pnr/cancel`**
  - **Objective:** Allow verified owners to inspect their bookings and cancel an entire PNR up to 2 hours before boarding departure with tiered refunds and atomic seat release.
  - **Dependencies:** `TSK-0403`
  - **Scope:** Owner-scoped booking list & PNR detail (`ADMIN` can read any); ACID cancellation enforcing `boardingDepartureAt - now >= 2h`, computing `90%/75%/50%` refund, setting `CANCELLED_BY_USER` + `REFUNDED`, pulling `BOOKED` segment reservations from `trips`, and writing `audit_logs`.
  - **Out of scope:** Partial seat cancellation (`EP-08`), client UI (`TSK-0502`).
  - **Expected file areas:** `server/src/services/bookingService.ts`, `server/src/routes/bookings.ts`, `server/tests/cancellation.test.ts`.
  - **Acceptance criteria:** Non-owner gets `403`; `< 2h` gets `400`; double-cancel gets `409`; successful cancel immediately frees the seat segments for re-booking in search.
  - **Testing requirements:** Supertest tests for owner RBAC, `< 2h` rejection, each refund tier, and seat re-availability after cancel.
  - **Priority:** `P0`
  - **Status:** `DONE` (`server/src/routes/bookings.ts`, `server/src/services/bookingService.ts`, `server/tests/cancellation.test.ts` — `9` files, `34` tests passed)
  - **Subtasks:**
    - `ST-0501-1` Implement `listUserBookings`, `getBookingByPnr`, and ACID `cancelBookingByUser`.
    - `ST-0501-2` Add `cancellation.test.ts` covering cutoffs, tiers, RBAC, and segment release.

### FT-16: Client Passenger Dashboard *(US-007)*
- **TSK-0502 — Build `/bookings` My Bookings & Cancellation Modal**
  - **Objective:** Provide authenticated passengers a dashboard of Upcoming, Past, and Cancelled bookings with live refund-tier preview and whole-PNR cancellation.
  - **Dependencies:** `TSK-0404`, `TSK-0501`
  - **Scope:** `/bookings` page, Navbar link, status filters, refund tier preview banner before confirming cancel, link to printable `/bookings/[pnr]`.
  - **Out of scope:** Admin bookings management (`TSK-0603`).
  - **Expected file areas:** `client/src/app/bookings/page.tsx`, `client/src/components/Navbar.tsx`.
  - **Acceptance criteria:** Protected route redirects guests to `/login`; cancelling updates UI status and refund amount without reload; `< 2h` trips clearly show cancellation closed.
  - **Testing requirements:** `typecheck`, `lint`, `vitest`, `next build`.
  - **Priority:** `P1`
  - **Status:** `DONE` (`client/src/app/bookings/page.tsx`, `client/src/lib/bookingsHelpers.ts`, `client/src/components/Navbar.tsx`, `client/tests/smoke.test.ts` — `11` tests, `14/14` routes built)
  - **Subtasks:**
    - `ST-0502-1` Build `/bookings` dashboard and cancellation confirmation modal.

---

## EP-06: Operations Admin Console & Auditability *(Planning Areas 4–7 & 15 — US-008..US-010)*

### FT-17: Admin Catalog & Trip Generator APIs *(FR-014, FR-015)*
- **TSK-0601 — Implement `/api/admin/stations`, `/api/admin/trains` & `/api/admin/trips/generate`**
  - **Objective:** Allow `ADMIN` users to manage stations, trains (stops, coaches, `ratePerKm`), and generate daily scheduled trips.
  - **Dependencies:** `TSK-0201`, `TSK-0103`
  - **Scope:** `requireAuth` + `requireAdmin` router; Zod CRUD for stations and trains; idempotent daily trip generation for a date range; immutable `audit_logs` writes on every mutation.
  - **Out of scope:** Seat blocking, trip cancellation, analytics (`TSK-0602`), Admin UI (`TSK-0603`).
  - **Expected file areas:** `server/src/routes/admin.ts`, `server/src/services/adminCatalogService.ts`, `server/tests/admin.test.ts`.
  - **Acceptance criteria:** Non-admin receives `403`; generating trips skips existing `(trainId, journeyDate)` snapshots safely; all mutations append `audit_logs`.
  - **Testing requirements:** Supertest RBAC (`401`/`403`/`200`) and trip generation idempotency tests.
  - **Priority:** `P1`
  - **Status:** `DONE` (`server/src/routes/admin.ts`, `server/src/services/adminCatalogService.ts`, `server/src/services/auditService.ts`, `server/tests/admin.test.ts` — `11` files, `38` tests passed)
  - **Subtasks:**
    - `ST-0601-1` Implement Admin stations, trains, and trip generator services/routes + audit logging.

### FT-18: Admin Seat Blocking, Trip Cancellation & Analytics APIs *(FR-016, FR-017, FR-018)*
- **TSK-0602 — Implement Seat Maintenance Blocking, Trip Cancel (100% Refund) & Admin Analytics**
  - **Objective:** Enable admins to block/unblock seats, cancel entire trips (auto-refunding all `CONFIRMED` PNRs at 100%), search bookings, and view analytics/audit logs.
  - **Dependencies:** `TSK-0403`, `TSK-0601`
  - **Scope:** `PATCH /api/admin/trips/:tripId/seats/block`, `POST /api/admin/trips/:tripId/cancel` (ACID transaction invalidating holds and setting `CONFIRMED` bookings → `CANCELLED_BY_ADMIN` with `100%` refund), `GET /api/admin/bookings`, `GET /api/admin/analytics`, `GET /api/admin/audit-logs`.
  - **Out of scope:** Admin UI (`TSK-0603`).
  - **Expected file areas:** `server/src/services/adminOpsService.ts`, `server/src/routes/admin.ts`, `server/tests/admin.test.ts`.
  - **Acceptance criteria:** Blocked seats cannot be held (`409`); cancelling a trip transitions every active booking on that trip to `CANCELLED_BY_ADMIN` with `refundAmountBDT === totalAmountBDT`, updates `payments` to `REFUNDED`, deletes `seat_holds`, and logs audit events.
  - **Testing requirements:** Supertest verification of blocked seat rejection and multi-booking trip cancellation ACID state.
  - **Priority:** `P1`
  - **Status:** `DONE` (`server/src/services/adminOpsService.ts`, `server/src/routes/admin.ts`, `server/tests/admin.test.ts` — `11` files, `38` tests passed)
  - **Subtasks:**
    - `ST-0602-1` Implement seat maintenance blocking and ACID trip cancellation.
    - `ST-0602-2` Implement admin analytics aggregation, booking search, and audit log endpoints + tests.

### FT-19: Client Admin Dashboard *(US-008, US-009, US-010)*
- **TSK-0603 — Build `/admin` Operations Dashboard**
  - **Objective:** Deliver a role-guarded Admin console with revenue/occupancy KPIs and management views for stations, trains, trips, seat blocking, trip cancellation, bookings, and audit logs.
  - **Dependencies:** `TSK-0202`, `TSK-0601`, `TSK-0602`
  - **Scope:** `/admin` route & Navbar badge link (visible when `user.role === "ADMIN"`), KPI cards, tabbed CRUD & operations panels.
  - **Out of scope:** Public pages.
  - **Expected file areas:** `client/src/lib/adminApi.ts`, `client/src/app/admin/page.tsx`, `client/src/components/admin/*`.
  - **Acceptance criteria:** Non-admin users see unauthorized guard/redirect; admin can generate trips, block/unblock a seat, cancel a trip with confirmation, and inspect KPIs/audit logs.
  - **Testing requirements:** `typecheck`, `lint`, `vitest`, `next build`.
  - **Priority:** `P1`
  - **Status:** `DONE` (`client/src/app/admin/page.tsx`, `client/src/components/admin/*`, `client/src/lib/adminApi.ts`, `Navbar.tsx` — `15/15` Next.js build routes)
  - **Subtasks:**
    - `ST-0603-1` Build `adminApi.ts` and `/admin` KPIs + Catalog/Trips tabs.
    - `ST-0603-2` Add Seat Block, Trip Cancel, Bookings & Audit Logs panels.

---

## EP-07: Concurrency Hardening & Production Readiness *(Planning Area 16)*

### FT-20: Contention, Rate Limiting & E2E Verification *(NFR-001..NFR-006)*
- **TSK-0701 — Full Concurrency Regression, Security Hardening & E2E Walkthrough**
  - **Objective:** Prove zero-double-booking under contention, apply rate limiters to hold/checkout/verify endpoints, validate production env guards, and run full end-to-end verification.
  - **Dependencies:** `TSK-0502`, `TSK-0603`
  - **Scope:** Rate limiters on `POST /api/holds`, `POST /api/bookings/checkout`, `GET /api/bookings/verify`; parallel Supertest race tests; full `typecheck`/`lint`/`test`/`build` pass; final `STATUS.md` & `README.md` verification.
  - **Out of scope:** Post-MVP features (`EP-08`).
  - **Expected file areas:** `server/src/routes/*`, `server/tests/concurrency.test.ts`, `docs/project/STATUS.md`.
  - **Acceptance criteria:** All automated unit, integration, and parallel race tests pass; both `client/` and `server/` pass `typecheck`, `lint`, `test`, and `build`; manual E2E checklist verified.
  - **Testing requirements:** Multi-stop parallel `Promise.all` lock contention suite + full `TEST_STRATEGY.md` matrix.
  - **Priority:** `P0`
  - **Status:** `DONE` (`server/src/routes/bookings.ts`, `server/src/routes/holds.ts`, `server/tests/concurrency.test.ts`, `server/vitest.config.ts` — `11` files, `38` tests passed)
  - **Subtasks:**
    - `ST-0701-1` Add rate limits on `/holds`, `/checkout`, `/verify` and dedicated `concurrency.test.ts`.
    - `ST-0701-2` Run full automated + manual E2E verification and close MVP in `STATUS.md`.

---

## EP-08: Future Enhancements *(Post-MVP — Deferred)*

- **TSK-0801 — Live SSLCommerz Payment Gateway & IPN/Webhook Handler**
  - **Objective:** Implement `SslCommerzGateway` (bKash, Nagad, local cards) behind `PaymentGateway` with server-verified IPN callbacks.
  - **Dependencies:** MVP Complete (`TSK-0701`) | **Scope:** SSLCommerz session init, redirect callbacks, IPN validation | **Out of scope:** MVP simulated flows | **Expected file areas:** `server/src/services/payment/SslCommerzGateway.ts`, `server/src/services/sslcommerzService.ts`, `server/src/routes/payments.ts`, `server/src/routes/webhooks.ts`, `client/src/app/checkout/page.tsx` | **Acceptance criteria:** Sandbox SSLCommerz payment transitions `PENDING → PAID/FAILED` idempotently | **Testing requirements:** Webhook signature/IPN Supertest suite (`server/tests/sslcommerz.test.ts`) | **Priority:** `P2` | **Status:** `DONE`
- **TSK-0802 — Live Stripe Payment Gateway & Webhook Handler**
  - **Objective:** Implement `StripeGateway` (international cards) behind `PaymentGateway` with webhook signature verification.
  - **Dependencies:** `TSK-0801` | **Scope:** Stripe PaymentIntent/Checkout + `/api/webhooks/stripe` | **Out of scope:** MVP simulated flows | **Expected file areas:** `server/src/services/payment/StripeGateway.ts`, `server/src/services/stripeService.ts`, `server/src/routes/payments.ts`, `server/src/routes/webhooks.ts`, `client/src/app/checkout/page.tsx` | **Acceptance criteria:** Verified Stripe webhook settles booking once idempotently | **Testing requirements:** Signed webhook Supertest suite (`server/tests/stripe.test.ts`) | **Priority:** `P2` | **Status:** `DONE`
- **TSK-0803 — Partial Seat Cancellation, Date Rescheduling & Bangla/English i18n**
  - **Objective:** Add subset-seat PNR cancellation, PNR rescheduling, and `bn`/`en` UI localization.
  - **Dependencies:** `TSK-0701` | **Scope:** Partial seat release math, reschedule transaction, `LocaleProvider` + `en`/`bn` dictionary switch | **Out of scope:** MVP | **Expected file areas:** `server/src/services/bookingModificationService.ts`, `server/src/routes/bookings.ts`, `client/src/i18n/dictionaries.ts`, `client/src/components/LocaleProvider.tsx`, `client/src/components/bookings/BookingModifyModals.tsx` | **Acceptance criteria:** Cancelling 1 of 3 seats updates fare/seat segments accurately; `bn`/`en` toggle works across navigation & bookings | **Testing requirements:** Unit + Supertest (`server/tests/modification.test.ts`, `client/tests/smoke.test.ts`) + build checks | **Priority:** `P2` | **Status:** `DONE`

---

## Next Runnable Implementation Tasks

> [!IMPORTANT]
> **All MVP Milestones (`M1`–`M5`, `TSK-0101`–`TSK-0701`) are `DONE`!** Only optional post-MVP (`M6` — `EP-08` SSLCommerz, Stripe, Partial Cancel, Bangla/English i18n) and Google OAuth credential configuration remain.
