---
name: bug-investigation
description: >-
  Use this skill when diagnosing failures, race conditions, auth/cookie issues,
  3D rendering bugs, or cutoff/fare discrepancies in RailExpress.
---

# Bug Investigation Procedure

Isolate root causes systematically before editing code:

## Steps

1. **Reproduce & Narrow Scope**
   - Identify whether the defect lives in `client/`, `server/`, MongoDB state, or Better Auth / cookie configuration.
   - Capture the exact request, response envelope, status code, or test failure output.

2. **Check High-Probability RailExpress Failure Modes**
   - **Segment Math / Inventory:** Verify half-open `[fromStopIndex, toStopIndex)` interval bounds and expired lock filtering (`expiresAt > now`).
   - **Timezone / Cutoffs:** Verify `Asia/Dhaka` (`UTC+06:00`) conversion and boarding-stop offset calculation (`departureAt + departureOffsetMin`).
   - **Auth / Cookies:** Check `credentials: "include"`, `CLIENT_ORIGIN` CORS match, Better Auth session vs. JWKS Bearer resolution, and `emailVerified` status.
   - **3D / Next.js SSR:** Ensure Three.js / R3F components are dynamically imported with `ssr: false` and wrapped in a WebGL error boundary + 2D fallback.

3. **Write a Failing Regression Test First**
   - Add a minimal Vitest (or Supertest) test reproducing the bug before applying the fix.

4. **Fix & Verify**
   - Apply the minimal, clean fix without weakening types, validation, or security guards.
   - Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` in the affected package(s).
   - If a new systemic risk was uncovered, update [RISK_REGISTER.md](../../docs/project/RISK_REGISTER.md).
