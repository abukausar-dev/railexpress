# System Architecture — RailExpress

## 1. Architectural Overview
**RailExpress** uses a **two-tier decoupled modular monolith** architecture with two standalone TypeScript applications and a single managed database:
- **`client/` (Frontend Web App):** Next.js 15 (App Router, React 19, Tailwind CSS v4) with Three.js / React Three Fiber for the interactive 3D cutaway coach and a 2D seat-grid toggle.
- **`server/` (Backend API):** Express 5 REST API organized into clean vertical modules (`routes → middlewares → services → db`), avoiding unnecessary microservices while keeping payment providers and domain services cleanly decoupled.
- **Database:** Managed **MongoDB Atlas (Replica Set)** accessed through the official native `mongodb` driver.

```mermaid
flowchart TB
    Browser["Browser Client<br/>Next.js 15 + Three.js 3D / 2D Toggle"] -->|HTTPS + httpOnly JWT Cookies| API["Express 5 Modular Monolith API<br/>(Auth, Search, Locking, Booking, Admin)"]
    Browser -->|OAuth2 Redirect| Google["Google OAuth2"]
    Google -->|Auth Code Callback| API
    API -->|ACID Transactions & Atomic Updates| DB[("MongoDB Atlas<br/>Replica Set")]
    API -->|Verification / Reset Emails| SMTP["SMTP / Dev Mailer"]
    API -->|PaymentGateway Interface| PG["Simulated Gateway (MVP)<br/>SSLCommerz / Stripe (Post-MVP)"]
```

---

## 2. Technology Selection & Trade-Offs
Detailed rationale lives in [0001-technology-selection.md](./adr/0001-technology-selection.md).
- **Standalone `client/` + `server/` (no monorepo wrapper):** Keeps frontend and backend lifecycles, builds, and deployments completely independent. Trade-off: shared API DTO types are mirrored explicitly rather than imported from a shared package.
- **Modular Monolith vs. Microservices:** Ticketing requires synchronous ACID coordination across trips, holds, bookings, and payments. A single Express API avoids distributed sagas, network hops, and operational overhead for a portfolio/MVP scale.
- **Three.js + 2D Fallback:** Provides spatial 3D cutaway coach seat selection (`@react-three/fiber`) while guaranteeing 100% booking reliability on mobile or non-WebGL devices via a stateful 2D toggle.

---

## 3. Database Selection
Detailed comparison between **MongoDB** and **PostgreSQL** lives in [0002-database-selection.md](./adr/0002-database-selection.md) and [DATABASE_DESIGN.md](./DATABASE_DESIGN.md).
- **Selected:** **MongoDB Atlas (Replica Set)** with multi-document ACID transactions and atomic document updates on `trips`.

---

## 4. Train, Route, Station & Schedule Domain
The domain separates **static master templates** from **date-specific operating runs**:
1. **`stations`:** Canonical station registry (`code` e.g. `DAC`, `BB`, `CML`, `CGP`, `name`, `city`, `division`, `active`).
2. **`trains` (Template):** Defines `trainNumber`, `name`, `runningDays` (`0..6`), `departureTimeHHMM` (`Asia/Dhaka`), ordered `stops[]` (`stopIndex`, `stationId`, `arrivalOffsetMin`, `departureOffsetMin`, `distanceKm`), `coaches[]` (`coachCode`, `seatClass`, seat coordinates), and `ratePerKm` per `SeatClass`.
3. **Distance-Based Segment Pricing (`BDT`):** For any searched pair `(fromStop, toStop)` where `fromStop.stopIndex < toStop.stopIndex`, segment distance is `toStop.distanceKm - fromStop.distanceKm`, priced server-side by `ratePerKm[seatClass]` rounded to integer `BDT (৳)`.

---

