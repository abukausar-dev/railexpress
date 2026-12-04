---
name: feature-implementation
description: >-
  Use this skill when implementing any RailExpress milestone or feature across
  server/ or client/ so code stays aligned with product specs, security rules,
  testing gates, and documentation.
---

# Feature Implementation Procedure

Follow this workflow whenever implementing a feature in RailExpress:

## Steps

1. **Load Relevant Context On Demand**
   - Read only the relevant sections of [REQUIREMENTS.md](../../docs/product/REQUIREMENTS.md), [API_SPECIFICATION.md](../../docs/architecture/API_SPECIFICATION.md), [DATABASE_DESIGN.md](../../docs/architecture/DATABASE_DESIGN.md), and [AUTHORIZATION_MATRIX.md](../../docs/architecture/AUTHORIZATION_MATRIX.md).
   - Check [STATUS.md](../../docs/project/STATUS.md) and [IMPLEMENTATION_PLAN.md](../../docs/engineering/IMPLEMENTATION_PLAN.md) for current milestone scope.

2. **Design & Implement Server-First (If API/DB Touched)**
   - Define/mirror Zod schemas and DTO types cleanly in `server/src/types/` and `client/src/types/`.
   - Enforce server-side business rules: distance-based `BDT` pricing, `[fromStop, toStop)` overlap checks, `30m`/`2h` boarding-stop cutoffs (`Asia/Dhaka`), Better Auth + JWT guards, and ACID transactions for multi-collection mutations.
   - Keep `client/` and `server/` 100% standalone (never introduce a shared workspace package).

3. **Build Client UI & Fallbacks**
   - Validate forms with Zod, handle loading/error envelopes cleanly, and preserve the 2D toggle fallback for all Three.js 3D coach views.

4. **Write & Run Automated Verification**
   - Add Vitest (+ Supertest on `server/`) tests covering happy paths, RBAC `401`/`403`, edge cutoffs, and concurrent conflicts per [TEST_STRATEGY.md](../../docs/engineering/TEST_STRATEGY.md).
   - Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` in every modified folder (`server/` and/or `client/`).

5. **Update Docs & Commit**
   - Update [STATUS.md](../../docs/project/STATUS.md) (and `docs/architecture/` if contracts changed).
   - Verify against [DEFINITION_OF_DONE.md](../../docs/engineering/DEFINITION_OF_DONE.md) and report in the `AGENTS.md` completion format.
