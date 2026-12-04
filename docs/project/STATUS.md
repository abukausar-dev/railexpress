# Project Status — RailExpress

- **Current Phase:** `TSK-0103` Complete → Ready for **`TSK-0201`** (Better Auth + JWT Server Migration) & **`TSK-0303`** (Client Search UI)
- **Last Git Commit (Baseline):** `4870d64` on `main` (code baseline `42690cb` + M0 docs `4870d64`; `TSK-0103` server alignment + Phase 5 task breakdown ready in working tree)
- **Task Tracker:** See [TASK_BREAKDOWN.md](../engineering/TASK_BREAKDOWN.md) for full `TSK-*` status and dependency DAG.

## Completed Baseline
- **`TSK-0101` (`DONE`):** Standalone `client/` (Next.js 15 + Three.js hero + 2D toggle) and `server/` (Express 5 + `/api/health`).
- **`TSK-0102` (`DONE`):** MongoDB singleton, initial indexes, segment overlap helpers (`a < d && b > c`), and idempotent `pnpm seed`.
- **`TSK-0103` (`DONE`):** Aligned `server/src/types/db.ts`, `collections.ts`, `indexes.ts`, `types/api.ts`, and `utils/segments.ts` with `seat_holds` (unique `userId` + `holdId` + TTL), `BookingStatus` / `PaymentStatus`, `30m` boarding-stop booking cutoff, and `2h` tiered cancellation (`90%/75%/50%`). Verified via `server/` `typecheck`, `lint`, `vitest` (`17` tests), and `build`.
- **Legacy Phase 4 Custom Auth (`42690cb`):** Functional custom JWT auth exists on `main`, scheduled for replacement by **Better Auth + JWT Hybrid** in `TSK-0201`–`TSK-0203`.

## Next Runnable Tasks
1. **`TSK-0201` (`READY` — Recommended Next):** Migrate server auth to Better Auth (MongoDB adapter, email verification, reset, Google OAuth) + `jwt` plugin (`server/`).
2. **`TSK-0301` (`READY`):** Implement `GET /api/stations` & `GET /api/trains/search` (`server/`).
3. **`TSK-0303` (`READY` — Parallelizable with `TSK-0201`):** Build client `/search` results & stop timeline UI (`client/`).

## Local Environment Status
- `server/.env` and `client/.env.local` are not yet created locally (user has `MONGODB_URI` ready for runtime DB testing/seeding).
