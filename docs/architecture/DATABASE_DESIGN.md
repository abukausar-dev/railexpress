# Database Design & Selection — RailExpress

## 1. MongoDB vs. PostgreSQL Comparison

| Criterion | PostgreSQL | MongoDB (Atlas Replica Set) | Impact for RailExpress |
| --- | --- | --- | --- |
| **Data Relationships** | Strong normalized foreign keys (`stations`, `trains`, `stops`, `trips`, `seats`, `bookings`). | Document embedding (`stops[]`, `coaches[]`, `seats[]` inside `trains` & `trips`) plus referenced `bookings`, `payments`, `users`. | A trip's seat map (`~160` seats + reservations) loads in **one indexed document read** in MongoDB instead of multi-table joins across `trips → coaches → seats → reservations`. |
| **Transactions** | Native multi-statement ACID transactions across all tables with row/predicate locks. | Multi-document ACID transactions across collections (since v4.0 on Replica Sets) + single-document atomic `findOneAndUpdate`. | Checkout confirmation (`trips` + `bookings` + `payments` + `seat_holds`) and admin trip cancellation (`trips` + `bookings` + `payments`) both require multi-entity atomicity—supported by **both**. |
| **Constraints** | Declarative `FOREIGN KEY`, `CHECK`, and `EXCLUDE USING gist (int4range ...)` for interval non-overlap. | Unique & sparse/partial indexes, schema validation; **no native foreign keys or range-exclusion constraints**. | PostgreSQL can enforce `[fromStop, toStop)` overlap declaratively at the DB layer; MongoDB must enforce interval overlap via atomic `findOneAndUpdate` predicates and verified integration tests. |
| **Concurrent Reservations** | Row-level `SELECT ... FOR UPDATE` or `EXCLUDE` constraint causes competing transactions to serialize or fail cleanly. | Single-document write lock on the `trips` document serializes concurrent `findOneAndUpdate` calls with `$nor` overlap checks deterministically. | Because all seats of a single `(train, date)` trip reside in one `trips` document (~30–80 KB), locking 1–6 seats atomically is a **single-document atomic operation** in MongoDB with zero distributed lock overhead. |
| **Query Patterns** | Great for ad-hoc reporting joins across bookings, users, and stops. | Optimal for document-centric reads: train search (`stops.stationCode` + `journeyDate`), seat map render (1 doc), user bookings (`userId` index), PNR lookup (`pnr` unique index). | Read-heavy seat map & route timeline queries require zero joins; admin analytics use simple indexed aggregation pipelines. |
| **Maintainability** | Rigid migrations (`ALTER TABLE`) whenever coach layouts or payment metadata evolve. | Flexible subdocuments (`passengers[]`, provider-specific payment payloads for `Simulated` → `SSLCommerz` → `Stripe`), snapshot-safe `trips`. | Trip snapshots stay naturally self-contained; adding SSLCommerz/Stripe metadata requires no table migrations. |

### Database Recommendation
**Recommendation: MongoDB (Atlas Replica Set)**
1. **Atomic Single-Document Seat Locking:** Embedding a trip's seats and segment reservations inside `trips` enables locking 1–6 seats across `[fromStopIndex, toStopIndex)` in **one atomic `findOneAndUpdate`**, eliminating multi-row deadlock risks.
2. **Natural Snapshot Isolation:** Copying `stops[]` and `ratePerKm` onto each `trips` document isolates historical/active trips from admin edits to master `trains`.
3. **ACID Multi-Document Checkout & Trip Cancel:** MongoDB Atlas Replica Sets provide full multi-document ACID transactions for `checkout` and `admin trip cancellation`.
4. **Codebase Continuity:** Aligns directly with the existing native `mongodb` driver and seeded schema structure in `server/`.

*Mitigation for MongoDB's lack of SQL `FOREIGN KEY` / `EXCLUDE` constraints:* Enforce strict Zod schemas at the API boundary, use unique/partial indexes (`pnr`, `idempotencyKey`, `userId` active hold), centralize all segment-overlap predicates in one tested repository module, and run automated concurrency race tests.

---

## 2. Entity-Relationship Model

```mermaid
erDiagram
    USERS ||--o| SEAT_HOLDS : "at most 1 active"
    USERS ||--o{ BOOKINGS : "owns"
    USERS ||--o{ PAYMENTS : "initiates"
    STATIONS ||--o{ TRAINS : "stops at"
    TRAINS ||--o{ TRIPS : "generates daily"
    TRIPS ||--o{ SEAT_HOLDS : "temporarily locks"
    TRIPS ||--o{ BOOKINGS : "confirms"
    BOOKINGS ||--o{ PAYMENTS : "settled by"
    USERS ||--o{ AUDIT_LOGS : "recorded in"
```

