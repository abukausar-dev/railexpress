# Security Architecture — RailExpress

## 1. Threat Model & Core Protections

| Threat | Mitigation |
| --- | --- |
| **Credential Theft / Brute Force** | Better Auth handles salted `scrypt` password hashing, timing-safe comparisons, and built-in auth rate limiting, supplemented by our Express sliding-window limiter (`429`). |
| **XSS / Session Exfiltration** | Browser sessions use Better Auth **`httpOnly`, `SameSite=Lax`, `Secure` (prod)** signed session cookies—never `localStorage`. |
| **Stateless API & Tamper-Proof E-Tickets (JWT)** | Better Auth's `jwt` plugin issues short-lived (`15m`) EdDSA/JWKS-verifiable JWTs for stateless `Authorization: Bearer` clients. Confirmed PNR e-tickets also embed a server-signed QR JWT (`{ pnr, tripId, fromStop, toStop, seatIds }`) verified cryptographically during PNR inspection. |
| **OAuth CSRF / Token Security** | Better Auth manages Google OAuth2 CSRF state/PKCE checks, `verification` token expiry (`24h` email verification, `30m` password reset), and `session` token revocation on password reset or sign-out. |
| **Price & Limit Tampering** | Client never supplies fare amounts or cutoff overrides. `server/` recomputes segment distance fares, enforces max `6` seats, `1` active hold/user, `30-min` booking cutoff, and `2-hr` cancellation cutoff. |
| **Double-Spend / Duplicate Checkout** | Required `idempotencyKey` (unique index on `payments`) prevents double booking or duplicate charges on network retries or double-clicks. |
| **IDOR (Unauthorized PNR / Hold Access)** | All hold, checkout, cancel, and personal booking queries verify `userId === req.auth.userId`; public `/api/bookings/verify` requires both `pnr` and matching booking contact and masks sensitive PII. |
| **NoSQL Operator Injection** | Every `req.body`, `req.query`, and `req.params` input is parsed through strict **Zod** schemas before touching MongoDB queries (`$where` and unvalidated object spreads are forbidden). |

---

## 2. HTTP, CORS & Transport Controls
- **`helmet()`** sets hardened security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, etc.).
- **`cors({ origin: env.CLIENT_ORIGIN, credentials: true })`** restricts credentialed browser calls strictly to the configured frontend origin.
- **Payload Caps:** `express.json({ limit: "1mb" })` prevents oversized request DoS.
- **TLS & Proxy Readiness:** Production enforces HTTPS, `Secure` cookies, and `JWT_SECRET` / `JWT_REFRESH_SECRET` minimum 32-character validation at startup.

---

## 3. Rate Limiting Policy
- **Auth Endpoints (`/register`, `/login`, `/forgot-password`, `/reset-password`, `/resend-verification`):** `20 requests / 15 min` per IP.
- **Seat Locking & Checkout (`/api/holds`, `/api/bookings/checkout`):** Rate-limited per IP/user to mitigate inventory hoarding and automated seat-scraping.
- **Public PNR Verification (`/api/bookings/verify`):** Rate-limited to prevent PNR enumeration.

---

## 4. Audit Logging & Secrets Hygiene
- **Immutable `audit_logs`:** Records admin mutations (station/train/trip edits, seat blocks, trip cancellations, overrides) and payment state transitions with `actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, and `createdAt`.
- **Secrets & Session Hygiene:** `.env` files are gitignored; `BETTER_AUTH_SECRET` and `JWT_SECRET` enforce 32+ character minimums in production; password hashes and internal tokens are never returned in API responses; production error responses hide internal stack traces.