## 5. Date-Specific Train Trip Architecture
- **`trips` (Daily Instance):** Each `(trainId, journeyDate)` (`YYYY-MM-DD` in `Asia/Dhaka`, UTC+06:00) is materialized as an independent trip document.
- **Snapshot Isolation:** When a trip is generated from a `train` template, `stops[]`, `ratePerKm`, and `seats[]` are copied onto the trip document. Future admin edits to the train template (e.g., fare increases or stop adjustments) do **not** corrupt already-booked trips.
- **Boarding-Stop Cutoff Calculation:** For any boarding stop `s`, scheduled boarding departure is `trip.departureAt + s.departureOffsetMin`. Both the **30-minute online booking cutoff** and the **2-hour passenger cancellation cutoff** evaluate against this exact boarding-stop timestamp.

---

## 6. Coach & Seat Inventory
- Each `trip` contains an array of `seats[]` (`seatId` e.g. `KA-01`, `coachCode`, `seatClass`, `row`, `col`, `isWindow`, `blocked`, `reservations[]`).
- **3D & 2D Rendering Contract:** Seat metadata (`coachCode`, `seatClass`, `row`, `col`, `isWindow`) drives both the Three.js 3D cutaway coach layout and the 2D grid without duplicate layout logic.
- **Dynamic Segment Status:** Status for a requested leg `[fromStop, toStop)` is computed at read time:
  - `BLOCKED` if `seat.blocked === true`
  - `BOOKED` if any reservation overlaps `[fromStop, toStop)` with `status === "BOOKED"`
  - `LOCKED` if any unexpired reservation (`expiresAt > now`) overlaps `[fromStop, toStop)` with `status === "LOCKED"`
  - `AVAILABLE` otherwise

---

## 7. Reservation & Booking Lifecycle
```mermaid
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> LOCKED : Verified user acquires 10-min hold (1-6 seats)
    LOCKED --> BOOKED : Simulated payment PAID (ACID transaction)
    LOCKED --> AVAILABLE : Manual release / 10-min TTL / Admin trip cancel
    BOOKED --> AVAILABLE : Passenger cancel (>=2h) / Admin trip cancel
    AVAILABLE --> BLOCKED : Admin maintenance block
    BLOCKED --> AVAILABLE : Admin unblock
```
- **Booking States:** `CONFIRMED` → `CANCELLED_BY_USER` (whole-PNR, tiered refund `90%`/`75%`/`50%`) or `CANCELLED_BY_ADMIN` (trip cancel/override, `100%` refund).
- **Payment States:** `PENDING` → `PAID` | `FAILED` | `TIMED_OUT`; `PAID` → `REFUNDED`.

---

## 8. Concurrent Seat Reservation Prevention
1. **Atomic Seat Lock (`trips`):** Acquiring a hold executes a single atomic `findOneAndUpdate` on the `trips` document matching `status === "SCHEDULED"` and verifying via `$nor` / `$elemMatch` that **every** requested `seatId` is `blocked: false` and has **zero** overlapping active `LOCKED` (`expiresAt > now`) or `BOOKED` reservations on `[fromStopIndex, toStopIndex)`.
2. **One Active Hold Per User (`seat_holds`):** A dedicated `seat_holds` collection with a unique index on `userId` (cleaned on release/checkout/TTL) guarantees one user can hold at most **1** active reservation batch at any instant.
3. **Failure / Expiry Release:**
   - Expired locks (`expiresAt <= now`) immediately stop blocking availability on reads and are pruned during lock/checkout writes.
   - Failed or timed-out simulated payments leave the `seat_holds` record and `LOCKED` segment intact until `expiresAt` so the passenger can retry cleanly.

---

