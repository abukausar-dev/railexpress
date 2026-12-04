# Project Status — RailExpress

- **Current Phase:** Agent-Ready Setup & Planning Complete → Ready to start **M2 (Better Auth + JWT Migration & DB Alignment)**
- **Last Git Commit (Code Baseline):** `42690cb` on `main` (followed by M0 product, architecture, engineering docs, and `.agents/skills/` baseline)

## What Exists in the Codebase Today
- **Standalone Structure:** `client/` (Next.js 15 + React 19 + Tailwind CSS v4 + Three.js/R3F) and `server/` (Express 5 + native `mongodb` + Zod + Vitest/Supertest).
- **Implemented & Verified (`42690cb`):**
  - `GET /api/health` with live DB status reporting.
  - MongoDB singleton, initial indexes, segment-overlap utility (`server/src/utils/segments.ts`), and idempotent `pnpm seed`.
  - Phase 2 landing page with Three.js hero train + 2D fallback toggle (`client/src/app/page.tsx`).
  - Phase 4 custom JWT auth implementation (`server/src/routes/auth.ts`, `client/src/app/login|register|verify-email|forgot-password|reset-password|profile`).

## Delta Required to Match Approved Architecture
1. **Auth Migration:** Replace the Phase 4 hand-rolled auth routes/client with **Better Auth + JWT Hybrid** (`better-auth` MongoDB adapter + `jwt` plugin + `better-auth/react`) per [SYSTEM_ARCHITECTURE.md](../architecture/SYSTEM_ARCHITECTURE.md).
2. **Database Schema Alignment:** Add `seat_holds` collection (`userId` unique + TTL), update `BookingStatus` (`CONFIRMED | CANCELLED_BY_USER | CANCELLED_BY_ADMIN`), `PaymentStatus` (`PENDING | PAID | FAILED | TIMED_OUT | REFUNDED`), and boarding-stop departure calculation.
3. **Unbuilt MVP Features:** Search & 3D cutaway coach (`M3`), atomic locking/checkout/PNR/cancellation (`M4`), and Admin console (`M5`).

## Local Environment Status
- `server/.env` and `client/.env.local` are not yet created locally (user has `MONGODB_URI` ready when resuming runtime execution).
