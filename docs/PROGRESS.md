# RailExpress — Engineering Progress Log

Every completed phase is documented here alongside automated verification results and Git commits.

## Current Checkpoint (Resume From Here)
- **Completed Phases:** Phase 1 (Foundation), Phase 2 (Design System + 3D Hero), Phase 3 (MongoDB Atlas + Indexes + Seed Script)
- **Latest Verified Commit before this handoff:** `1fabace` on `main`
- **Architecture & Locked Business Rules:** See [ARCHITECTURE.md](./ARCHITECTURE.md) (standalone `client/` + `server/`, real Three.js + 2D toggle, multi-stop `[fromStopIndex, toStopIndex)` segment booking, max 6 seats, 10-minute atomic hold, 2-hour tiered cancellation, `Simulated` payment adapter ready for `Stripe` + `SSLCommerz`, full Admin Dashboard).
- **Local Setup Pending User Action:** Copy `server/.env.example` to `server/.env`, set `MONGODB_URI`, and run `pnpm seed` inside `server/`.
- **Next Phase to Execute:** **Phase 4 — Auth System** (`POST /api/auth/register`, email verification, login/refresh/logout with `httpOnly` JWT cookies, password reset, Google OAuth2, `GET/PATCH /api/auth/me`, `requireAuth` & `requireAdmin` middlewares, plus client `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` pages).

---

## Phase 1 — Standalone Foundation *(Completed)*
- **Summary:** Established standalone `client/` (Next.js 15) and `server/` (Express 5) projects without a shared monorepo wrapper (`shared/` and root workspace removed per project preference).
- **Server Implemented:**
  - `server/src/index.ts` & `server/src/app.ts` — Express 5 server with `helmet`, `cors` (`credentials: true`), JSON parsing, and `cookie-parser`.
  - `server/src/config/env.ts` — Zod-validated environment configuration.
  - `server/src/routes/health.ts` — `GET /api/health` endpoint.
  - `server/src/middlewares/errorHandler.ts` — `AppError`, 404 handler, and centralized error middleware.
  - `server/src/types/api.ts` — Currency constants (`BDT`/`৳`), `SeatClassSchema`, and `ApiResponse<T>` types.
- **Verified (`server/`):** `pnpm typecheck`, `pnpm lint`, `pnpm test` (2 files, 5 tests passing via Vitest + Supertest), `pnpm build`.

---

## Phase 2 — Architecture Spec, Design System & 3D Hero Shell *(Completed)*
- **Summary:** Defined the full industry-standard product specification and built the dark emerald/obsidian design system with an interactive Three.js 3D train hero.
- **Documentation Added:**
  - `docs/ARCHITECTURE.md` — Business rules (max 6 seats, 10-minute atomic seat hold, 2-hour tiered cancellation), multi-stop segment overlap formula (`a < d && b > c`), 7 MongoDB collections, and REST API contract.
  - `README.md` & `docs/PROGRESS.md` — Onboarding guide and milestone changelog.
- **Client Implemented:**
  - `client/src/components/three/ExpressTrainScene.tsx` & `HeroTrainViewer.tsx` — Three.js / React Three Fiber 3D locomotive + passenger coach on illuminated rails with `OrbitControls`, WebGL error boundary, and 2D schematic toggle.
  - `client/src/components/Navbar.tsx` & `ApiStatusBadge.tsx` — Responsive navigation and live Express `/api/health` status check.
  - `client/src/components/SearchWidget.tsx` & `FeaturedCorridors.tsx` — Zod-validated multi-stop search form and Bangladesh intercity corridor previews.
  - `client/src/types/railway.ts` & `client/src/lib/stations.ts` — Station catalog, `formatBDT()`, `TrainSearchQuerySchema`, and `calculateRefundTier()`.
- **Verified (`client/`):** `pnpm typecheck`, `pnpm lint`, `pnpm test` (1 file, 4 tests passing), `pnpm build`.

---

## Phase 3 — MongoDB Atlas Layer, Indexes & Seed Data *(Completed)*
- **Summary:** Added native MongoDB Atlas connection pooling, collection schemas/indexes, scrypt password hashing, multi-stop segment helpers, and an idempotent seed script.
- **Server Implemented:**
  - `server/.env.example` & `server/src/config/env.ts` — Added `MONGODB_URI` and `MONGODB_DB_NAME` (default `railexpress`).
  - `server/src/types/db.ts` — Typed MongoDB documents (`UserDoc`, `StationDoc`, `TrainDoc`, `TripDoc`, `BookingDoc`, `PaymentDoc`, `AuditLogDoc`).
  - `server/src/db/mongo.ts`, `indexes.ts`, `collections.ts` — Connection singleton, ping health check, graceful shutdown, and unique/compound indexes.
  - `server/src/utils/segments.ts` & `password.ts` — Segment overlap check (`a < d && b > c`), seat status resolver, BDT fare calculator, coach seat generator, and `crypto.scrypt` hashing.
  - `server/src/db/seed.ts` (`pnpm seed`) — Idempotent seeding for 8 Bangladesh stations, 4 multi-stop trains, 7 days of trips, and demo Admin/Passenger accounts.
  - `server/src/routes/health.ts` & `server/src/index.ts` — Reports database readiness in `/api/health` and connects on startup when `MONGODB_URI` is configured.
- **Client Updated:** `client/src/types/api.ts` & `ApiStatusBadge.tsx` display live API + database status.
- **Verified (`server/` & `client/`):** `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` passed in both packages.

---

## Upcoming Phases
- **Phase 4:** Auth system (`Email/Password`, email verification, password reset, Google OAuth, `httpOnly` JWT cookies).
- **Phase 5:** Multi-stop train search API & interactive 3D coach seat selection UI.
- **Phase 6:** Atomic 10-minute segment locking, `PaymentGateway` adapter (`Simulated`, ready for `Stripe` & `SSLCommerz`), PNR E-Ticket & 2-hour tiered cancellation.
- **Phase 7:** Operations Admin Dashboard, audit logs, security hardening & E2E verification.
