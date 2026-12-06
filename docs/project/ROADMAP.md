# Delivery Roadmap — RailExpress

Detailed task IDs, dependencies, and parallel tracks live in [TASK_BREAKDOWN.md](../engineering/TASK_BREAKDOWN.md).

## Milestone Overview

| Milestone | Epics & Tasks | Scope | Status |
| --- | --- | --- | --- |
| **M0 — Product, Architecture & Agent Setup** | Discovery, PRD, ADRs, Docs, Skills | Complete specs (`docs/product/`, `docs/architecture/`, `docs/engineering/`, `AGENTS.md`, `.agents/skills/`) | **Done** |
| **M1 — Foundation & DB Baseline** | `EP-01` (`TSK-0101`, `TSK-0102`) | Standalone `client/` + `server/`, `/api/health`, 3D hero shell, MongoDB singleton, segment utils & seed script | **Done** |
| **M2 — DB Schema Alignment & Auth Migration** | `EP-01` (`TSK-0103`), `EP-02` (`TSK-0201`–`TSK-0203`) | `seat_holds` + booking/payment states + boarding cutoffs; migrate auth to **Better Auth + JWT Hybrid** | **Done** |
| **M3 — Multi-Stop Search & 3D Cutaway Coach** | `EP-03` (`TSK-0301`–`TSK-0304`) | Stations & search APIs (7–10d, 30m cutoff, distance fares), seat map API, `/search`, clickable 3D cutaway coach + 2D toggle | **In Progress** |
| **M4 — Seat Holds, Checkout, PNR & Cancellation** | `EP-04` (`TSK-0401`–`TSK-0404`), `EP-05` (`TSK-0501`–`TSK-0502`) | Atomic 10-min holds (`<=6` seats, 1/user), `SimulatedPaymentGateway`, ACID checkout, signed QR PNR, `/verify-pnr`, 2h tiered cancel, `/bookings` | **Planned** |
| **M5 — Operations Admin & Hardening** | `EP-06` (`TSK-0601`–`TSK-0603`), `EP-07` (`TSK-0701`) | Admin stations/trains/trips CRUD, seat blocks, trip cancel (100% refund), analytics, `audit_logs`, parallel race suite & E2E verification | **Planned** |
| **M6 — Post-MVP Enhancements** | `EP-08` (`TSK-0801`–`TSK-0803`) | Real **SSLCommerz** (first) then **Stripe** (second), partial cancel, rescheduling, Bangla/English i18n | **Deferred** |
