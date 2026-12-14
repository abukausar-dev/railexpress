import crypto from "node:crypto";
import type {
  InitiatePaymentRequest,
  InitiatePaymentResult,
  PaymentGateway,
  RefundPaymentRequest,
  RefundPaymentResult,
} from "./PaymentGateway.js";

export class SimulatedPaymentGateway implements PaymentGateway {
  public readonly provider = "SIMULATED" as const;

  public async initiatePayment(
    input: InitiatePaymentRequest
  ): Promise<InitiatePaymentResult> {
    const outcome = input.simulatedOutcome ?? "SUCCESS";
    const suffix = crypto.randomBytes(5).toString("hex").toUpperCase();
    const providerTxnId = `SIM-TXN-${suffix}`;

    if (outcome === "FAILED") {
      return {
        provider: this.provider,
        providerTxnId,
        status: "FAILED",
        failureReason: `Simulated payment declined for ${input.methodHint}.`,
      };
    }

    if (outcome === "TIMEOUT") {
      return {
        provider: this.provider,
        providerTxnId,
        status: "TIMED_OUT",
        failureReason: `Simulated gateway timeout for ${input.methodHint}. Hold preserved for retry.`,
      };
    }

    return {
      provider: this.provider,
      providerTxnId,
      status: "PAID",
    };
  }

  public async refundPayment(
    input: RefundPaymentRequest
  ): Promise<RefundPaymentResult> {
    const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    return {
      provider: this.provider,
      refundTxnId: `SIM-REF-${suffix}`,
      status: "REFUNDED",
      refundAmountBDT: Math.max(0, Math.round(input.refundAmountBDT)),
    };
  }
}

export const simulatedPaymentGateway = new SimulatedPaymentGateway();
