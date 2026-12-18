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
- `GET /api/admin/audit-logs` — Paginated audit log stream.
