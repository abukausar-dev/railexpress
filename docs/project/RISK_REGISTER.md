# Risk Register — RailExpress

| ID | Risk | Likelihood | Impact | Mitigation | Status |
| --- | --- | :---: | :---: | --- | --- |
| **RSK-01** | **Concurrent Double-Booking** on overlapping route segments | Medium | Critical | Single-document atomic `findOneAndUpdate` on `trips` with `$not: { $elemMatch }` active segment overlap check (`holds.test.ts`, `concurrency.test.ts`). | Closed |
| **RSK-02** | **Inventory Hoarding** via multiple seat holds | Medium | High | Dedicated `seat_holds` collection with unique index on `userId`, 10-min TTL, and rate limiting on `POST /api/holds` (`holds.test.ts`). | Closed |
| **RSK-03** | **Auth Architecture Drift** between existing Phase 4 custom JWT code and newly approved Better Auth + JWT Hybrid | Low | Medium | `TSK-0201` (`server/`), `TSK-0202` (`client/`), and `TSK-0203` (`seed.ts` + `seedUsers.ts`) migrated all auth flows and demo accounts to Better Auth + `jwt` plugin. | Closed |
| **RSK-04** | **3D Cutaway Coach Lag / WebGL Failure** on mobile or headless environments | Medium | Medium | Interactive Studio 3D cutaway coach (`CoachCutawayScene.tsx`), stateful **2D Seat-Grid toggle** (`SeatGrid2D.tsx`), and `WebGLErrorBoundary`. | Closed |
| **RSK-05** | **Duplicate Checkout / Double Charge** on retries | Medium | High | Mandatory `idempotencyKey` with unique index in `payments`; failed/timed-out attempts preserve hold until TTL (`checkout.test.ts`, `concurrency.test.ts`). | Closed |
| **RSK-06** | **Timezone / Cutoff Drift** (30-min booking & 2-hr cancel) | Low | High | All stop departure timestamps computed in `Asia/Dhaka` (`UTC+06:00`) server-side with unit & integration boundary tests (`29m` vs `31m`, `119m` vs `121m`). | Closed |
| **RSK-07** | **Trip Cancelled While Holds/Bookings Active** | Low | High | Single ACID transaction marks `trips.status = CANCELLED`, clears locks/holds, and sets all `CONFIRMED` PNRs to `CANCELLED_BY_ADMIN` with `100%` refund (`admin.test.ts`). | Closed |