---

## 3. Collections, Fields & Indexes

### 3.1 `user`, `session`, `account`, `verification`, `jwks` *(Managed by Better Auth MongoDB Adapter)*
- **`user`:** `_id`, `name`, `email` (`unique`), `emailVerified`, `image?`, `phone?` (`additionalFields`), `role` (`"USER" | "ADMIN"`, `additionalFields`), `createdAt`, `updatedAt`.
- **`session`:** `_id`, `userId`, `token` (`unique`), `expiresAt`, `ipAddress`, `userAgent`, timestamps.
- **`account`:** `_id`, `userId`, `accountId`, `providerId` (`"credential" | "google"`), `password?` (Better Auth scrypt hash), OAuth tokens, timestamps.
- **`verification`:** `_id`, `identifier`, `value`, `expiresAt`, timestamps (handles email verification & password reset tokens with TTL).
- **`jwks`:** Public/private signing key metadata managed by Better Auth's `jwt` plugin for stateless JWT verification.

### 3.2 `stations`
- **Fields:** `_id`, `code` (uppercase e.g. `DAC`), `name`, `city`, `division`, `active`, `createdAt`, `updatedAt`
- **Indexes:** `{ code: 1 }` (`unique`), `{ active: 1 }`

### 3.3 `trains` *(Master Template)*
- **Fields:** `_id`, `trainNumber`, `name`, `runningDays` (`0..6`), `departureTimeHHMM` (`Asia/Dhaka`), `stops[]` (`stopIndex`, `stationId`, `stationCode`, `stationName`, `arrivalOffsetMin`, `departureOffsetMin`, `distanceKm`), `coaches[]` (`coachCode`, `seatClass`, `rows`, `cols`, `seats[]`), `ratePerKm` (`Record<SeatClass, number>`), `active`, `createdAt`, `updatedAt`
- **Indexes:** `{ trainNumber: 1 }` (`unique`), `{ active: 1 }`

### 3.4 `trips` *(Date-Specific Operating Run)*
- **Fields:** `_id`, `trainId`, `trainNumber`, `trainName`, `journeyDate` (`YYYY-MM-DD`), `departureAt` (UTC Date for `Asia/Dhaka` start), `status` (`SCHEDULED | CANCELLED`), `stops[]` (snapshot with `departureAt` / `arrivalAt` offsets), `ratePerKm` (snapshot), `seats[]`:
  - `seatId`, `coachCode`, `seatClass`, `row`, `col`, `isWindow`, `blocked`
  - `reservations[]`: `{ fromStopIndex, toStopIndex, status: "LOCKED" | "BOOKED", userId, holdId?, expiresAt?, bookingId? }`
- **Indexes:**
  - `{ trainId: 1, journeyDate: 1 }` (`unique`)
  - `{ journeyDate: 1, status: 1 }`
  - `{ "stops.stationCode": 1, journeyDate: 1 }`

### 3.5 `seat_holds` *(Enforces 1 Active Hold Per User)*
- **Fields:** `_id`, `holdId` (UUID), `userId`, `tripId`, `fromStopIndex`, `toStopIndex`, `seatIds[]`, `unitFareBDT`, `totalAmountBDT`, `expiresAt`, `createdAt`
- **Indexes:**
  - `{ userId: 1 }` (`unique`) — guarantees a user can never hold two simultaneous seat batches
  - `{ holdId: 1 }` (`unique`)
  - `{ expiresAt: 1 }` (`expireAfterSeconds: 0` TTL) — auto-cleans abandoned holds

### 3.6 `bookings`
- **Fields:** `_id`, `pnr` (unique, e.g. `RE-8X4K2M`), `userId`, `tripId`, `trainId`, `trainNumber`, `trainName`, `fromStopIndex`, `toStopIndex`, `fromStationCode`, `toStationCode`, `fromStationName`, `toStationName`, `boardingDepartureAt`, `alightingArrivalAt`, `seatIds[]`, `passengers[]` (`seatId`, `name`, `age`, `gender`, `phone`, `email`, `nidOrPassport?`), `totalAmountBDT`, `refundAmountBDT`, `status` (`CONFIRMED | CANCELLED_BY_USER | CANCELLED_BY_ADMIN`), `cancelledAt?`, `createdAt`, `updatedAt`
- **Indexes:** `{ pnr: 1 }` (`unique`), `{ userId: 1, createdAt: -1 }`, `{ tripId: 1, status: 1 }`

