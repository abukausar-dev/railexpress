---
name: code-review
description: >-
  Use this skill when reviewing a RailExpress pull request, diff, or completed
  milestone for architectural consistency, concurrency safety, RBAC security,
  and code quality.
---

# Code Review Procedure

Review changes systematically against RailExpress product and architecture standards:

## Review Checklist

1. **Product & Architecture Alignment**
   - Verify changes match [REQUIREMENTS.md](../../docs/product/REQUIREMENTS.md) and [API_SPECIFICATION.md](../../docs/architecture/API_SPECIFICATION.md).
   - Confirm `client/` and `server/` remain completely standalone without cross-folder imports.

2. **Concurrency, Transactions & State Integrity**
   - Check multi-stop overlap math (`a < d && b > c`) and confirm seat locking uses atomic predicates (`trips.findOneAndUpdate`) + `seat_holds` unique `userId` enforcement.
   - Confirm checkout, cancellation, and admin trip cancel wrap multi-collection writes in MongoDB ACID transactions and preserve holds on `FAILED`/`TIMED_OUT` payments.

3. **Security & Authorization (`AUTHORIZATION_MATRIX.md` / `SECURITY_ARCHITECTURE.md`)**
   - Verify `requireAuth`, `requireVerifiedEmail`, `requireAdmin`, and `userId` ownership checks exist on every protected route.
   - Confirm fares, seat limits (`<= 6`), and cutoffs (`30m` / `2h` from boarding stop) are computed server-side—never trusted from client payloads.
   - Verify no secrets, raw tokens, or password hashes leak in responses or logs.

4. **Code Quality & Tests**
   - Check for duplicated logic, unhandled async errors, or missing Zod validation.
   - Verify [TEST_STRATEGY.md](../../docs/engineering/TEST_STRATEGY.md) coverage and confirm `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` pass.

5. **Output**
   - Report findings ordered by severity (`Critical` → `High` → `Medium` → `Low`) with exact file paths, line references, and concrete fixes.
