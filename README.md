# RailExpress

A full-stack **3D multi-stop intercity railway ticket booking platform** for Bangladesh (`BDT` / `৳`).

## Project Structure

`client/` and `server/` are **100% standalone** TypeScript projects:

```text
railway-express-ticket/
├── client/          # Next.js 15 (React 19, Tailwind CSS v4, Three.js / R3F, Vitest)
├── server/          # Express 5 (TypeScript, native MongoDB driver, Zod, Vitest + Supertest)
├── docs/            # Architecture spec & milestone progress log
├── .env.example     # Reference environment variables
└── .gitignore
```

## Quick Start

Run the backend and frontend in two separate terminals:

### 1. Backend (`server/`)
```bash
cd server
cp .env.example .env   # Add your MONGODB_URI
pnpm install
pnpm seed              # Seeds stations, multi-stop trains, 7-day trips & demo users
pnpm dev               # Starts Express API on http://localhost:5000
```

### 2. Frontend (`client/`)
```bash
cd client
pnpm install
pnpm dev        # Starts Next.js app on http://localhost:3000
```

## Verification Commands

Run inside either `server/` or `client/`:
- `pnpm typecheck` — TypeScript check
- `pnpm lint` — ESLint check
- `pnpm test` — Vitest suite (`Vitest + Supertest` on server)
- `pnpm build` — Production build

## Documentation & Roadmap
- System architecture, MongoDB collections, and API contracts: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Phase-by-phase build log & verification history: [docs/PROGRESS.md](./docs/PROGRESS.md)
