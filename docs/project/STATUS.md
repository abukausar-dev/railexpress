# Project Status — RailExpress

- **Current Phase:** `TSK-0202` Complete → Ready for **`TSK-0203`** (Seed Alignment) & **`TSK-0301`** (Search API) / **`TSK-0303`** (Client Search UI)
- **Last Git Commit (Baseline):** `7066b60` on `main` (followed by `TSK-0202` Better Auth React client migration)
- **Task Tracker:** See [TASK_BREAKDOWN.md](../engineering/TASK_BREAKDOWN.md) for full `TSK-*` status and dependency DAG.

## Completed Baseline
- **`TSK-0101` (`DONE`):** Standalone `client/` (Next.js 15 + Three.js hero + 2D toggle) and `server/` (Express 5 + `/api/health`).
- **`TSK-0102` (`DONE`):** MongoDB singleton, initial indexes, segment overlap helpers (`a < d && b > c`), and idempotent `pnpm seed`.
- **`TSK-0103` (`DONE`):** Aligned `server/src/types/db.ts`, `collections.ts`, `indexes.ts`, `types/api.ts`, and `utils/segments.ts` with `seat_holds`, `BookingStatus`/`PaymentStatus`, `30m` boarding-stop booking cutoff, and `2h` tiered cancellation (`90%/75%/50%`).
- **`TSK-0201` (`DONE`):** Migrated `server/` authentication to **Better Auth + `jwt` plugin** (`mongodbAdapter`, `toNodeHandler`, `requireAuth` supporting cookies & Bearer JWTs, `requireVerifiedEmail`, `requireAdmin`, `GET`/`PATCH /api/profile`).
- **`TSK-0202` (`DONE`):** Migrated `client/` `AuthProvider`, `Navbar`, and auth pages (`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/profile`) to `better-auth/react` (`authClient`) + `jwtClient`. Verified via `client/` `typecheck`, `lint`, `vitest` (`5` tests), and `next build` (`10/10` routes).

## Next Runnable Tasks
1. **`TSK-0203` (`READY` — Recommended Next):** Align `server/src/db/seed.ts` demo accounts with Better Auth `user` + `account` schema (`server/`).
2. **`TSK-0301` (`READY`) & `TSK-0303` (`READY` — Parallelizable):** Multi-stop Search API (`server/`) & `/search` UI (`client/`).

## Local Environment Status
- `server/.env` and `client/.env.local` are not yet created locally (user has `MONGODB_URI` ready for runtime DB testing/seeding).
