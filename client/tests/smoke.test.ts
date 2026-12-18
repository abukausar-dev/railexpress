import { describe, expect, it } from "vitest";
import {
  buildBookingsCsv,
  computeAdminAttentionItems,
  computeTrainOccupancyBreakdown,
} from "../src/lib/adminHelpers";
import { getDictionary } from "../src/i18n/dictionaries";
import {
  buildLoginRedirectUrl,
  getDefaultPostLoginPath,
  getSafeNextPath,
} from "../src/lib/navigation";
import {
  ChangePasswordFormSchema,
  LoginFormSchema,
  RegisterFormSchema,
  ResetPasswordFormSchema,
} from "../src/types/auth";
import {
  APP_CURRENCY,
  APP_CURRENCY_SYMBOL,
  BOOKING_CUTOFF_MINUTES,
  MAX_SEATS_PER_BOOKING,
  SEAT_LOCK_MINUTES,
} from "../src/types/api";
import {
  buildSearchPath,
  filterStations,
  formatDhakaTime,
  formatDurationLabel,
  getDhakaBookingHorizonDates,
  getDhakaDatePlusDays,
  getDhakaYmd,
} from "../src/lib/searchApi";
import { BANGLADESH_STATIONS } from "../src/lib/stations";
import {
  calculateSelectionSubtotalBDT,
  toggleSeatInSelection,
} from "../src/lib/seatSelection";
import { trimToastQueue, type ToastItem } from "../src/components/ToastProvider";
import { formatHoldCountdown } from "../src/lib/bookingApi";
import {
  categorizeBooking,
  computePassengerDashboardStats,
  filterBookingsByTab,
  formatTimeUntilDeparture,
  getBookingRefundPreview,
} from "../src/lib/bookingsHelpers";
import { CheckoutPassengersSchema } from "../src/types/booking";
import {
  TrainSearchQuerySchema,
  calculateRefundTier,
  formatBDT,
} from "../src/types/railway";

