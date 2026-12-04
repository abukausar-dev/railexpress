# Product Requirements Document (PRD) — RailExpress

## 1. Purpose & Context
This PRD defines the MVP product behavior, role permissions, state lifecycles, and operational risks for **RailExpress**. Detailed functional/non-functional IDs live in [REQUIREMENTS.md](./REQUIREMENTS.md), stories in [USER_STORIES.md](./USER_STORIES.md), and scope boundaries in [MVP_SCOPE.md](./MVP_SCOPE.md).

---

## 2. Role-Specific Permission Matrix

| Capability | Guest | Verified Passenger | Operations Admin |
| --- | :---: | :---: | :---: |
| Search routes (7–10 day window) & view stop timelines | Yes | Yes | Yes |
| View live 3D/2D segment seat availability | Yes | Yes | Yes |
| Public PNR verification lookup (`PNR` + contact) | Yes | Yes | Yes |
| Register, verify email, sign in, reset password | Yes | Yes | Yes |
| Hold 1–6 seats for 10 minutes (1 active hold/user) | No | Yes | Yes |
| Checkout & generate PNR e-ticket | No | Yes | Yes |
| View personal bookings & cancel whole PNR (`>= 2h` before departure) | No | Own only | Own + Override |
| Manage stations, trains, multi-stop fares & daily trips | No | No | Yes |
| Block/unblock maintenance seats & cancel trips (100% refund state) | No | No | Yes |
| View platform booking & revenue overview | No | No | Yes |

---

## 3. Core Workflows
1. **Discovery & Multi-Stop Search:** User picks `Origin`, `Destination`, `Journey Date` (7–10 days ahead), and optional `Seat Class` (`AC_BERTH`, `AC_CHAIR`, `FIRST_CHAIR`, `SHOVAN_CHAIR`). Results show trains with `Origin` before `Destination`, full stop timeline, distance-based `BDT (৳)` segment fare, and live available seats for that leg.
2. **3D/2D Seat Selection & Hold:** Authenticated verified user selects 1–6 available seats directly inside an interactive 3D cutaway coach view (or toggles the fast 2D seat grid) to create a 10-minute hold (`1` active hold per user; online booking closes 30 minutes before the passenger's boarding stop departure).
3. **Passenger Entry & Simulated Checkout:** User enters `Name`, `Age`, `Gender`, `Contact Phone/Email`, and optional `NID/Passport` per seat, then selects simulated payment outcome (`Success`, `Failed`, `Timeout`). Failed/timed-out attempts preserve the hold until the 10-minute timer expires so the user can retry.
4. **PNR Issuance, Verification & Cancellation:** Successful payment confirms the booking and issues a unique `PNR`. Anyone can verify validity publicly; passengers can cancel the whole PNR up to 2 hours before departure under tiered refunds.
5. **Operator Schedule & Disruption Control:** Admin maintains stations/trains/fares/trips, blocks seats for maintenance, or cancels a trip (invalidating active holds and marking confirmed PNRs for 100% refund).

---

## 4. Lifecycle State Machines

### 4.1 Seat Segment Reservation States (per `[fromStopIndex, toStopIndex)`)
| State | Meaning | Transitions |
| --- | --- | --- |
| `AVAILABLE` | No overlapping `LOCKED`, `BOOKED`, or `BLOCKED` state | → `LOCKED` (user hold) · → `BLOCKED` (admin maintenance) |
| `LOCKED` | Temporarily held for 1 user (10-min TTL) | → `BOOKED` (payment success) · → `AVAILABLE` (manual release, 10-min expiry, or admin trip cancel) |
| `BOOKED` | Confirmed for a paid PNR on `[fromStop, toStop)` | → `AVAILABLE` (passenger PNR cancel or admin trip cancel) |
| `BLOCKED` | Admin-disabled for maintenance (whole trip) | → `AVAILABLE` (admin unblock) |

### 4.2 Booking States
| State | Meaning | Transitions |
| --- | --- | --- |
| `CONFIRMED` | Paid booking with active `PNR` and reserved seat segments | → `CANCELLED_BY_USER` (`>= 2h` cutoff) · → `CANCELLED_BY_ADMIN` (trip/admin cancel) |
| `CANCELLED_BY_USER` | Whole PNR cancelled by passenger; tiered refund recorded | Terminal |
| `CANCELLED_BY_ADMIN` | Cancelled due to operator trip cancellation/override; 100% refund recorded | Terminal |

### 4.3 Cancellation Refund Tiers
| Trigger / Time Before Departure | Refund Percentage | Seat Segment Effect |
| --- | --- | --- |
| Passenger cancel `>= 48h` | `90%` | Released to `AVAILABLE` |
| Passenger cancel `24h to <48h` | `75%` | Released to `AVAILABLE` |
| Passenger cancel `2h to <24h` | `50%` | Released to `AVAILABLE` |
| Passenger cancel `< 2h` | Not allowed (`0%`) | Booking remains `CONFIRMED` |
| Operator cancels trip | `100%` | All trip seats invalidated |

### 4.4 Payment States (Simulated MVP)
| State | Meaning | Transitions |
| --- | --- | --- |
| `PENDING` | Checkout attempt initiated with idempotency key | → `PAID` (simulated Success) · → `FAILED` (simulated Failed) · → `TIMED_OUT` (simulated Timeout) |
| `PAID` | Simulated payment succeeded; booking `CONFIRMED` | → `REFUNDED` (on eligible cancellation; records `refundAmountBDT`) |
| `FAILED` | Simulated decline; hold preserved if within 10-min TTL | User retries with new attempt while hold is active |
| `TIMED_OUT` | Simulated timeout; hold preserved if within 10-min TTL | User retries with new attempt while hold is active |
| `REFUNDED` | Refund amount recorded after cancellation | Terminal |

---

## 5. Non-Functional Priorities & Major Risks
- **Concurrency Integrity:** Prevent double-booking on overlapping route segments under parallel requests.
- **Anti-Hoarding:** Enforce max 6 seats/booking, 1 active hold/user, and 10-minute hold expiration.
- **3D Graceful Degradation:** Provide a fast 2D seat-map toggle and fallback if 3D/WebGL is unavailable.
- **Idempotency & Server Pricing:** Prevent duplicate charges on retries; compute all fares and refunds server-side.

---

## 6. Resolved Product Decisions
- **Fare Calculation Model:** Distance-based per-km rate per seat class (`AC_BERTH`, `AC_CHAIR`, `FIRST_CHAIR`, `SHOVAN_CHAIR`) to automatically price any intermediate leg.
- **3D Coach Interaction Depth:** Interactive 3D cutaway coach with directly clickable 3D seat meshes, paired with a 2D seat-grid toggle.
- **Cutoff Time Anchor:** Both the 30-minute online booking cutoff and the 2-hour cancellation cutoff measure against the **passenger's boarding stop departure**.
- **Post-MVP Payment Rollout Order:** Integrate **SSLCommerz** (Bangladesh bKash/Nagad/local cards) first, followed by **Stripe** (international cards).