## 9. Payment & Ticket Confirmation Flow
1. Checkout receives `{ holdId, passengers[], methodHint, simulatedOutcome, idempotencyKey }`.
2. **Idempotency Check:** If `payments` already contains `idempotencyKey` for this user, return the existing result (or confirmed booking) without double-charging.
3. **Server-Side Fare Computation:** Recompute `totalAmountBDT` strictly from `trip.stops` and `trip.ratePerKm` for `hold.seatIds.length`.
4. **Payment Adapter (`PaymentGateway`):** MVP uses `SimulatedPaymentGateway` (`Success`, `Failed`, `Timeout`). Post-MVP plugs in `SslCommerzGateway` first, then `StripeGateway`.
5. **Confirmation Transaction:** On `PAID`, a MongoDB ACID transaction converts the matching `LOCKED` segments on `trips` to `BOOKED` (with `bookingId`), inserts `bookings` (unique `PNR`), inserts/updates `payments`, and deletes the active `seat_holds` document.

---

## 10. Authentication & Authorization (Better Auth + JWT Hybrid)
See [AUTHORIZATION_MATRIX.md](./AUTHORIZATION_MATRIX.md) and [SECURITY_ARCHITECTURE.md](./SECURITY_ARCHITECTURE.md) for full details.
- **Better Auth (Primary Identity & Browser Sessions):** Mounted at `/api/auth/*` on Express 5 (`toNodeHandler(auth)`) backed by the MongoDB adapter (`better-auth/adapters/mongodb`), handling Email/Password signup/login, Email Verification, Password Reset, Google OAuth2, and `httpOnly` session cookies (`client/` uses `better-auth/react`).
- **JWT (Where Stateless Tokens Fit Best):**
  1. **Stateless API / Bearer Access:** Better Auth `jwt` plugin issues short-lived signed JWTs (`15m`, verifiable via JWKS) for stateless/mobile API consumers alongside browser `httpOnly` cookies.
  2. **Tamper-Proof E-Ticket QR Payload:** Confirmed PNR tickets embed a server-signed JWT (`{ pnr, tripId, fromStop, toStop, seatIds }`) so ticket verification can validate authenticity cryptographically.
- **Migration Note:** Replaces the hand-rolled Phase 4 custom auth routes (`server/src/routes/auth.ts` / `authService.ts`) when resuming code implementation.

---

## 11. API Contracts & 12. Security Architecture
- Full REST endpoints, payloads, and error codes: [API_SPECIFICATION.md](./API_SPECIFICATION.md)
- Threat model, rate limiting, and RBAC enforcement: [SECURITY_ARCHITECTURE.md](./SECURITY_ARCHITECTURE.md)

---

## 13. Deployment Architecture
- **Frontend (`client/`):** Next.js SSR/Static deployment (e.g., Vercel or Node container) over HTTPS (`NEXT_PUBLIC_API_URL`).
- **Backend (`server/`):** Stateless Express container (e.g., Render / Railway / Fly.io) behind HTTPS reverse proxy (`trust proxy` enabled for rate limiting & `Secure` cookies).
- **Database:** MongoDB Atlas M0+ Replica Set (required for ACID multi-document transactions) with IP allowlist / TLS.

---

## Resolved Architectural Decisions
- **`[ARCH-1]` Active Hold Tracking (Resolved):** Dedicated `seat_holds` collection with a unique index on `userId` and TTL index on `expiresAt` alongside `trips.seats[].reservations` to enforce *"1 active hold per user"* at the DB index level.
- **`[ARCH-2]` Expired `LOCKED` Segment Pruning (Resolved):** Read-time `expiresAt > now` filtering plus lazy `$pull` pruning of expired `LOCKED` entries during trip lock/checkout writes (no background sweeper needed in MVP).
- **`[ARCH-3]` Failed Payment Persistence (Resolved):** Persist `FAILED` and `TIMED_OUT` payment records in `payments` linked to `holdId` for retry idempotency and audit visibility.
- **`[ARCH-4]` Authentication Architecture (Resolved):** **Better Auth + JWT Hybrid** — Better Auth manages identity, email verification, password reset, Google OAuth, and browser `httpOnly` sessions via MongoDB adapter; JWT is used via Better Auth's `jwt` plugin for stateless Bearer tokens and for signed E-Ticket QR payloads.
- **Open Architectural Decisions Remaining:** None.