describe("client domain helpers and validation", () => {
  it("exposes BDT currency constants and booking limits", () => {
    expect(APP_CURRENCY).toBe("BDT");
    expect(APP_CURRENCY_SYMBOL).toBe("৳");
    expect(MAX_SEATS_PER_BOOKING).toBe(6);
    expect(SEAT_LOCK_MINUTES).toBe(10);
    expect(BOOKING_CUTOFF_MINUTES).toBe(30);
  });

  it("formats BDT amounts cleanly", () => {
    expect(formatBDT(1250)).toBe("৳1,250");
    expect(formatBDT(-50)).toBe("৳0");
  });

  it("validates multi-stop search queries and rejects identical stations", () => {
    const valid = TrainSearchQuerySchema.parse({
      from: "DAC",
      to: "CGP",
      date: "2026-12-15",
      seatClass: "AC_CHAIR",
    });
    expect(valid.from).toBe("DAC");

    expect(() =>
      TrainSearchQuerySchema.parse({
        from: "DAC",
        to: "DAC",
        date: "2026-12-15",
      })
    ).toThrow(/different/i);
  });

  it("calculates tiered cancellation refunds accurately", () => {
    expect(calculateRefundTier(50, 1000)).toMatchObject({
      eligible: true,
      refundPercentage: 90,
      refundAmountBDT: 900,
    });
    expect(calculateRefundTier(30, 1000)).toMatchObject({
      eligible: true,
      refundPercentage: 75,
      refundAmountBDT: 750,
    });
    expect(calculateRefundTier(10, 1000)).toMatchObject({
      eligible: true,
      refundPercentage: 50,
      refundAmountBDT: 500,
    });
    expect(calculateRefundTier(1.5, 1000)).toMatchObject({
      eligible: false,
      refundPercentage: 0,
      refundAmountBDT: 0,
      cancellationFeeBDT: 1000,
    });
    expect(calculateRefundTier(1.5, -200)).toMatchObject({
      eligible: false,
      refundAmountBDT: 0,
      cancellationFeeBDT: 0,
    });
  });

  it("validates registration, login, and password reset schemas", () => {
    const reg = RegisterFormSchema.parse({
      name: "Amina Rahman",
      email: "Amina@Example.com",
      phone: "+8801711111111",
      password: "Password123",
      confirmPassword: "Password123",
    });
    expect(reg.email).toBe("amina@example.com");

    expect(() =>
      RegisterFormSchema.parse({
        name: "Amina",
        email: "amina@example.com",
        password: "Password123",
        confirmPassword: "DifferentPassword123",
      })
    ).toThrow(/match/i);

    expect(
      LoginFormSchema.parse({ email: "user@example.com", password: "secret" }).email
    ).toBe("user@example.com");

    expect(() =>
      ResetPasswordFormSchema.parse({
        token: "short",
        newPassword: "Password123",
        confirmPassword: "Password123",
      })
    ).toThrow();

    expect(() =>
      ChangePasswordFormSchema.parse({
        currentPassword: "",
        newPassword: "NewPassword123",
      })
    ).toThrow();

    expect(
      ChangePasswordFormSchema.parse({
        currentPassword: "OldPassword123",
        newPassword: "NewPassword123",
      }).newPassword
    ).toBe("NewPassword123");
  });

  it("builds search paths and formats Asia/Dhaka schedule clocks cleanly", () => {
    expect(
      buildSearchPath({ from: "dac", to: "bb", date: "2026-12-08" })
    ).toBe("/search?from=DAC&to=BB&date=2026-12-08");

    expect(
      buildSearchPath({
        from: "DAC",
        to: "CGP",
        date: "2026-12-08",
        seatClass: "AC_CHAIR",
      })
    ).toBe("/search?from=DAC&to=CGP&date=2026-12-08&seatClass=AC_CHAIR");

    const sampleInstant = new Date("2026-12-06T19:00:00Z"); // 2026-12-07 01:00+06:00
    expect(getDhakaYmd(sampleInstant)).toBe("2026-12-07");
    expect(getDhakaDatePlusDays(2, sampleInstant)).toBe("2026-12-09");
    expect(formatDhakaTime("2026-12-06T01:00:00.000Z")).toBe("07:00");
    expect(formatDurationLabel(315)).toBe("5h 15m");
    expect(formatDurationLabel(45)).toBe("45m");
  });

  it("enforces max-6-seat limit, availability, and single-coach selection state", () => {
    let state = { coachCode: null as string | null, seatIds: [] as string[] };

    // Cutoff closed rejects toggle
    const closed = toggleSeatInSelection(
      state,
      { seatId: "KHA-01", coachCode: "KHA", status: "AVAILABLE" },
      false
    );
    expect(closed.error).toMatch(/cutoff/i);
    expect(closed.nextState.seatIds).toHaveLength(0);

    // Non-available seat rejected
    const booked = toggleSeatInSelection(state, {
      seatId: "KHA-02",
      coachCode: "KHA",
      status: "BOOKED",
    });
    expect(booked.error).toMatch(/booked/i);

    // Add 6 seats sequentially
    for (let i = 1; i <= 6; i += 1) {
      const res = toggleSeatInSelection(state, {
        seatId: `KHA-0${i}`,
        coachCode: "KHA",
        status: "AVAILABLE",
      });
      expect(res.error).toBeUndefined();
      state = res.nextState;
    }
    expect(state.seatIds).toHaveLength(6);
    expect(calculateSelectionSubtotalBDT(state.seatIds.length, 435)).toBe(2610);

    // 7th seat rejected cleanly
    const seventh = toggleSeatInSelection(state, {
      seatId: "KHA-07",
      coachCode: "KHA",
      status: "AVAILABLE",
    });
    expect(seventh.error).toMatch(/6 seats/i);
    expect(seventh.nextState.seatIds).toHaveLength(6);

    // Switching coach resets cleanly to the new coach
    const switched = toggleSeatInSelection(state, {
      seatId: "KA-01",
      coachCode: "KA",
      status: "AVAILABLE",
    });
    expect(switched.notice).toMatch(/Coach KA/i);
    expect(switched.nextState).toEqual({ coachCode: "KA", seatIds: ["KA-01"] });

    // Deselecting last seat clears coachCode
    const cleared = toggleSeatInSelection(switched.nextState, {
      seatId: "KA-01",
      coachCode: "KA",
      status: "AVAILABLE",
    });
    expect(cleared.nextState).toEqual({ coachCode: null, seatIds: [] });
  });

  it("generates 11 Dhaka horizon dates and filters stations by name, code, or city", () => {
    const fixed = new Date("2026-12-14T10:00:00+06:00");
    const horizon = getDhakaBookingHorizonDates(10, fixed);
    expect(horizon).toHaveLength(11);
    expect(horizon[0]).toMatchObject({
      ymd: "2026-12-14",
      relativeLabel: "Today",
    });
    expect(horizon[1]).toMatchObject({
      ymd: "2026-12-15",
      relativeLabel: "Tomorrow",
    });
    expect(horizon[10]).toMatchObject({
      ymd: "2026-12-24",
      relativeLabel: null,
    });

    expect(
      filterStations(BANGLADESH_STATIONS, "cgp").map((s) => s.code)
    ).toEqual(["CGP"]);
    expect(
      filterStations(BANGLADESH_STATIONS, "brahman").map((s) => s.code)
    ).toEqual(["BB"]);
    expect(filterStations(BANGLADESH_STATIONS, "")).toHaveLength(
      BANGLADESH_STATIONS.length
    );
  });

  it("caps toast notification queue at maximum visible items", () => {
    let queue: ToastItem[] = [];
    for (let i = 1; i <= 6; i += 1) {
      queue = trimToastQueue(
        queue,
        {
          id: `t-${i}`,
          variant: "success",
          title: `Notice ${i}`,
          durationMs: 3000,
        },
        4
      );
    }
    expect(queue).toHaveLength(4);
    expect(queue.map((t) => t.id)).toEqual(["t-3", "t-4", "t-5", "t-6"]);
  });

  it("validates checkout passengers and formats 10-min hold countdowns", () => {
    const valid = CheckoutPassengersSchema.parse([
      {
        seatId: "KHA-01",
        name: "Tariqul Islam",
        age: "28",
        gender: "MALE",
        phone: "+8801711223344",
        email: "tariq@example.com",
      },
    ]);
    expect(valid[0]?.age).toBe(28);

    expect(() =>
      CheckoutPassengersSchema.parse([
        {
          seatId: "KHA-01",
          name: "A",
          age: 0,
          gender: "MALE",
          phone: "12",
          email: "bad-email",
        },
      ])
    ).toThrow();

    const base = Date.UTC(2026, 11, 18, 9, 0, 0);
    expect(
      formatHoldCountdown(new Date(base + 125_000).toISOString(), base)
    ).toEqual({
      remainingMs: 125_000,
      expired: false,
      label: "02:05",
    });
    expect(
      formatHoldCountdown(new Date(base - 1_000).toISOString(), base)
    ).toEqual({
      remainingMs: 0,
      expired: true,
      label: "00:00",
    });
  });

  it("classifies bookings and computes cancellation refund tier previews accurately", () => {
    const now = Date.UTC(2026, 11, 20, 6, 0, 0);
    const future72h = new Date(now + 72 * 3600 * 1000).toISOString();
    const future30h = new Date(now + 30 * 3600 * 1000).toISOString();
    const future6h = new Date(now + 6 * 3600 * 1000).toISOString();
    const future90m = new Date(now + 90 * 60 * 1000).toISOString();
    const past2h = new Date(now - 2 * 3600 * 1000).toISOString();

    expect(categorizeBooking({ status: "CONFIRMED", boardingDepartureAt: future72h }, now)).toBe("UPCOMING");
    expect(categorizeBooking({ status: "CONFIRMED", boardingDepartureAt: past2h }, now)).toBe("PAST");
    expect(categorizeBooking({ status: "CANCELLED_BY_USER", boardingDepartureAt: future72h }, now)).toBe("CANCELLED");

    expect(getBookingRefundPreview({ boardingDepartureAt: future72h, totalAmountBDT: 1000 }, now)).toMatchObject({
      eligible: true,
      refundPercentage: 90,
      refundAmountBDT: 900,
      cancellationFeeBDT: 100,
    });
    expect(getBookingRefundPreview({ boardingDepartureAt: future30h, totalAmountBDT: 1000 }, now)).toMatchObject({
      eligible: true,
      refundPercentage: 75,
      refundAmountBDT: 750,
    });
    expect(getBookingRefundPreview({ boardingDepartureAt: future6h, totalAmountBDT: 1000 }, now)).toMatchObject({
      eligible: true,
      refundPercentage: 50,
      refundAmountBDT: 500,
    });
    expect(getBookingRefundPreview({ boardingDepartureAt: future90m, totalAmountBDT: 1000 }, now)).toMatchObject({
      eligible: false,
      refundPercentage: 0,
      refundAmountBDT: 0,
    });

    const filtered = filterBookingsByTab(
      [
        { pnr: "A", status: "CONFIRMED" as const, boardingDepartureAt: future72h },
        { pnr: "B", status: "CONFIRMED" as const, boardingDepartureAt: past2h },
        { pnr: "C", status: "CANCELLED_BY_USER" as const, boardingDepartureAt: future72h },
      ],
      "UPCOMING",
      now,
    );
    expect(filtered.map((b) => b.pnr)).toEqual(["A"]);
  });

  it("provides complete English and Bangla UI dictionaries with matching keys", () => {
    const en = getDictionary("en");
    const bn = getDictionary("bn");

    expect(Object.keys(bn.nav)).toEqual(Object.keys(en.nav));
    expect(Object.keys(bn.bookings)).toEqual(Object.keys(en.bookings));
    expect(en.nav.searchTrains).toBe("Search Trains");
    expect(bn.nav.searchTrains).toBe("ট্রেন খুঁজুন");
    expect(bn.bookings.reschedule).toBe("তারিখ পরিবর্তন");
  });

  it("computes passenger dashboard KPIs, earliest next departure, and countdown labels", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    const stats = computePassengerDashboardStats(
      [
        {
          pnr: "RX-LATER",
          status: "CONFIRMED" as const,
          boardingDepartureAt: new Date(now + 50 * 60 * 60 * 1000).toISOString(),
          totalAmountBDT: 1200,
          refundAmountBDT: 0,
        },
        {
          pnr: "RX-SOONEST",
          status: "CONFIRMED" as const,
          boardingDepartureAt: new Date(now + 5 * 60 * 60 * 1000).toISOString(),
          totalAmountBDT: 800,
          refundAmountBDT: 0,
        },
        {
          pnr: "RX-CANCELLED",
          status: "CANCELLED_BY_USER" as const,
          boardingDepartureAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
          totalAmountBDT: 1000,
          refundAmountBDT: 900,
        },
      ],
      now,
    );

    expect(stats.upcomingCount).toBe(2);
    expect(stats.cancelledCount).toBe(1);
    expect(stats.totalSpentBDT).toBe(2000);
    expect(stats.totalRefundedBDT).toBe(900);
    expect(stats.nextDeparture?.pnr).toBe("RX-SOONEST");
    expect(
      formatTimeUntilDeparture(new Date(now + 5 * 60 * 60 * 1000).toISOString(), now)
    ).toBe("5h 0m");
    expect(
      formatTimeUntilDeparture(new Date(now + 50 * 60 * 60 * 1000).toISOString(), now)
    ).toBe("2d 2h");
  });

  it("computes admin attention alerts, train occupancy breakdown, and RFC-4180 CSV export", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    const trips = [
      {
        id: "t1",
        trainId: "tr1",
        trainNumber: "701",
        trainName: "Suborna Express",
        journeyDate: "2026-12-19",
        departureAt: new Date(now + 12 * 60 * 60 * 1000).toISOString(),
        status: "SCHEDULED" as const,
        routeLabel: "DAC -> CGP",
        totalSeats: 100,
        blockedSeats: 2,
        bookedSeatInstances: 82,
      },
      {
        id: "t2",
        trainId: "tr2",
        trainNumber: "702",
        trainName: "Sonar Bangla",
        journeyDate: "2026-12-20",
        departureAt: new Date(now + 36 * 60 * 60 * 1000).toISOString(),
        status: "SCHEDULED" as const,
        routeLabel: "DAC -> CGP",
        totalSeats: 100,
        blockedSeats: 0,
        bookedSeatInstances: 30,
      },
    ];
    const analytics = {
      grossRevenueBDT: 10000,
      totalRefundedBDT: 1000,
      netRevenueBDT: 9000,
      bookingsByStatus: {
        CONFIRMED: 10,
        CANCELLED_BY_USER: 1,
        CANCELLED_BY_ADMIN: 1,
      },
      tripsByStatus: { SCHEDULED: 2, CANCELLED: 0 },
      totalTrips: 2,
      occupancyPercentage: 56,
      activeHoldsCount: 3,
    };

    const alerts = computeAdminAttentionItems(analytics, trips, now);
    expect(alerts.map((a) => a.id)).toEqual([
      "high-occupancy-48h",
      "maintenance-blocked",
      "active-holds",
      "admin-cancellations",
    ]);

    const occ = computeTrainOccupancyBreakdown(trips);
    expect(occ[0]).toMatchObject({ trainNumber: "701", occupancyPct: 82, blockedSeats: 2 });
    expect(occ[1]).toMatchObject({ trainNumber: "702", occupancyPct: 30 });

    const csv = buildBookingsCsv([
      {
        id: "b1",
        pnr: "RX-261219-ABC123",
        userId: "u1",
        tripId: "t1",
        trainNumber: "701",
        trainName: 'Suborna, "Express"',
        fromStopIndex: 0,
        toStopIndex: 1,
        fromStationCode: "DAC",
        fromStationName: "Dhaka",
        toStationCode: "CGP",
        toStationName: "Chattogram",
        boardingDepartureAt: "2026-12-19T01:00:00Z",
        alightingArrivalAt: "2026-12-19T06:00:00Z",
        seatIds: ["KA-01", "KA-02"],
        passengers: [],
        totalAmountBDT: 1980,
        refundAmountBDT: 0,
        status: "CONFIRMED",
        qrToken: "jwt",
        createdAt: "2026-12-18T10:00:00Z",
      },
    ]);
    expect(csv).toContain("PNR,Status,TrainNumber");
    expect(csv).toContain('"Suborna, ""Express"""');
    expect(csv).toContain("KA-01 KA-02");
  });

  it("validates safe ?next= redirect paths and role-based post-login defaults", () => {
    expect(getSafeNextPath("/trips/abc?fromStop=0&toStop=2")).toBe(
      "/trips/abc?fromStop=0&toStop=2"
    );
    expect(getSafeNextPath("//evil.com/phish")).toBeNull();
    expect(getSafeNextPath("https://evil.com")).toBeNull();
    expect(buildLoginRedirectUrl("/checkout")).toBe("/login?next=%2Fcheckout");
    expect(getDefaultPostLoginPath("ADMIN")).toBe("/admin");
    expect(getDefaultPostLoginPath("USER")).toBe("/bookings");
  });
});