### 3.7 `payments`
- **Fields:** `_id`, `idempotencyKey` (`unique`), `holdId`, `bookingId` (nullable until `PAID`), `userId`, `provider` (`SIMULATED | SSLCOMMERZ | STRIPE`), `providerTxnId`, `valId?`, `bankTranId?`, `stripeSessionId?`, `stripePaymentIntentId?`, `methodHint`, `amountBDT`, `refundAmountBDT`, `status` (`PENDING | PAID | FAILED | TIMED_OUT | REFUNDED`), `failureReason?`, `pendingCheckout?` (`passengers[]`, cleared on settlement/failure), `createdAt`, `updatedAt`
- **Indexes:** `{ idempotencyKey: 1 }` (`unique`), `{ bookingId: 1 }`, `{ holdId: 1 }`

### 3.8 `audit_logs`
- **Fields:** `_id`, `actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, `metadata`, `createdAt`
- **Indexes:** `{ createdAt: -1 }`, `{ resourceType: 1, resourceId: 1 }`

---

## 4. Concurrency & Transaction Boundaries

1. **Hold Acquisition (`POST /api/holds`):**
   - Check `boardingDepartureAt - now >= 30 minutes` (`BR-004`).
   - Run MongoDB ACID transaction (or ordered atomic operations with rollback):
     1. Insert `seat_holds` (fails immediately with `409 ACTIVE_HOLD_EXISTS` if user already has an unexpired hold; if an expired hold exists for `userId`, delete it first).
     2. Run atomic `trips.findOneAndUpdate` checking `status === "SCHEDULED"`, every requested `seatId` has `blocked === false`, and **none** of `seat.reservations` is active (`status === "BOOKED"` or `expiresAt > now`) AND overlaps `[fromStopIndex, toStopIndex)`. Also lazily pull expired `LOCKED` reservations on those seats.
     3. If `trips` update returns `null`, abort transaction (rolling back `seat_holds`) and return `409 SEAT_CONFLICT`.
2. **Checkout Confirmation (`POST /api/bookings/checkout`):**
   - Check idempotency key in `payments`.
   - Validate `seat_holds` exists for `userId` and `expiresAt > now`.
   - Run `PaymentGateway.initiatePayment()`.
   - If `FAILED` or `TIMED_OUT`: record `payments` row (`FAILED`/`TIMED_OUT`), keep `seat_holds` + `LOCKED` segments intact, and return `402` / `504` so user can retry within remaining TTL.
   - If `PAID`: inside a **MongoDB ACID transaction**, insert `bookings` (`CONFIRMED`), update `trips` converting matching `LOCKED` entries (`holdId`) to `BOOKED` (`bookingId`), persist `payments` (`PAID`, `bookingId`), and delete `seat_holds`.
3. **Passenger Cancellation (`POST /api/bookings/:pnr/cancel`):**
   - Inside a **MongoDB ACID transaction**: verify ownership, `status === "CONFIRMED"`, and `boardingDepartureAt - now >= 2 hours`; compute tiered `refundAmountBDT`; update `bookings` to `CANCELLED_BY_USER`; update `payments` to `REFUNDED`; pull `BOOKED` segments matching `bookingId` from `trips`.
4. **Admin Trip Cancellation (`POST /api/admin/trips/:tripId/cancel`):**
   - Inside a **MongoDB ACID transaction**: mark `trips.status = "CANCELLED"`, clear all `LOCKED`/`BOOKED` reservations and delete any `seat_holds` for `tripId`, transition all `CONFIRMED` bookings on `tripId` to `CANCELLED_BY_ADMIN` with `refundAmountBDT = totalAmountBDT` (100%), and mark their `payments` as `REFUNDED`.
5. **Partial Seat Cancellation & Rescheduling (`POST /api/bookings/:pnr/cancel-seats`, `/reschedule`):**
   - Partial cancel pulls `BOOKED` segments only for cancelled `seatIds`, prorates tiered refunds, and keeps remaining seats `CONFIRMED` inside an ACID transaction.
   - Reschedule atomically reserves `targetSeatIds` on the target trip with zero-overlap check (`409 SEAT_CONFLICT` if taken), releases old `BOOKED` segments, refunds any downgrade fare delta, and updates `bookings` + `audit_logs`.
