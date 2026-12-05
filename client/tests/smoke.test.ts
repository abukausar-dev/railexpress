import { describe, expect, it } from "vitest";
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
});
