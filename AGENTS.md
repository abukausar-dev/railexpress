# RailExpress — Agent Instructions

## 1. Project Purpose
**RailExpress** is a portfolio-grade, synthetic-data **3D multi-stop intercity railway ticket booking platform** for Bangladesh (`BDT` / `৳`). No real-money settlement or live Bangladesh Railway APIs are used in the MVP.

## 2. Approved Architecture
- **Topology:** Standalone `client/` (**Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, Three.js / React Three Fiber**) and standalone `server/` (**Express 5, TypeScript, native `mongodb` driver, Zod**) — no shared workspace package, no microservices.
- **Database:** **MongoDB Atlas (Replica Set)** for single-document atomic seat locking on `trips`, unique `userId` hold enforcement via `seat_holds`, and multi-document ACID transactions on checkout/cancellations.
- **Auth:** **Better Auth + JWT Hybrid** — Better Auth (MongoDB adapter, Express `toNodeHandler`, `httpOnly` browser sessions, email verification, password reset, Google OAuth2) + Better Auth `jwt` plugin (stateless Bearer JWTs) + signed JWT payloads for tamper-proof PNR e-ticket QRs.
- **Payments & 3D:** `PaymentGateway` interface (`SimulatedPaymentGateway` in MVP with `Success`/`Failed`/`Timeout`; post-MVP `SSLCommerz` then `Stripe`); interactive 3D cutaway coach with clickable 3D seats plus a 2D seat-grid toggle.

## 3. Documentation Source of Truth
Read only the relevant docs on demand rather than guessing rules:
- **Product & Business Rules:** `docs/product/PRODUCT_BRIEF.md`, `PRD.md`, `USER_STORIES.md`, `MVP_SCOPE.md`, `REQUIREMENTS.md`
- **Architecture & Contracts:** `docs/architecture/SYSTEM_ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `API_SPECIFICATION.md`, `AUTHORIZATION_MATRIX.md`, `SECURITY_ARCHITECTURE.md`, `adr/`
- **Execution & Quality:** `docs/project/ROADMAP.md`, `STATUS.md`, `RISK_REGISTER.md`, `docs/engineering/IMPLEMENTATION_PLAN.md`, `TEST_STRATEGY.md`, `DEFINITION_OF_DONE.md`

## 4. Coding Conventions
- Keep `client/` and `server/` strictly independent; mirror API DTO types cleanly between `server/src/types/` and `client/src/types/`.
- Validate every API input (`body`, `query`, `params`) and form input with **Zod**.
- Keep business rules server-authoritative: segment overlap (`a < d && b > c`), distance-based `BDT` fares, max `6` seats, `1` active hold/user, `10-min` TTL, `30-min` boarding-stop booking cutoff, and `2-hr` boarding-stop tiered cancellation.
- Timezone baseline is **`Asia/Dhaka` (`UTC+06:00`)**; never trust client timestamps or client-calculated prices.
- Keep functions small, cohesive, and DRY; preserve unrelated comments/docs.

## 5. Security Requirements
- Enforce authentication, `emailVerified === true`, role (`ADMIN`), and resource ownership (`userId`) on the Express server for every protected route (`docs/architecture/AUTHORIZATION_MATRIX.md`).
- Store browser sessions in `httpOnly`, `SameSite=Lax`, `Secure` (prod) cookies; never store session secrets in `localStorage`.
- Use `idempotencyKey` on checkout, rate limiting on auth/hold/checkout/verify endpoints, `helmet`, strict `CLIENT_ORIGIN` CORS, and immutable `audit_logs` for admin/payment actions.
- Never commit `.env` files, credentials, or raw tokens.

## 6. Testing Requirements
- Run inside `server/` and/or `client/` after changes: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
- Every booking/concurrency change requires automated Vitest + Supertest verification (including overlapping vs. non-overlapping multi-stop segments, concurrent lock contention, idempotency, RBAC `401`/`403`, and cutoff/refund calculations).

## 7. Documentation Update Policy
- Update `docs/project/STATUS.md` after every completed milestone.
- Update `docs/architecture/` (`API_SPECIFICATION.md`, `DATABASE_DESIGN.md`, etc.) whenever routes, schemas, or permissions change.
- Update `docs/project/RISK_REGISTER.md` when new risks emerge or mitigations close, and `README.md` when setup or scripts change.

## 8. Destructive Operation Restrictions
- Never run destructive database drops, force-pushes, or `git reset --hard` / history rewrites without explicit user approval.
- Never bypass auth checks, Zod validation, rate limits, or `tsconfig` strictness to make a test pass.
- Do not install extra dependencies or modify `client/`/`server/` boundaries without alignment.

## 9. Completion Reporting Format
Every task report must state concisely:
1. **Files Changed** (with paths/links)
2. **Checks Run & Observed Results** (`typecheck`, `lint`, `test`, `build` with exact pass counts/scope)
3. **Docs Updated** (`STATUS.md`, specs, etc.)
4. **Open Risks / Next Step**
