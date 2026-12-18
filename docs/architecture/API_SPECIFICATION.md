# REST API Specification — RailExpress

Base URL: `/api`
Content-Type: `application/json`

## Standard Response Envelope
- **Success:** `{ "success": true, "data": <T> }`
- **Error:** `{ "success": false, "error": { "code": "<ERROR_CODE>", "message": "<Human message>", "details"?: <object> } }`

### Common Error Codes
| HTTP | Code | Meaning |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Zod schema validation failed or invalid query/cutoff rule |
| `401` | `UNAUTHORIZED` | Missing/expired access token |
| `403` | `FORBIDDEN` / `EMAIL_NOT_VERIFIED` | Insufficient role, non-owner, or unverified email |
| `404` | `NOT_FOUND` | Resource or PNR not found |
| `409` | `SEAT_CONFLICT` / `ACTIVE_HOLD_EXISTS` | Seat segment unavailable or user already has an active hold |
| `402` / `504` | `PAYMENT_FAILED` / `PAYMENT_TIMEOUT` | Simulated payment failed or timed out (hold preserved) |
| `429` | `RATE_LIMIT_EXCEEDED` | Too many requests in rate-limit window |

---

## 1. Health
- **`GET /api/health`** *(Public)*
  - Returns `{ ok: true, service, environment, database: "connected" | "disconnected" | "not_configured", timestamp, version }`.

---

## 2. Authentication (`/api/auth/*` via Better Auth + JWT Plugin)
Handled by **Better Auth** (`toNodeHandler(auth)`) mounted before `express.json()` on `/api/auth/*`, paired with custom profile extension where needed:
- `POST /api/auth/sign-up/email` — create account (`USER` role) + trigger verification email
- `GET /api/auth/verify-email?token=...` — verify email token
- `POST /api/auth/send-verification-email` — resend verification email
- `POST /api/auth/sign-in/email` — verify credentials (requires `emailVerified: true`) + set `httpOnly` session cookie
- `POST /api/auth/sign-out` — invalidate Better Auth session & clear cookies
- `POST /api/auth/request-password-reset` & `POST /api/auth/reset-password` — password recovery flow
- `GET /api/auth/sign-in/social` / `GET /api/auth/callback/google` — Google OAuth2 flow
- `GET /api/auth/get-session` — current authenticated session & user (`id`, `name`, `email`, `phone`, `role`, `emailVerified`)
- `GET /api/auth/token` & `GET /api/auth/jwks` — Better Auth `jwt` plugin endpoints issuing & verifying short-lived stateless JWTs (`Authorization: Bearer <jwt>`)
- `PATCH /api/profile` *(Auth)* — update `phone` / `name` (or via Better Auth `update-user` + `change-password`)

---

## 3. Public Search, Seat Map & PNR Verification

### `GET /api/stations` *(Public)*
- Returns active stations sorted alphabetically: `{ stations: [{ id, code, name, city, division }] }`.

### `GET /api/trains/search` *(Public)*
- **Query:** `from` (station code), `to` (station code), `date` (`YYYY-MM-DD`, within 10-day Dhaka booking window), `seatClass?`
- **Validation:** `from !== to`; rejects dates outside advance window.
- **Response (`200`):**
  ```json
  {
    "trips": [
      {
        "tripId": "...",
        "trainNumber": "701",
        "trainName": "Suborno Express",
        "journeyDate": "2026-12-06",
        "fromStopIndex": 0,
        "toStopIndex": 2,
        "boardingDepartureAt": "2026-12-06T01:00:00.000Z",
        "alightingArrivalAt": "2026-12-06T03:55:00.000Z",
        "durationMinutes": 175,
        "bookable": true,
        "stops": [],
        "classes": [
          { "seatClass": "AC_CHAIR", "fareBDT": 435, "availableSeats": 34 }
        ]
      }
    ]
  }
  ```

### `GET /api/trips/:tripId/seats` *(Public)*
- **Query:** `fromStop` (int >= 0), `toStop` (int > fromStop)
- **Response (`200`):** Returns trip summary, segment fares per class, and coaches with seats (`seatId`, `row`, `col`, `isWindow`, `status: "AVAILABLE" | "LOCKED" | "BOOKED" | "BLOCKED"`).

