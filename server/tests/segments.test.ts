import { ObjectId, type Db } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { COLLECTION_NAMES } from "../src/db/collections.js";
import { ensureDatabaseIndexes } from "../src/db/indexes.js";
import { hashPassword, verifyPassword } from "../src/utils/password.js";
import {
  calculateCancellationRefund,
  calculateSegmentFareBDT,
  generateCoachSeats,
  getDhakaDateParts,
  getSeatStatusForSegment,
  getStopTimestamp,
  isBookingOpenForBoardingStop,
  segmentsOverlap,
} from "../src/utils/segments.js";

describe("multi-stop segment overlap and fare engine", () => {
  it("detects overlapping, non-overlapping, and malformed stop intervals accurately", () => {
    expect(segmentsOverlap(0, 1, 1, 3)).toBe(false);
    expect(segmentsOverlap(0, 2, 1, 3)).toBe(true);
    expect(segmentsOverlap(0, 3, 1, 2)).toBe(true);
    expect(segmentsOverlap(2, 2, 1, 3)).toBe(false);
    expect(segmentsOverlap(3, 1, 0, 4)).toBe(false);
  });

  it("computes Asia/Dhaka journeyDate and weekday across midnight boundary", () => {
    // 2026-12-09T19:00:00Z == 2026-12-10T01:00:00+06:00 (Thursday)
    const lateUtcNight = new Date("2026-12-09T19:00:00Z");
    expect(getDhakaDateParts(lateUtcNight)).toEqual({
      journeyDate: "2026-12-10",
      weekday: 4,
    });
  });

  it("computes seat status per segment respecting active vs expired locks and blocks", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const userId = new ObjectId();

    const seat = {
      blocked: false,
      reservations: [
        {
          fromStopIndex: 0,
          toStopIndex: 1,
          status: "BOOKED" as const,
          userId,
        },
        {
          fromStopIndex: 1,
          toStopIndex: 2,
          status: "LOCKED" as const,
          userId,
          holdId: "hold-1",
          expiresAt: new Date("2026-12-03T10:05:00Z"),
        },
        {
          fromStopIndex: 2,
          toStopIndex: 3,
          status: "LOCKED" as const,
          userId,
          holdId: "hold-expired",
          expiresAt: new Date("2026-12-03T09:55:00Z"),
        },
      ],
    };

    expect(getSeatStatusForSegment(seat, 0, 1, now)).toBe("BOOKED");
    expect(getSeatStatusForSegment(seat, 0, 2, now)).toBe("BOOKED");
    expect(getSeatStatusForSegment(seat, 1, 2, now)).toBe("LOCKED");
    expect(getSeatStatusForSegment(seat, 2, 3, now)).toBe("AVAILABLE");
    expect(getSeatStatusForSegment({ ...seat, blocked: true }, 2, 3, now)).toBe(
      "BLOCKED"
    );
  });

  it("rounds segment fares cleanly to nearest 5 BDT", () => {
    const rates = {
      AC_BERTH: 4.2,
      AC_CHAIR: 2.6,
      FIRST_CHAIR: 1.9,
      SHOVAN_CHAIR: 1.25,
    };
    expect(calculateSegmentFareBDT(320, "SHOVAN_CHAIR", rates)).toBe(400);
    expect(calculateSegmentFareBDT(320, "AC_CHAIR", rates)).toBe(830);
    expect(calculateSegmentFareBDT(5, "SHOVAN_CHAIR", rates)).toBe(50);
  });

  it("generates numbered coach seats with window metadata", () => {
    const seats = generateCoachSeats("KA", 2, 4);
    expect(seats).toHaveLength(8);
    expect(seats[0]).toEqual({ seatId: "KA-01", row: 0, col: 0, isWindow: true });
    expect(seats[1]).toEqual({ seatId: "KA-02", row: 0, col: 1, isWindow: false });
    expect(seats[7]).toEqual({ seatId: "KA-08", row: 1, col: 3, isWindow: true });
  });

  it("calculates boarding stop timestamp in Asia/Dhaka and enforces 30m booking cutoff", () => {
    const originDeparture = new Date("2026-12-10T07:00:00+06:00");
    const brahmanbariaDeparture = getStopTimestamp(originDeparture, 115);

    expect(brahmanbariaDeparture.toISOString()).toBe("2026-12-10T02:55:00.000Z");

    expect(
      isBookingOpenForBoardingStop(
        brahmanbariaDeparture,
        new Date("2026-12-10T08:24:00+06:00") // 31m before boarding
      )
    ).toBe(true);
    expect(
      isBookingOpenForBoardingStop(
        brahmanbariaDeparture,
        new Date("2026-12-10T08:25:00+06:00") // exactly 30m before boarding
      )
    ).toBe(true);
    expect(
      isBookingOpenForBoardingStop(
        brahmanbariaDeparture,
        new Date("2026-12-10T08:26:00+06:00") // 29m before boarding
      )
    ).toBe(false);
  });

  it("calculates 2-hour cutoff and tiered cancellation refunds accurately", () => {
    const boardingDeparture = new Date("2026-12-12T10:00:00+06:00");

    // 48h before -> 90%
    expect(
      calculateCancellationRefund(
        boardingDeparture,
        1000,
        new Date("2026-12-10T10:00:00+06:00")
      )
    ).toEqual({
      eligible: true,
      refundPercentage: 90,
      refundAmountBDT: 900,
      cancellationFeeBDT: 100,
    });

    // 24h before -> 75%
    expect(
      calculateCancellationRefund(
        boardingDeparture,
        1000,
        new Date("2026-12-11T10:00:00+06:00")
      )
    ).toEqual({
      eligible: true,
      refundPercentage: 75,
      refundAmountBDT: 750,
      cancellationFeeBDT: 250,
    });

    // 2h before -> 50%
    expect(
      calculateCancellationRefund(
        boardingDeparture,
        1000,
        new Date("2026-12-12T08:00:00+06:00")
      )
    ).toEqual({
      eligible: true,
      refundPercentage: 50,
      refundAmountBDT: 500,
      cancellationFeeBDT: 500,
    });

    // 1h 59m before -> ineligible
    expect(
      calculateCancellationRefund(
        boardingDeparture,
        1000,
        new Date("2026-12-12T08:01:00+06:00")
      )
    ).toEqual({
      eligible: false,
      refundPercentage: 0,
      refundAmountBDT: 0,
      cancellationFeeBDT: 1000,
    });
  });
});

