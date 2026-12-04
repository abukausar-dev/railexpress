# User Stories — RailExpress

Stories follow standard format (`As a <role>, I want <capability>, so that <benefit>`) and map to functional IDs in [REQUIREMENTS.md](./REQUIREMENTS.md).

---

## A. Guest Stories

### US-001 — Multi-Stop Train Search *(FR-001, FR-002)*
As a **Guest**, I want to search trains between any two stations (including intermediate stops) for a date within the next 7–10 days, so that I can compare schedules, durations, and `BDT (৳)` fares.
- **Acceptance Criteria:**
  - Rejects identical `Origin` and `Destination` stations with a validation message.
  - Rejects dates outside the configured 7–10 day advance window or trips departing the boarding station within 30 minutes.
  - Returns only scheduled trains where `Origin` appears strictly before `Destination`, displaying distance-based segment fare in `৳` and live available seat count per class.

### US-002 — Inspect Route Timeline & 3D/2D Seat Map *(FR-003, FR-004)*
As a **Guest**, I want to view all intermediate stops and inspect live seat availability in an interactive 3D cutaway coach view (clicking 3D seats directly) with a 2D toggle, so that I can verify seats exist before signing in.
- **Acceptance Criteria:**
  - Displays every stop with scheduled arrival/departure times.
  - Seat statuses (`AVAILABLE`, `LOCKED`, `BOOKED`, `BLOCKED`) reflect only reservations overlapping the searched `[fromStop, toStop)` leg.
  - Switching between 3D view and 2D seat map preserves coach context without errors.

### US-003 — Public PNR Ticket Verification *(FR-012)*
As a **Guest**, I want to look up a ticket using its `PNR` and booking contact, so that anyone can verify whether a ticket is authentic and active.
- **Acceptance Criteria:**
  - Valid `PNR` + matching contact returns booking status (`CONFIRMED` or `CANCELLED`), train, route segment, journey time, and seat IDs without exposing sensitive account credentials.
  - Non-existent `PNR` or mismatched contact returns a clear not-found error.

---

## B. Verified Passenger Stories

### US-004 — Account Registration, Verification & Social Sign-In *(FR-005, FR-006)*
As a **Guest/Passenger**, I want to register with email verification, reset my password, or sign in via social auth, so that my account is protected before booking seats.
- **Acceptance Criteria:**
  - Unverified email/password accounts cannot acquire seat locks or log in until verified.
  - Social sign-in links or creates a verified passenger account cleanly.
  - Password reset tokens expire and invalidate prior sessions upon reset.

### US-005 — Atomic 10-Minute Seat Hold *(FR-007, FR-008)*
As a **Verified Passenger**, I want to select 1–6 available seats and lock them for 10 minutes while I complete checkout, so that no one else can buy my seats mid-payment.
- **Acceptance Criteria:**
  - Blocks selecting more than `6` seats or locking while another active hold exists for the same user.
  - Under simultaneous lock requests for overlapping segments on the same seat, exactly one user succeeds and others receive a conflict error.
  - Hold displays a live countdown and auto-releases seats to `AVAILABLE` after 10 minutes if unpaid.

### US-006 — Passenger Details & Resilient Simulated Checkout *(FR-009, FR-010, FR-011)*
As a **Verified Passenger**, I want to enter details for each passenger and complete a simulated payment (including testing failure/timeout retries), so that I reliably receive a PNR e-ticket.
- **Acceptance Criteria:**
  - Requires `Name`, `Age`, `Gender`, and `Phone/Email` (plus optional `NID/Passport`) for every locked seat.
  - Simulating `Failed` or `Timeout` preserves the active 10-minute seat hold and lets the user retry.
  - Duplicate submissions with the same idempotency key never create duplicate bookings.
  - Simulating `Success` computes final `BDT` total server-side, marks seats `BOOKED` for that leg, and generates a unique `PNR` e-ticket.

### US-007 — Whole-PNR Cancellation & Refund Calculation *(FR-013)*
As a **Verified Passenger**, I want to cancel my confirmed booking up to 2 hours before departure, so that I receive the applicable refund and free the seats.
- **Acceptance Criteria:**
  - Enforces the 2-hour cutoff measured from the passenger's boarding stop departure (`>= 48h` → 90%, `24h–<48h` → 75%, `2h–<24h` → 50%; `< 2h` rejected).
  - Updates booking to `CANCELLED_BY_USER`, payment to `REFUNDED` with `refundAmountBDT`, and releases all seat segments to `AVAILABLE`.

---

## C. Operations Admin Stories

### US-008 — Manage Stations, Trains, Fares & Daily Trips *(FR-014, FR-015)*
As an **Operations Admin**, I want to create and update stations, train stop sequences, multi-stop fares, and daily trips, so that the synthetic schedule stays accurate.
- **Acceptance Criteria:**
  - Non-admin accounts receive a forbidden error on all operator endpoints/views.
  - Admin can add/edit stations, trains, segment fares, and generate daily trips within the active schedule.

### US-009 — Seat Maintenance Blocking & Trip Cancellation *(FR-016, FR-017)*
As an **Operations Admin**, I want to block defective seats or cancel an entire scheduled trip, so that passengers cannot book unusable seats and disrupted travelers receive full refunds.
- **Acceptance Criteria:**
  - Blocked seats appear as `BLOCKED` and cannot be locked or booked.
  - Cancelling a trip prevents new bookings, clears active holds, marks all `CONFIRMED` PNRs on that trip as `CANCELLED_BY_ADMIN`, and records a `100%` refund for each affected booking.

### US-010 — Booking & Revenue Overview *(FR-018)*
As an **Operations Admin**, I want to view total revenue (`BDT`), booking counts, and seat occupancy across trips, so that I can monitor platform operations.
- **Acceptance Criteria:**
  - Overview displays confirmed revenue net of refunds, active vs. cancelled booking counts, and trip occupancy percentages.