### `GET /api/bookings/verify` *(Public)*
- **Query:** `pnr`, `contact` (matching passenger phone or email) — or `qrToken` (signed E-Ticket JWT)
- **Response (`200`):** `{ valid: true, pnr, status, trainNumber, trainName, fromStationName, toStationName, boardingDepartureAt, seatIds, totalAmountBDT }` (no account credentials or NID/Passport exposed).

---

## 4. Passenger Seat Holds, Checkout & Bookings *(Auth + Verified)*

### `POST /api/holds` *(Auth + Verified)*
- **Body:** `{ tripId, fromStopIndex, toStopIndex, seatIds: string[] (1..6) }`
- **Rules:** Enforces max 6 seats, 1 active hold/user, 30-min boarding-stop cutoff, atomic non-overlapping segment availability.
- **Response (`201`):** `{ hold: { holdId, tripId, fromStopIndex, toStopIndex, seatIds, unitFareBDT, totalAmountBDT, expiresAt } }`

### `GET /api/holds/active` *(Auth)*
- Returns current user's unexpired hold (if any) so checkout timers survive page refresh.

### `DELETE /api/holds/:holdId` *(Auth, Owner)*
- Releases hold early and returns `{ released: true }`.

### `POST /api/bookings/checkout` *(Auth + Verified)*
- **Body:** `{ holdId, idempotencyKey, methodHint: "SIMULATED_BKASH" | "SIMULATED_NAGAD" | "SIMULATED_CARD", simulatedOutcome?: "SUCCESS" | "FAILED" | "TIMEOUT", passengers: [{ seatId, name, age, gender, phone, email, nidOrPassport? }] }`
- **Response (`201` on `SUCCESS`):** `{ booking, payment }`
- **Response (`402` / `504` on `FAILED` / `TIMEOUT`):** Preserves `holdId` until `expiresAt` and returns retryable error.

### `GET /api/bookings` *(Auth)*
- Lists authenticated user's bookings sorted newest first.

### `GET /api/bookings/:pnr` *(Auth, Owner or Admin)*
- Returns full e-ticket details including passenger list, QR payload, and payment/refund summary.

### `POST /api/bookings/:pnr/cancel` *(Auth, Owner)*
- Enforces `>= 2 hours` before `boardingDepartureAt`, calculates tiered refund (`90%` / `75%` / `50%`), releases seat segments, and returns `{ booking, refundAmountBDT, refundPercentage }`.

### `POST /api/bookings/:pnr/cancel-seats` *(Auth + Verified Email, Owner, Rate-Limited)*
- **Body:** `{ seatIds: string[] }` (1..6 unique seats belonging to the PNR)
- Cancels a subset of seats on a `CONFIRMED` booking (`>= 2h` before `boardingDepartureAt`), computes prorated tiered refund (`90%/75%/50%`), pulls `BOOKED` segments only for cancelled seats inside an ACID transaction, and delegates to full PNR cancel if all remaining seats are selected. Returns `{ booking, cancelledSeatIds, refundAmountBDT, refundPercentage }`.

### `POST /api/bookings/:pnr/reschedule` *(Auth + Verified Email, Owner, Rate-Limited)*
- **Body:** `{ targetTripId: string, targetSeatIds: string[] }` (exact same seat count as active PNR, single class)
- Enforces `>= 2h` cutoff on current boarding departure and `>= 30m` booking cutoff on target trip, atomically reserves `targetSeatIds` with zero-overlap check (`409 SEAT_CONFLICT` if taken), releases old `BOOKED` segments, refunds any downgrade fare delta, updates PNR + passengers, and appends `BOOKING_RESCHEDULED` audit log. Returns `{ booking, fareDifferenceBDT, refundAmountBDT }`.

---

## 4B. Hosted Payments & Webhooks (`/api/payments/*`, `/api/webhooks/*`)

### `GET /api/payments/providers` *(Public)*
- Returns active payment gateway configuration: `{ simulatedEnabled, sslcommerzEnabled, sslcommerzMode: "SANDBOX" | "LIVE", stripeEnabled, stripeMode: "TEST" | "LIVE" }`.

### `POST /api/payments/sslcommerz/init` *(Auth + Verified Email, Rate-Limited)*
- **Body:** `{ holdId, idempotencyKey, passengers[] }`
- Validates active hold, 30-min boarding cutoff, and seat blocks; creates a `PENDING` `SSLCOMMERZ` payment record; initializes an SSLCommerz hosted session; returns `201` `{ gatewayPageUrl, tranId, payment }` (or `503 PAYMENT_GATEWAY_NOT_CONFIGURED` if credentials are unset).

