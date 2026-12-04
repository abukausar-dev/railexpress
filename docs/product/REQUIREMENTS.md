# Requirements Specification — RailExpress

## 1. Business Rules (`BR`)
| ID | Rule |
| --- | --- |
| **BR-001** | **Synthetic Data & Currency:** Platform operates on synthetic Bangladesh railway data; all fares and refunds are calculated server-side in integer `BDT (৳)` using a distance-based per-km rate per seat class. |
| **BR-002** | **Supported Classes:** Four seat classes exist: `AC_BERTH`, `AC_CHAIR`, `FIRST_CHAIR`, and `SHOVAN_CHAIR`. |
| **BR-003** | **Segment Overlap:** Two segment intervals `[a, b)` and `[c, d)` on the same seat conflict iff `a < d && b > c`. |
| **BR-004** | **Search & Booking Window:** Search covers a `7–10 day` advance horizon; online booking closes `30 minutes` before the passenger's boarding stop departure. |
| **BR-005** | **Seat Hold & Anti-Hoarding:** Max `6` seats per booking; max `1` active hold per user at any time; hold TTL is `10 minutes`. |
| **BR-006** | **Passenger Identification:** Every booked seat requires `Name`, `Age`, `Gender`, and `Phone/Email`, plus optional `NID/Passport`. |
| **BR-007** | **Payment Retry Rule:** Failed or timed-out simulated payments preserve the active hold until its 10-minute expiration. |
| **BR-008** | **Passenger Cancellation:** Whole-PNR only, permitted `>= 2 hours` before the passenger's boarding stop departure: `>= 48h` → 90% refund; `24h–<48h` → 75%; `2h–<24h` → 50%; `< 2h` → disallowed. |
| **BR-009** | **Operator Trip Cancellation:** Cancelling a trip marks all active `CONFIRMED` PNRs as cancelled with `100%` refund eligibility. |

---

## 2. Functional Requirements (`FR`)

| ID | Category | Requirement | Role(s) |
| --- | --- | --- | --- |
| **FR-001** | Search | Validate `Origin != Destination`, date within 7–10 days, and optional `SeatClass`. | Guest, Passenger |
| **FR-002** | Search | Return scheduled trips where `Origin` stop precedes `Destination` stop, with distance-based `BDT` segment fares and live segment seat counts. | Guest, Passenger |
| **FR-003** | Schedule | Display complete ordered intermediate stop timeline with arrival/departure times for each train result. | Guest, Passenger |
| **FR-004** | Seat Map | Render coach-by-coach seat availability (`AVAILABLE`, `LOCKED`, `BOOKED`, `BLOCKED`) for the searched segment in an interactive 3D cutaway coach (clickable 3D seats) with a 2D seat-grid toggle. | Guest, Passenger |
| **FR-005** | Auth | Support email/password registration, email verification, password reset, and social sign-in. | Guest |
| **FR-006** | Auth | Require verified authentication before creating seat holds, initiating checkout, or viewing personal bookings. | Passenger |
| **FR-007** | Locking | Atomically lock 1–6 available seats on `[fromStop, toStop)` for 10 minutes if user has no other active hold and cutoff hasn't passed. | Passenger |
| **FR-008** | Locking | Support manual hold release and automatic release upon 10-minute expiration. | Passenger / System |
| **FR-009** | Checkout | Validate per-seat passenger details and compute final `BDT` fare strictly server-side from the active lock. | Passenger |
| **FR-010** | Payment | Execute simulated payment (`Success`, `Failed`, `Timeout`) behind a provider-agnostic interface with idempotency key protection. | Passenger |
| **FR-011** | Ticket | Persist `CONFIRMED` booking, transition locked seat segments to `BOOKED`, and generate a unique printable `PNR` e-ticket. | Passenger |
| **FR-012** | Verification | Provide public PNR verification lookup (`PNR` + booking contact) returning status, route segment, and seats without sensitive PII. | Guest, Passenger |
| **FR-013** | Cancellation | Allow passenger whole-PNR cancellation (`>= 2h` cutoff), calculate tiered `refundAmountBDT`, update payment to `REFUNDED`, and release seat segments. | Passenger |
| **FR-014** | Admin | Provide CRUD operations for stations, trains, coach compositions, and multi-stop fares. | Admin |
| **FR-015** | Admin | Generate, view, and manage daily scheduled trips across the booking horizon. | Admin |
| **FR-016** | Admin | Block and unblock individual seats for maintenance on a trip. | Admin |
| **FR-017** | Admin | Cancel a scheduled trip, releasing/invalidating active holds and transitioning `CONFIRMED` bookings to `CANCELLED_BY_ADMIN` with `100%` refund. | Admin |
| **FR-018** | Admin | Display operational overview of revenue (`BDT`), booking statuses, and trip seat occupancy. | Admin |

---

## 3. Non-Functional Requirements (`NFR`)

| ID | Area | Requirement |
| --- | --- | --- |
| **NFR-001** | Concurrency | Seat locking and booking confirmation must be atomic so parallel requests for overlapping segments cannot double-book any seat. |
| **NFR-002** | Idempotency | Duplicate checkout submissions carrying the same idempotency key must return the original outcome without creating duplicate bookings or payments. |
| **NFR-003** | Security & RBAC | Protected passenger and admin endpoints/actions must enforce authentication and role authorization; server-side validation must reject tampered fares or seat counts. |
| **NFR-004** | Resilience & Accessibility | 3D views must degrade cleanly to the 2D seat map toggle if 3D rendering is unavailable or disabled. |
| **NFR-005** | Timezone Consistency | All displayed and validated journey times must consistently follow Bangladesh Standard Time (`Asia/Dhaka`, UTC+06:00). |
| **NFR-006** | Testability | Core business rules (segment overlap, hold limits, race protection, cancellation tiers, simulated payment states) must be verifiable via automated tests. |

---

## 4. Assumptions
- Synthetic schedule and passenger datasets are used throughout MVP.
- Uniform per-seat class fares apply without child/concession discounts in MVP.
- Initial Operations Admin accounts are provisioned internally (no self-signup for Admin).

---

## 5. Resolved Decisions
- **Fare Calculation Model:** Distance-based per-km rate per seat class.
- **3D Coach Interaction Depth:** Interactive 3D cutaway coach with directly clickable 3D seats, plus a 2D seat-grid toggle.
- **Cutoff Anchor:** Both the 30-minute booking cutoff and 2-hour cancellation cutoff measure against the **passenger's boarding stop departure**.
- **Post-MVP Payment Rollout Order:** **SSLCommerz** first, followed by **Stripe**.
- **Open Items Remaining:** None.
