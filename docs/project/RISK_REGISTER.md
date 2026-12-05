# Risk Register — RailExpress

| ID | Risk | Likelihood | Impact | Mitigation | Status |
| --- | --- | :---: | :---: | --- | --- |
| **RSK-01** | **Concurrent Double-Booking** on overlapping route segments | Medium | Critical | Single-document atomic `findOneAndUpdate` on `trips` with `$nor` active segment overlap check + Supertest parallel race tests. | Mitigated in design; tests pending in M4 |
| **RSK-02** | **Inventory Hoarding** via multiple seat holds | Medium | High | Dedicated `seat_holds` collection with unique index on `userId` + 10-min TTL + rate limiting on `POST /api/holds`. | Mitigated in design; pending M2/M4 |
| **RSK-03** | **Auth Architecture Drift** between existing Phase 4 custom JWT code and newly approved Better Auth + JWT Hybrid | Medium | Medium | `TSK-0201` migrated server auth to Better Auth + `jwt` plugin; complete `TSK-0202` (client) and `TSK-0203` (seed alignment) to close remaining drift. | Partially mitigated (`server/` done; `client/` & `seed` pending) |
| **RSK-04** | **3D Cutaway Coach Lag / WebGL Failure** on mobile or headless environments | Medium | Medium | Provide a stateful **2D Seat-Grid toggle** + WebGL error boundary; keep seat geometry lightweight/instanced. | Partially built (hero toggle done; coach pending M3) |
| **RSK-05** | **Duplicate Checkout / Double Charge** on retries | Medium | High | Mandatory `idempotencyKey` with unique index in `payments`; failed/timed-out attempts preserve hold until TTL. | Mitigated in design; pending M4 |
| **RSK-06** | **Timezone / Cutoff Drift** (30-min booking & 2-hr cancel) | Low | High | Compute all stop departure timestamps in `Asia/Dhaka` (`UTC+06:00`) server-side and unit-test boundary minutes (`29m` vs `31m`, `119m` vs `121m`). | Pending M3/M4 |
| **RSK-07** | **Trip Cancelled While Holds/Bookings Active** | Low | High | Single ACID transaction marks `trips.status = CANCELLED`, clears locks/holds, and sets all `CONFIRMED` PNRs to `CANCELLED_BY_ADMIN` with `100%` refund. | Mitigated in design; pending M5 |
