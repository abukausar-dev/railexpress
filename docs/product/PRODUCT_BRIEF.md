# Product Brief — RailExpress (Bangladesh Railway Booking Platform)

## 1. Executive Summary
**RailExpress** is an independent learning and portfolio-grade railway ticket booking platform tailored for Bangladesh intercity routes using synthetic station, train, schedule, and passenger data. It demonstrates reliable multi-stop seat inventory management, concurrency-safe timed seat reservations, an interactive 3D/2D coach seat selection experience, and core operator schedule management without live Bangladesh Railway integration or real-money transactions in the MVP.

---

## 2. Problem Statement
Bangladesh intercity railway travelers face three recurring pain points:
1. **Opaque intermediate-stop inventory:** Passengers boarding or alighting at intermediate stations lack clear visibility into segment-level seat availability and fares.
2. **Checkout race conditions:** High-demand seats vanish mid-checkout without a fair, predictable temporary reservation window.
3. **Unclear post-booking rules:** Cancellation eligibility, refund tiers, and operator schedule disruptions are often poorly communicated.

Operators simultaneously need a structured way to manage routes, schedules, maintenance seat blocks, and trip cancellations while maximizing seat utilization across multi-stop corridors.

---

## 3. Target Personas & Roles
- **Guest (Unauthenticated Visitor):** Browses routes across a 7–10 day search horizon, inspects multi-stop timelines and live seat maps, and verifies tickets publicly via PNR.
- **Verified Passenger:** Authenticated, verified traveler who holds up to 6 seats for 10 minutes, completes simulated checkout, accesses printable PNR e-tickets, and self-cancels eligible bookings.
- **Operations Admin:** Operator managing stations, trains, multi-stop fares, daily trips, seat maintenance blocks, disruption cancellations, and booking/revenue metrics.

---

## 4. Product Success Criteria
1. **Zero Double-Booking Under Contention:** Concurrent requests for overlapping route segments on the same seat yield at most one lock/booking and reject conflicts cleanly.
2. **Verified Multi-Stop Seat Reuse:** Non-overlapping legs on the same trip share the same physical seat (`[0, 1)` and `[1, 3)` succeed; `[0, 2)` sees the seat as unavailable).
3. **Resilient Payment & Hold Lifecycle:** Simulated checkout supports selectable `Success`, `Failed` (retryable within the active 10-minute hold), and `Timeout` outcomes plus automatic 10-minute hold release.
4. **End-to-End Lifecycle Integrity:** Search → Verified Auth → 3D/2D Seat Selection → Hold → Checkout → Public PNR Verification → Tiered 2-hour Cancellation (or Admin Trip Cancel with 100% refund state) works with accurate `BDT (৳)` totals.
5. **Cross-Device Usability:** Both the 3D coach experience and the 2D seat map fallback toggle operate smoothly across desktop and mobile viewports.

---

## 5. Key Assumptions & Resolved Decisions
- **Assumptions:** Synthetic data only; all schedules operate in Bangladesh Standard Time (`Asia/Dhaka`, UTC+06:00); uniform per-seat fare per class (no child/concession discounts in MVP); simulated refunds record amounts/states without real payouts; initial Admin accounts are pre-seeded internally.
- **Resolved Decisions:** Distance-based per-km segment fares per class; interactive 3D cutaway coach with directly clickable 3D seats plus a 2D toggle; 30-min booking and 2-hour cancellation cutoffs anchored to the passenger's **boarding stop departure**; post-MVP live payments roll out **SSLCommerz first, then Stripe**.
