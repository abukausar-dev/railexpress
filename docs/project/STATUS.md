# Project Status — RailExpress

- **Current Phase:** Milestone **`M3` In Progress** (`TSK-0301`, `TSK-0303` Done) → Ready for **`TSK-0302`** (`GET /api/trips/:tripId/seats`), followed by **`TSK-0304`** (3D Cutaway Coach + 2D Toggle)
- **Last Git Commit (Baseline):** `339a72a` on `main` (followed by `TSK-0303` Light/Dark UI redesign & `/search` page)
- **Task Tracker:** See [TASK_BREAKDOWN.md](../engineering/TASK_BREAKDOWN.md) for full `TSK-*` status and dependency DAG.

## Completed Baseline
- **`TSK-0101` (`DONE`):** Standalone `client/` (Next.js 15 + Three.js hero + 2D toggle) and `server/` (Express 5 + `/api/health`).
- **`TSK-0102` (`DONE`):** MongoDB singleton, initial indexes, segment overlap helpers (`a < d && b > c`), and idempotent `pnpm seed`.
- **`TSK-0103` (`DONE`):** Aligned `server/src/types/db.ts`, `collections.ts`, `indexes.ts`, `types/api.ts`, and `utils/segments.ts` with `seat_holds`, `BookingStatus`/`PaymentStatus`, `30m` boarding-stop booking cutoff, and `2h` tiered cancellation (`90%/75%/50%`).
- **`TSK-0201` (`DONE`):** Migrated `server/` authentication to **Better Auth + `jwt` plugin** (`mongodbAdapter`, `toNodeHandler`, `requireAuth` supporting cookies & Bearer JWTs, `requireVerifiedEmail`, `requireAdmin`, `GET`/`PATCH /api/profile`).
- **`TSK-0202` (`DONE`):** Migrated `client/` `AuthProvider`, `Navbar`, and auth pages (`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/profile`) to `better-auth/react` (`authClient`) + `jwtClient`. Verified via `client/` `typecheck`, `lint`, `vitest` (`5` tests), and `next build` (`10/10` routes).
- **`TSK-0203` (`DONE`):** Extracted `seedDemoUsers(auth)` into `server/src/db/seedUsers.ts` using Better Auth `internalAdapter` + `ctx.password.hash` (`user` + `account` credential records with `emailVerified: true` and `ADMIN`/`USER` roles), updated `server/src/db/seed.ts`, and added idempotency + RBAC sign-in tests in `server/tests/auth.test.ts` (`4` files, `19` tests passed).
- **`TSK-0301` (`DONE`):** Implemented `GET /api/stations` and `GET /api/trains/search` (`server/src/types/search.ts`, `services/searchService.ts`, `routes/stations.ts`, `routes/trains.ts`) with 10-day `Asia/Dhaka` horizon validation, `from !== to`, ordered segment matching (`fromStopIndex < toStopIndex`), distance-based `BDT` fares, 30-min boarding-stop cutoff (`bookable`), stop timeline timestamps, and live segment availability (`server/tests/search.test.ts`: `5` files, `23` tests passed).
- **`TSK-0303` (`DONE`):** Added full **Light & Dark dual-theme design system** (`ThemeProvider`, Google Fonts `Plus Jakarta Sans`/`Inter`/`JetBrains Mono`, theme-adaptive Three.js `ExpressTrainScene`, unified `.surface-card`/`.rail-input` across `/` and all auth/profile pages), wired `SearchWidget` to live `/api/stations`, and built `/search` results + stop timeline drawer (`client/tests/smoke.test.ts`: `6` tests, `11/11` Next.js build routes).

## Next Runnable Tasks
1. **`TSK-0302` (`READY` — Recommended Next):** Implement `GET /api/trips/:tripId/seats` (`server/`).
2. **`TSK-0401` (`READY` — Parallelizable Server Track):** Implement `POST /api/holds`, `GET /api/holds/active`, and `DELETE /api/holds/:holdId`.

## Local Environment Status
- `server/.env` and `client/.env.local` configured locally; MongoDB Atlas connected (`Stations=8, Trains=4, NewTrips=28, NewDemoUsers=2`) and verified on `http://localhost:3000` + `http://localhost:5000`. Google OAuth credentials (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`) intentionally deferred until later.

## Local Environment Status
- `server/.env` and `client/.env.local` are not yet created locally (user has `MONGODB_URI` ready for runtime DB testing/seeding).
