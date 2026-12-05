# Project Status — RailExpress

- **Current Phase:** `TSK-0201` Complete → Ready for **`TSK-0202`** (Better Auth Client Migration) & **`TSK-0203`** (Seed Alignment) / **`TSK-0301`** (Search API)
- **Last Git Commit (Baseline):** `ec8a893` on `main` (followed by `TSK-0201` Better Auth + JWT server migration)
- **Task Tracker:** See [TASK_BREAKDOWN.md](../engineering/TASK_BREAKDOWN.md) for full `TSK-*` status and dependency DAG.

## Completed Baseline
- **`TSK-0101` (`DONE`):** Standalone `client/` (Next.js 15 + Three.js hero + 2D toggle) and `server/` (Express 5 + `/api/health`).
- **`TSK-0102` (`DONE`):** MongoDB singleton, initial indexes, segment overlap helpers (`a < d && b > c`), and idempotent `pnpm seed`.
- **`TSK-0103` (`DONE`):** Aligned `server/src/types/db.ts`, `collections.ts`, `indexes.ts`, `types/api.ts`, and `utils/segments.ts` with `seat_holds`, `BookingStatus`/`PaymentStatus`, `30m` boarding-stop booking cutoff, and `2h` tiered cancellation (`90%/75%/50%`).
- **`TSK-0201` (`DONE`):** Migrated `server/` authentication to **Better Auth + `jwt` plugin** (`mongodbAdapter`, `toNodeHandler` at `/api/auth/*splat`, `requireEmailVerification: true`, Google OAuth2, `phone` + protected `role`, `requireAuth` supporting cookies & Bearer JWTs, `requireVerifiedEmail`, `requireAdmin`, `GET`/`PATCH /api/profile`). Verified via `server/` `typecheck`, `lint`, `vitest` (`4` files, `18` tests), and `build`.
- **Client Auth Delta (`TSK-0202` pending):** `client/` auth pages still call legacy `/api/auth/login` endpoints until `TSK-0202` migrates them to `better-auth/react`.

## Next Runnable Tasks
1. **`TSK-0202` (`READY` — Recommended Next):** Migrate `client/` `AuthProvider`, `Navbar`, and auth pages to `better-auth/react` (`client/`).
2. **`TSK-0203` (`READY` — Parallelizable with `TSK-0202`):** Align `server/src/db/seed.ts` demo accounts with Better Auth `user` + `account` schema (`server/`).
3. **`TSK-0301` (`READY`) & `TSK-0303` (`READY`):** Multi-stop Search API (`server/`) & `/search` UI (`client/`).

## Local Environment Status
- `server/.env` and `client/.env.local` are not yet created locally (user has `MONGODB_URI` ready for runtime DB testing/seeding).
