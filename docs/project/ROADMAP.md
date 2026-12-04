t# Delivery Roadmap — RailExpress

## Milestone Overview

| Milestone | Scope | Status |
| --- | --- | --- |
| **M0 — Discovery, Product & Architecture** | Product brief, PRD, user stories, requirements, system/DB/API/security specs, ADRs, and agent-ready workspace setup | **Done** |
| **M1 — Standalone Foundation & 3D Hero** | Standalone `client/` + `server/`, `/api/health`, design system, Three.js train hero + 2D toggle, MongoDB singleton & seed script | **Done** |
| **M2 — Auth Alignment (Better Auth + JWT)** | Migrate Phase 4 custom auth baseline to **Better Auth** (MongoDB adapter, email verify, reset, Google OAuth) + `jwt` plugin + `seat_holds` schema/indexes | **Next** |
| **M3 — Multi-Stop Search & 3D Cutaway Coach** | `GET /api/stations`, `GET /api/trains/search` (30-min boarding cutoff + distance fares), `GET /api/trips/:id/seats`, clickable 3D cutaway coach + 2D grid toggle | **Planned** |
| **M4 — Seat Holds, Checkout, PNR & Cancellation** | Atomic `POST /api/holds` (max 6 seats, 10-min TTL, 1 hold/user), `SimulatedPaymentGateway`, signed QR PNR e-ticket, public PNR verify, 2h tiered cancellation | **Planned** |
| **M5 — Operations Admin Console & Hardening** | Admin analytics, Stations/Trains/Trips CRUD, seat maintenance block, trip cancel (100% refund), `audit_logs`, concurrency & E2E verification | **Planned** |
| **M6 — Post-MVP Enhancements** | Real **SSLCommerz** (first) and **Stripe** (second) gateways, partial cancellation, rescheduling, Bangla/English i18n | **Deferred** |