describe("database indexes registration", () => {
  it("registers seat_holds unique/TTL and payment holdId indexes", async () => {
    const registered: Array<{ collection: string; keys: unknown; options?: unknown }> =
      [];

    const mockDb = {
      collection: (name: string) => ({
        createIndex: vi.fn(async (keys: unknown, options?: unknown) => {
          registered.push({ collection: name, keys, options });
          return `${name}_idx`;
        }),
      }),
    } as unknown as Db;

    await ensureDatabaseIndexes(mockDb);

    expect(registered).toContainEqual({
      collection: COLLECTION_NAMES.seatHolds,
      keys: { userId: 1 },
      options: { unique: true },
    });
    expect(registered).toContainEqual({
      collection: COLLECTION_NAMES.seatHolds,
      keys: { holdId: 1 },
      options: { unique: true },
    });
    expect(registered).toContainEqual({
      collection: COLLECTION_NAMES.seatHolds,
      keys: { expiresAt: 1 },
      options: { expireAfterSeconds: 0 },
    });
    expect(registered).toContainEqual({
      collection: COLLECTION_NAMES.payments,
      keys: { holdId: 1 },
      options: undefined,
    });
    expect(registered).toContainEqual({
      collection: COLLECTION_NAMES.bookings,
      keys: { tripId: 1, status: 1 },
      options: undefined,
    });
  });
});

describe("password hashing utility", () => {
  it("hashes and verifies passwords with unique random salts", async () => {
    const hash1 = await hashPassword("SecretPass@123");
    const hash2 = await hashPassword("SecretPass@123");

    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("SecretPass@123", hash1)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash1)).toBe(false);
  });
});
