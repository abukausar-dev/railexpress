# ADR-0002: Database Selection — MongoDB Atlas vs. PostgreSQL

- **Status:** Accepted
- **Date:** 2026-12-04

---

## Context
RailExpress manages hierarchical train templates (trains → stops → coaches → seats), date-specific daily trips with dynamic multi-stop segment reservations `[fromStopIndex, toStopIndex)`, strict 10-minute seat locks, ACID booking/payment/cancellation transactions, and evolving payment gateway metadata (`Simulated` → `SSLCommerz` → `Stripe`).

We evaluated **PostgreSQL** vs. **MongoDB (Atlas Replica Set)** across data relationships, transactions, constraints, concurrent reservations, query patterns, and maintainability.

---

## Decision
Select **MongoDB (Atlas Replica Set)** accessed via the official native `mongodb` Node.js driver, using:
- Embedded `stops[]`, `ratePerKm`, and `seats[]` (with per-seat `reservations[]`) inside `trips` for single-document read/lock atomicity.
- A dedicated `seat_holds` collection with a unique `userId` index + TTL index to enforce the "1 active hold per user" invariant.
- Multi-document ACID transactions across `trips`, `seat_holds`, `bookings`, and `payments` during checkout confirmation, passenger cancellation, and admin trip cancellation.

---

## Comparison Summary

| Dimension | PostgreSQL | MongoDB Atlas (Chosen) |
| --- | --- | --- |
| **Relationships** | Normalized tables + foreign keys; seat map requires multi-table joins. | Single-document `trips` read returns full stops, fares, coaches, and seat reservations in 1 query. |
| **Transactions** | Native ACID across all tables. | Native multi-document ACID transactions on Replica Sets (`checkout`, `cancel`, `trip cancel`). |
| **Constraints** | Native `FOREIGN KEY` and `EXCLUDE USING gist` range constraints. | Unique & TTL indexes (`pnr`, `idempotencyKey`, `userId` hold); interval overlap enforced via atomic `findOneAndUpdate` predicates. |
| **Concurrency** | Row locks / serialization errors on competing transactions. | Single-document atomic write lock on `trips` serializes concurrent seat holds cleanly with zero deadlocks. |
| **Query Patterns** | Strong for complex SQL joins. | Fast indexed reads for segment search, seat maps, user bookings, and PNR verification. |
| **Maintainability** | Schema migrations (`ALTER TABLE`) for coach/payment evolution. | Snapshot-safe `trips` documents and flexible `payments` provider metadata (`SSLCommerz` / `Stripe`). |

---

## Consequences & Mitigations
- **Positive:** Sub-millisecond single-document seat map loads, deadlock-free atomic segment locking on `trips`, natural snapshot isolation when admin edits master `trains`, and seamless continuity with the already-initialized `server/src/db/` MongoDB layer.
- **Risk:** MongoDB lacks declarative SQL foreign keys and `EXCLUDE` interval constraints.
- **Mitigation:** Centralize all segment overlap checks in `server/src/utils/segments.ts` + atomic repository queries, enforce Zod schemas at every API boundary, enforce unique/TTL indexes via `ensureDatabaseIndexes()`, and prove race safety with concurrent Vitest + Supertest tests.
