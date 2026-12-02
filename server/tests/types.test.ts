import { describe, expect, it } from "vitest";
import {
  APP_CURRENCY,
  APP_CURRENCY_SYMBOL,
  HealthResponseSchema,
  SeatClassSchema,
} from "../src/types/api.js";

describe("server API types and schemas", () => {
  it("exposes BDT currency constants", () => {
    expect(APP_CURRENCY).toBe("BDT");
    expect(APP_CURRENCY_SYMBOL).toBe("৳");
  });

  it("validates supported seat classes", () => {
    expect(SeatClassSchema.parse("AC_BERTH")).toBe("AC_BERTH");
    expect(() => SeatClassSchema.parse("INVALID")).toThrow();
  });

  it("validates health payload shape", () => {
    const parsed = HealthResponseSchema.parse({
      ok: true,
      service: "railexpress-api",
      environment: "test",
      database: "not_configured",
      timestamp: new Date().toISOString(),
      version: "0.1.0",
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.database).toBe("not_configured");
  });
});
