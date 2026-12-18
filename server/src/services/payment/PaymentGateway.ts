import type { PaymentMethodHint, SimulatedOutcome } from "../../types/booking.js";
import type { PaymentProvider, PaymentStatus } from "../../types/db.js";

export interface InitiatePaymentRequest {
  holdId: string;
  userId: string;
  amountBDT: number;
  idempotencyKey: string;
  methodHint: PaymentMethodHint;
  simulatedOutcome?: SimulatedOutcome;
}

export interface InitiatePaymentResult {
  provider: PaymentProvider;
  providerTxnId: string;
  status: Extract<PaymentStatus, "PAID" | "FAILED" | "TIMED_OUT">;
  failureReason?: string;
}

export interface RefundPaymentRequest {
  providerTxnId: string;
  bankTranId?: string;
  stripePaymentIntentId?: string;
  refundAmountBDT: number;
  reason: string;
}

export interface RefundPaymentResult {
  provider: PaymentProvider;
  refundTxnId: string;
  status: "REFUNDED";
  refundAmountBDT: number;
}

export interface PaymentGateway {
  readonly provider: PaymentProvider;
  initiatePayment(input: InitiatePaymentRequest): Promise<InitiatePaymentResult>;
  refundPayment(input: RefundPaymentRequest): Promise<RefundPaymentResult>;
}
