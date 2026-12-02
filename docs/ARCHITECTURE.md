# RailExpress — System Architecture & API Specification

**RailExpress** is a 3D multi-stop intercity railway ticket booking platform for Bangladesh (`BDT` / `৳`), built as two standalone TypeScript applications:
- **`client/`**: Next.js 15 (App Router), React 19, Tailwind CSS v4, Three.js / React Three Fiber
- **`server/`**: Express 5, native MongoDB Atlas driver (`mongodb`), Zod validation, `httpOnly` JWT cookies

---

## 1. Domain & Business Rules

| Rule | Value / Policy |
| --- | --- |
| **Currency** | `BDT` (`৳`) — all fares calculated server-side in integer BDT |
| **Seat Classes** | `AC_BERTH`, `AC_CHAIR`, `FIRST_CHAIR`, `SHOVAN_CHAIR` |
| **Max Seats per Booking** | `6` seats |
| **Seat Hold (Lock) TTL** | `10 minutes` (`lockExpiresAt`) |
| **Multi-Stop Availability** | Two segments `[a, b)` and `[c, d)` overlap iff `a < d && b > c` |
| **Passenger Fields (per seat)** | `name`, `age`, `gender`, `phone`, `email`, optional `nidOrPassport` |
| **Cancellation Cutoff** | Allowed up to `2 hours` before scheduled segment departure |
| **Cancellation Refund Tiers** | `>= 48h` → 90% refund · `24h–<48h` → 75% refund · `2h–<24h` → 50% refund · `< 2h` → ineligible |

---

## 2. MongoDB Collections & Indexes

1. **`users`**
   - `email` (unique), `name`, `phone`, `passwordHash` (nullable for Google-only users), `googleId` (sparse unique), `emailVerified`, `verificationTokenHash`, `verificationExpiresAt`, `resetTokenHash`, `resetExpiresAt`, `refreshTokenHash`, `role` (`"USER" | "ADMIN"`), timestamps.
2. **`stations`**
   - `code` (unique uppercase, e.g. `DAC`, `CGP`, `SYL`, `RAJ`, `CXB`), `name`, `city`, `division`, `active`.
3. **`trains`**
   - `trainNumber` (unique, e.g. `"701"`), `name` (e.g. `"Suborno Express"`), `runningDays` (`0..6`), `stops[]` (`stopIndex`, `stationId`, `stationCode`, `stationName`, `arrivalOffsetMin`, `departureOffsetMin`, `distanceKm`), `coaches[]` (`coachCode`, `seatClass`, `rows`, `cols`, `seats[]`), `ratePerKm` (per `SeatClass` in BDT), `active`.
4. **`trips`**
   - Compound unique `{ trainId, journeyDate }`, `journeyDate` (`YYYY-MM-DD`), `status` (`"SCHEDULED" | "CANCELLED"`), `departureAt` (UTC ISO Date), `seats[]` (`seatId`, `coachCode`, `seatClass`, `blocked`, `reservations[]` containing `{ fromStopIndex, toStopIndex, status: "LOCKED" | "BOOKED", userId, lockId, expiresAt, bookingId }`).
5. **`bookings`**
   - `pnr` (unique, e.g. `RE-XXXXXX`), `userId`, `tripId`, `trainId`, `fromStopIndex`, `toStopIndex`, `fromStationCode`, `toStationCode`, `departureAt`, `arrivalAt`, `seatIds[]`, `passengers[]`, `totalAmountBDT`, `refundAmountBDT`, `status` (`"CONFIRMED" | "CANCELLED"`), `cancelledAt`, timestamps.
6. **`payments`**
   - `idempotencyKey` (unique), `bookingId`, `userId`, `provider` (`"SIMULATED" | "STRIPE" | "SSLCOMMERZ"`), `providerTxnId`, `methodHint`, `amountBDT`, `refundAmountBDT`, `status` (`"PENDING" | "PAID" | "FAILED" | "REFUNDED"`), timestamps.
7. **`audit_logs`**
   - `actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, `metadata`, `createdAt`.

---

## 3. REST API Contract (`/api`)

All responses use the envelope:
- Success: `{ "success": true, "data": T }`
- Error: `{ "success": false, "error": { "code": string, "message": string, "details"?: unknown } }`

### Health
- `GET /api/health` — API + MongoDB readiness check

### Auth (`/api/auth`)
- `POST /api/auth/register` — create account + issue email verification token
- `POST /api/auth/verify-email` — verify email token
- `POST /api/auth/resend-verification` — resend email verification token
- `POST /api/auth/login` — set `httpOnly` access + refresh JWT cookies
- `POST /api/auth/refresh` — rotate refresh token cookie
- `POST /api/auth/logout` — clear cookies + revoke refresh token hash
- `POST /api/auth/forgot-password` — issue password reset token
- `POST /api/auth/reset-password` — reset password using token
- `GET /api/auth/google` & `GET /api/auth/google/callback` — Google OAuth2 flow
- `GET /api/auth/me` — current authenticated user profile
- `PATCH /api/auth/me` — update profile / change password

### Public Search & Seat Availability
- `GET /api/stations` — list active stations
- `GET /api/trains/search?from=DAC&to=CGP&date=YYYY-MM-DD&seatClass=...` — multi-stop segment search returning route timeline, segment fare per class, and available seat counts
- `GET /api/trips/:tripId/seats?fromStop=0&toStop=3` — coach & seat statuses (`AVAILABLE | LOCKED | BOOKED | BLOCKED`) computed for `[fromStop, toStop)`
- `GET /api/bookings/verify?pnr=RE-...&contact=...` — public PNR validity check

### Passenger Locking, Checkout & Bookings (Authenticated)
- `POST /api/trips/:tripId/locks` — atomic 10-minute hold for up to 6 seats on `[fromStopIndex, toStopIndex)`
- `DELETE /api/trips/:tripId/locks/:lockId` — release hold early
- `POST /api/bookings/checkout` — verify active lock, compute fare server-side, invoke `PaymentGateway`, confirm booking & generate PNR
- `GET /api/bookings` — list user bookings
- `GET /api/bookings/:pnr` — full e-ticket details
- `POST /api/bookings/:pnr/cancel` — enforce 2-hour cutoff, calculate refund tier, release seat segments

### Admin (`/api/admin`, `role === "ADMIN"`)
- `GET /api/admin/analytics` — revenue, occupancy, bookings summary
- `GET|POST|PATCH|DELETE /api/admin/stations`
- `GET|POST|PATCH|DELETE /api/admin/trains`
- `GET|POST|PATCH /api/admin/trips` (generate trips, cancel trip, block/unblock seats)
- `GET|POST /api/admin/bookings` (search all bookings, admin refund/cancel)
- `GET /api/admin/audit-logs`

---

## 4. Environment Variables Roadmap
- **Server:** `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`
- **Client:** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME`
