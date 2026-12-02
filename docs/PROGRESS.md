# RailExpress — Engineering Progress Log

Every completed phase is documented here alongside automated verification results and Git commits.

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

## Upcoming Phases
- **Phase 3:** MongoDB Atlas connection singleton, indexes, and idempotent seed script (`stations`, `trains`, `trips`, demo users).
- **Phase 4:** Auth system (`Email/Password`, email verification, password reset, Google OAuth, `httpOnly` JWT cookies).
- **Phase 5:** Multi-stop train search API & interactive 3D coach seat selection UI.
- **Phase 6:** Atomic 10-minute segment locking, `PaymentGateway` adapter (`Simulated`, ready for `Stripe` & `SSLCommerz`), PNR E-Ticket & 2-hour tiered cancellation.
- **Phase 7:** Operations Admin Dashboard, audit logs, security hardening & E2E verification.
