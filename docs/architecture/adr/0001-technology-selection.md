# ADR-0001: Technology Selection & Application Topology

- **Status:** Accepted
- **Date:** 2026-12-04

---

## Context
RailExpress requires:
1. An interactive 3D cutaway coach seat-selection UI paired with a fast 2D seat-grid fallback.
2. Strong server-side concurrency control (10-minute atomic seat holds, ACID checkout/cancellation) and strict RBAC.
3. Clean separation between frontend (`client/`) and backend (`server/`) for learning clarity, independent deployment, and portfolio readability—without premature microservice complexity.

---

## Decision
1. **Frontend (`client/`):** **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Three.js (`three`, `@react-three/fiber`, `@react-three/drei`) + `better-auth/react`**.
2. **Backend (`server/`):** **Express 5 + TypeScript** structured as a **standalone modular monolith** (`routes → middlewares → services → db`).
3. **Authentication & Tokens:** **Better Auth** (MongoDB adapter, Express `toNodeHandler`, `httpOnly` browser sessions, email verification, password reset, Google OAuth2) paired with **JWT** (Better Auth `jwt` plugin for stateless Bearer tokens + signed JWT payloads for tamper-proof QR e-tickets).
4. **Validation & Testing:** **Zod** across API and form boundaries; **Vitest** (client & server) + **Supertest** (HTTP integration & concurrency tests).
5. **Repository Layout:** Standalone `client/` and `server/` directories (no shared workspace package or microservices).

---

## Alternatives Considered

| Option | Pros | Cons / Why Rejected |
| --- | --- | --- |
| **Next.js Full-Stack (Route Handlers only)** | Single deployment unit. | Mixes 3D UI bundling with long-lived DB connection pools, OAuth callbacks, and custom Express middleware chains; less clear separation of backend API skills in a portfolio. |
| **Microservices (Auth, Search, Booking, Payment services)** | Independent scaling per domain. | Overkill for MVP; introduces distributed sagas/two-phase commits between `holds`, `trips`, `bookings`, and `payments`, inflating latency and operational complexity. |
| **NestJS / Spring Boot** | Built-in DI/decorators. | Heavier boilerplate than Express 5 + TypeScript for a focused 7-phase build. |
| **Custom-Rolled Auth Only** | Zero external auth library. | Higher maintenance risk for OAuth state, session rotation, and token security compared to Better Auth's battle-tested handlers. |
| **Better Auth Without JWT** | Simple cookie sessions only. | Harder to support stateless Bearer API clients or cryptographically verifiable QR e-ticket tokens; solved cleanly via Better Auth's `jwt` plugin + signed QR JWTs. |
| **2D-Only Frontend (No Three.js)** | Simpler UI. | Does not fulfill the confirmed interactive 3D cutaway coach product requirement. |

---

## Consequences
- **Positive:** Clear frontend/backend separation, zero microservice network hops during ACID seat-booking transactions, fast TypeScript iteration, and easy independent hosting.
- **Trade-off:** Without a shared npm package, mirrored DTO interfaces in `client/src/types/` and `server/src/types/` must be kept aligned whenever API contracts evolve.
