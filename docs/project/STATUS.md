# Project Status — RailExpress

- **Current Phase:** Milestone **`M2` Complete** (`TSK-0203` Done) → Ready for **`M3`** (**`TSK-0301`** Search API & **`TSK-0303`** Client Search UI)
- **Last Git Commit (Baseline):** `16d08af` on `main` (followed by `TSK-0203` Better Auth demo user seed alignment)
- **Task Tracker:** See [TASK_BREAKDOWN.md](../engineering/TASK_BREAKDOWN.md) for full `TSK-*` status and dependency DAG.

## Completed Baseline
- **`TSK-0101` (`DONE`):** Standalone `client/` (Next.js 15 + Three.js hero + 2D toggle) and `server/` (Express 5 + `/api/health`).
- **`TSK-0102` (`DONE`):** MongoDB singleton, initial indexes, segment overlap helpers (`a < d && b > c`), and idempotent `pnpm seed`.
- **`TSK-0103` (`DONE`):** Aligned `server/src/types/db.ts`, `collections.ts`, `indexes.ts`, `types/api.ts`, and `utils/segments.ts` with `seat_holds`, `BookingStatus`/`PaymentStatus`, `30m` boarding-stop booking cutoff, and `2h` tiered cancellation (`90%/75%/50%`).
- **`TSK-0201` (`DONE`):** Migrated `server/` authentication to **Better Auth + `jwt` plugin** (`mongodbAdapter`, `toNodeHandler`, `requireAuth` supporting cookies & Bearer JWTs, `requireVerifiedEmail`, `requireAdmin`, `GET`/`PATCH /api/profile`).
- **`TSK-0202` (`DONE`):** Migrated `client/` `AuthProvider`, `Navbar`, and auth pages (`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/profile`) to `better-auth/react` (`authClient`) + `jwtClient`. Verified via `client/` `typecheck`, `lint`, `vitest` (`5` tests), and `next build` (`10/10` routes).
- **`TSK-0203` (`DONE`):** Extracted `seedDemoUsers(auth)` into `server/src/db/seedUsers.ts` using Better Auth `internalAdapter` + `ctx.password.hash` (`user` + `account` credential records with `emailVerified: true` and `ADMIN`/`USER` roles), updated `server/src/db/seed.ts`, and added idempotency + RBAC sign-in tests in `server/tests/auth.test.ts` (`4` files, `19` tests passed).

## Next Runnable Tasks
1. **`TSK-0301` (`READY` — Recommended Next):** Implement `GET /api/stations` & `GET /api/trains/search` (`server/`).
2. **`TSK-0303` (`READY` — Parallelizable with `TSK-0301`):** Wire Search Widget to `/search` Results & Stop Timeline UI (`client/`).

## Local Environment Status
- `server/.env` and `client/.env.local` are not yet created locally (user has `MONGODB_URI` ready for runtime DB testing/seeding).
