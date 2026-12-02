import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/utils/password.js";
import {
  calculateSegmentFareBDT,
  generateCoachSeats,
  getSeatStatusForSegment,
  segmentsOverlap,
} from "../src/utils/segments.js";

describe("multi-stop segment overlap and fare engine", () => {
  it("detects overlapping and non-overlapping stop intervals accurately", () => {
    // [0, 1) and [1, 3) touch at stop 1 -> NOT overlapping
    expect(segmentsOverlap(0, 1, 1, 3)).toBe(false);
    // [0, 2) and [1, 3) overlap between stop 1 and 2
    expect(segmentsOverlap(0, 2, 1, 3)).toBe(true);
    // [0, 3) and [1, 2) overlap
    expect(segmentsOverlap(0, 3, 1, 2)).toBe(true);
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
          expiresAt: new Date("2026-12-03T10:05:00Z"), // active
        },
        {
          fromStopIndex: 2,
          toStopIndex: 3,
          status: "LOCKED" as const,
          userId,
          expiresAt: new Date("2026-12-03T09:55:00Z"), // expired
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