### `POST /api/payments/stripe/init` *(Auth + Verified Email, Rate-Limited)*
- **Body:** `{ holdId, idempotencyKey, passengers[] }`
- Validates active hold, 30-min boarding cutoff, and seat blocks; creates a `PENDING` `STRIPE` payment record; creates a Stripe Checkout Session in `BDT`; returns `201` `{ checkoutUrl, sessionId, payment }` (or `503 PAYMENT_GATEWAY_NOT_CONFIGURED` if credentials are unset).

### `GET /api/payments/stripe/session/:sessionId` *(Auth, Owner)*
- Returns `{ sessionId, status, pnr?, failureReason? }` so the client can resolve the confirmed PNR immediately after returning from Stripe Checkout (`403` for non-owners).

### `POST /api/webhooks/sslcommerz/ipn` *(Server-to-Server, Rate-Limited)*
- Validates `val_id`, `tran_id`, `currency: "BDT"`, and exact server-computed `amountBDT` against the SSLCommerz Validator API before atomically settling `PENDING → PAID` and `LOCKED → BOOKED` inside a MongoDB ACID transaction. Idempotent on duplicate deliveries and concurrent browser-redirect races.

### `POST /api/webhooks/sslcommerz/success` | `/fail` | `/cancel` *(Gateway Redirect Callbacks)*
- `/success` validates and settles idempotently, then `303` redirects to `${CLIENT_ORIGIN}/bookings/:pnr?payment=sslcommerz_success` (or `/checkout?payment=failed` on error).
- `/fail` and `/cancel` mark the `PENDING` payment `FAILED`, **preserve the active `seat_holds` record** for retry, and `303` redirect to `${CLIENT_ORIGIN}/checkout?payment=failed|cancelled`.

### `POST /api/webhooks/stripe` *(Signed Stripe Webhook, Rate-Limited)*
- Verifies `Stripe-Signature` HMAC-SHA256 against the raw request body with a 5-minute timestamp tolerance (`400 INVALID_WEBHOOK_SIGNATURE` on mismatch).
- On `checkout.session.completed` (`payment_status === "paid"`), validates `currency === "bdt"` and exact `amount_total === amountBDT * 100`, then atomically settles `PENDING → PAID` and `LOCKED → BOOKED` idempotently.
- On `checkout.session.expired` / `checkout.session.async_payment_failed`, marks the `PENDING` payment `FAILED` while **preserving the active `seat_holds` record** for retry.

---

## 5. Operations Admin (`/api/admin/*`) *(Auth + `role === "ADMIN"`)*
- `GET /api/admin/analytics` — Revenue (`BDT`), net refunds, bookings by status, occupancy %.
- `GET|POST /api/admin/stations` & `PATCH /api/admin/stations/:id` — Manage stations.
- `GET|POST /api/admin/trains` & `PATCH /api/admin/trains/:id` — Manage trains, stops, coaches, and `ratePerKm`.
- `GET /api/admin/trips/:tripId` — Detailed seat map & live lock/block state for seat maintenance.
- `GET /api/admin/trips` & `POST /api/admin/trips/generate` — View and generate daily trips for a date range.
- `PATCH /api/admin/trips/:tripId/seats/block` — `{ seatIds, blocked: boolean }` — Maintenance block/unblock.
- `POST /api/admin/trips/:tripId/cancel` — Cancels trip, invalidates holds, transitions confirmed PNRs to `CANCELLED_BY_ADMIN` with `100%` refund.
- `GET /api/admin/bookings` — Filterable list of all platform bookings.
- `POST /api/admin/bookings/:pnr/cancel` — Cancels an individual confirmed PNR with `100%` refund, releases `BOOKED` seat segments, updates `payments` to `REFUNDED`, and appends `ADMIN_BOOKING_CANCELLED` audit log.
- `GET /api/admin/users` & `PATCH /api/admin/users/:id/role` — Lists registered accounts and promotes/demotes `USER` ↔ `ADMIN` (blocks self-demotion; logs `ADMIN_USER_ROLE_UPDATED`).
- `GET /api/admin/audit-logs` — Paginated audit log stream.
