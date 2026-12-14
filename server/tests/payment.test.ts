import { describe, expect, it } from "vitest";
import { SimulatedPaymentGateway } from "../src/services/payment/SimulatedPaymentGateway.js";

describe("TSK-0402: SimulatedPaymentGateway", () => {
  const gateway = new SimulatedPaymentGateway();

  it("returns PAID when simulatedOutcome is SUCCESS or omitted", async () => {
    const result = await gateway.initiatePayment({
      holdId: "HOLD-123",
      userId: "user-1",
      amountBDT: 870,
      idempotencyKey: "idem-success",
      methodHint: "SIMULATED_BKASH",
    });

    expect(result.provider).toBe("SIMULATED");
    expect(result.status).toBe("PAID");
    expect(result.providerTxnId).toMatch(/^SIM-TXN-/);
    expect(result.failureReason).toBeUndefined();
  });

  it("returns FAILED and TIMED_OUT with diagnostic failureReason", async () => {
    const failed = await gateway.initiatePayment({
      holdId: "HOLD-123",
      userId: "user-1",
      amountBDT: 870,
      idempotencyKey: "idem-fail",
      methodHint: "SIMULATED_CARD",
      simulatedOutcome: "FAILED",
    });
    expect(failed.status).toBe("FAILED");
    expect(failed.failureReason).toMatch(/declined/i);

    const timedOut = await gateway.initiatePayment({
      holdId: "HOLD-123",
      userId: "user-1",
      amountBDT: 870,
      idempotencyKey: "idem-timeout",
      methodHint: "SIMULATED_NAGAD",
      simulatedOutcome: "TIMEOUT",
    });
    expect(timedOut.status).toBe("TIMED_OUT");
    expect(timedOut.failureReason).toMatch(/timeout/i);
  });

  it("simulates rounded integer BDT refunds", async () => {
    const refund = await gateway.refundPayment({
      providerTxnId: "SIM-TXN-ABC",
      refundAmountBDT: 749.6,
      reason: "User whole-PNR cancel (>= 24h)",
    });

    expect(refund.provider).toBe("SIMULATED");
    expect(refund.status).toBe("REFUNDED");
    expect(refund.refundAmountBDT).toBe(750);
    expect(refund.refundTxnId).toMatch(/^SIM-REF-/);
  });
});
