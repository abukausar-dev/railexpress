# MVP Scope vs. Future Enhancements — RailExpress

## 1. MVP Scope *(In-Scope)*

### Passenger Discovery & Booking
- Synthetic Bangladesh intercity stations, trains, multi-stop routes, and 7–10 day daily schedules.
- Multi-stop route search (`Origin`, `Destination`, `Date`, optional `Seat Class`) with `30-minute` pre-departure online booking cutoff.
- Dynamic segment-sharing seat inventory (`[fromStopIndex, toStopIndex)` non-overlapping reuse).
- Interactive **3D cutaway coach with directly clickable 3D seats**, paired with a **2D seat-grid fallback toggle**.
- Guest browsing of search results, timelines, seat maps, and public PNR verification (`PNR` + contact).

### Identity & Checkout
- Verified passenger authentication required prior to seat locking and checkout (Email/Password + Email Verification + Password Reset + Google Social Sign-In).
- Atomic **10-minute seat hold** (max **6 seats** per booking, **1 active hold** per user).
- Per-seat passenger details (`Name`, `Age`, `Gender`, `Phone/Email`, optional `NID/Passport`).
- **Simulated Payment Checkout** supporting `Success`, `Failed`, and `Timeout` outcomes, idempotent retries, and hold preservation during failures.
- Unique `PNR` e-ticket generation (printable view) and passenger booking history.

### Post-Booking & Operator Console
- Whole-PNR passenger cancellation up to `2 hours` before departure with tiered refunds (`90%` / `75%` / `50%`).
- Role-restricted Operations Admin console:
  - Stations, trains, multi-stop fares, and daily trips management
  - Seat maintenance blocking/unblocking
  - Trip cancellation (invalidating holds + marking affected confirmed PNRs for `100%` refund)
  - Booking list & revenue/occupancy summary

---

## 2. Future Enhancements *(Deferred Post-MVP)*
- **Live Payment Gateways:** Real **SSLCommerz** (bKash, Nagad, local cards) first, followed by **Stripe** (international cards), with live webhook reconciliation.
- **Partial Cancellation & Rescheduling:** Cancelling individual seats within a multi-seat PNR or rescheduling an existing PNR to another date/train.
- **Multi-Language Localization:** Full Bangla (`bn`) and English (`en`) interface switching.
- **Concession & Child Fares:** Age-based discounts or special quota pricing beyond uniform per-class segment fares.
- **Real-Time Operations & Integrations:** Official Bangladesh Railway API integration, live GPS train delay tracking, automated SMS/push boarding alerts, onboard TTE QR scanner app, and waitlist queues.

---

## 3. Explicitly Out of Scope (All MVP Demos)
- Real-money financial settlement or live bank/MFS payouts.
- Live external railway reservation sync.
- Public self-registration for Operations Admin accounts.
