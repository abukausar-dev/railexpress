# RailExpress

A portfolio-grade, synthetic-data **3D multi-stop intercity railway ticket booking platform** for Bangladesh (`BDT` / `৳`).

## Architecture Overview
- **`client/`** — Standalone Next.js 15 (App Router, React 19, TypeScript, Tailwind CSS v4, Three.js / React Three Fiber) frontend with Light/Dark dual themes, Bangla/English (`EN`/`বাং`) i18n switcher, Profile dropdown menu, global toast feedback, interactive 3D cutaway coach + 2D seat-grid toggle, multi-gateway checkout (`Simulated`, `SSLCommerz`, `Stripe`), actionable `/bookings` passenger dashboard (active hold banner, KPIs, partial cancel, date reschedule, rebook), `/verify-pnr`, and actionable `/admin` operations console (triage alerts, charts, CSV export, fare editor, user role management).
- **`server/`** — Standalone Express 5 (TypeScript, native `mongodb` driver, Zod, Vitest + Supertest) modular monolith API backed by MongoDB Atlas (Replica Set), Better Auth + JWT Hybrid authentication, and `PaymentGateway` adapters (`Simulated`, `SSLCommerz` with IPN validation, `Stripe` with HMAC-SHA256 signed webhooks).
- **`docs/`** — Product specifications, system/database/security architecture, ADRs, roadmap, and engineering standards.
- **`.agents/skills/`** — On-demand procedural skills for feature implementation, code review, and bug investigation.

## Quick Start

Run `server/` and `client/` in two separate terminals:

### 1. Backend (`server/`)
```bash
cd server
cp .env.example .env   # Configure MONGODB_URI and auth secrets
pnpm install
pnpm seed              # Seeds synthetic stations, multi-stop trains, 10-day trips & demo accounts
pnpm dev               # Express API on http://localhost:5000
```

> **Seeded Demo Accounts (`pnpm seed`):**
> - Passenger: `passenger@railexpress.bd` / `Passenger@12345`
> - Operations Admin (`/admin`): `admin@railexpress.bd` / `Admin@12345`

> **Optional Live Gateway & OAuth Credentials (`server/.env`):**
> - Google OAuth2: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
> - SSLCommerz Sandbox/Live: `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWD`, `SSLCOMMERZ_IS_LIVE`, `SERVER_PUBLIC_URL`
> - Stripe Test/Live: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`

### 2. Frontend (`client/`)
```bash
cd client
pnpm install
pnpm dev               # Next.js app on http://localhost:3000
```

## Verification Commands
Run independently inside `server/` and `client/`:
- `pnpm typecheck` — TypeScript check (`tsc --noEmit`)
- `pnpm lint` — ESLint check
- `pnpm test` — Vitest automated suite (`Vitest + Supertest` on `server/`)
- `pnpm build` — Production build

## Key Documentation
- **Agent Instructions:** [AGENTS.md](./AGENTS.md)
- **Product Docs:** [PRODUCT_BRIEF.md](./docs/product/PRODUCT_BRIEF.md) · [PRD.md](./docs/product/PRD.md) · [REQUIREMENTS.md](./docs/product/REQUIREMENTS.md) · [USER_STORIES.md](./docs/product/USER_STORIES.md) · [MVP_SCOPE.md](./docs/product/MVP_SCOPE.md)
- **Architecture Docs:** [SYSTEM_ARCHITECTURE.md](./docs/architecture/SYSTEM_ARCHITECTURE.md) · [DATABASE_DESIGN.md](./docs/architecture/DATABASE_DESIGN.md) · [API_SPECIFICATION.md](./docs/architecture/API_SPECIFICATION.md) · [AUTHORIZATION_MATRIX.md](./docs/architecture/AUTHORIZATION_MATRIX.md) · [SECURITY_ARCHITECTURE.md](./docs/architecture/SECURITY_ARCHITECTURE.md)
- **Project & Engineering:** [ROADMAP.md](./docs/project/ROADMAP.md) · [STATUS.md](./docs/project/STATUS.md) · [IMPLEMENTATION_PLAN.md](./docs/engineering/IMPLEMENTATION_PLAN.md) · [TEST_STRATEGY.md](./docs/engineering/TEST_STRATEGY.md) · [DEFINITION_OF_DONE.md](./docs/engineering/DEFINITION_OF_DONE.md)
