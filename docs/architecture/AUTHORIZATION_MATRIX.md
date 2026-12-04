# Authorization & Access Control Matrix — RailExpress

All access control is **enforced strictly on the Express server** via `requireAuth`, `requireVerifiedEmail`, `requireRole("ADMIN")`, and resource ownership checks—never by client-side UI hiding alone.

---

## 1. Role Definitions
- **`GUEST`:** No valid Better Auth `httpOnly` session cookie or valid Bearer JWT.
- **`UNVERIFIED_USER`:** Registered email/password user with `emailVerified === false` (`requireEmailVerification: true` in Better Auth blocks session sign-in and booking endpoints with `403 EMAIL_NOT_VERIFIED`).
- **`VERIFIED_PASSENGER` (`role: "USER", emailVerified: true`):** Standard authenticated customer.
- **`ADMIN` (`role: "ADMIN", emailVerified: true`):** Operations administrator (provisioned via seed/internal promotion; `role` is protected so public signup cannot set `role: "ADMIN"`).

---

## 2. Endpoint & Capability Matrix

| Capability / Endpoint | Guest | Verified Passenger | Admin | Ownership / Extra Rule |
| --- | :---: | :---: | :---: | --- |
| `GET /api/health` | Allow | Allow | Allow | Public |
| `POST /api/auth/sign-up/email`, `sign-in/email`, `verify-email`, `reset-password`, `callback/google` | Allow | Allow | Allow | Handled by Better Auth + rate-limited (`429`) |
| `GET /api/auth/get-session`, `GET /api/auth/token`, `PATCH /api/profile` | Deny (`401`) | Own only | Own only | `req.auth.userId` |
| `GET /api/stations`, `GET /api/trains/search`, `GET /api/trips/:id/seats` | Allow | Allow | Allow | Public read-only |
| `GET /api/bookings/verify` | Allow | Allow | Allow | Requires matching `pnr` + `contact`; PII masked |
| `POST /api/holds`, `GET /api/holds/active` | Deny (`401`) | Allow | Allow | Requires `emailVerified === true` |
| `DELETE /api/holds/:holdId` | Deny (`401`) | Owner only (`403`) | Owner only (`403`) | `hold.userId === req.auth.userId` |
| `POST /api/bookings/checkout` | Deny (`401`) | Owner of `holdId` | Owner of `holdId` | `hold.userId === req.auth.userId` & `emailVerified` |
| `GET /api/bookings` | Deny (`401`) | Own only | Own only | Filtered by `userId === req.auth.userId` |
| `GET /api/bookings/:pnr` | Deny (`401`) | Owner only (`403`) | Allow any | `booking.userId === req.auth.userId` or `ADMIN` |
| `POST /api/bookings/:pnr/cancel` | Deny (`401`) | Owner only (`403`) | Owner only | Enforces `>= 2h` boarding departure cutoff |
| `ALL /api/admin/*` | Deny (`401`) | Deny (`403`) | Allow | Enforced via `requireAuth` + `requireAdmin` |

---

## 3. Server Enforcement Layers
1. **Unified Session / JWT Middleware (`requireAuth`):** First checks Better Auth session (`auth.api.getSession({ headers })`) from `httpOnly` cookies; if absent, checks `Authorization: Bearer <jwt>` verified against Better Auth JWKS (`jwt` plugin). Rejects missing/invalid credentials with `401`.
2. **Verification Guard (`requireVerifiedEmail`):** Confirms `req.auth.emailVerified === true` before seat holds or checkout (`403 EMAIL_NOT_VERIFIED`).
3. **Role Guard (`requireAdmin`):** Verifies `req.auth.role === "ADMIN"` on every `/api/admin/*` router mount (`403 FORBIDDEN`).
4. **Ownership Guard:** Queries on holds (`holdId`) and bookings (`pnr`) always scope by `userId` (unless `req.auth.role === "ADMIN"` on read-only admin views), preventing Insecure Direct Object Reference (IDOR) access.
