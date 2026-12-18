import crypto from "node:crypto";
import { getEnv } from "../../config/env.js";
import { AppError } from "../../middlewares/errorHandler.js";
import type {
  InitiatePaymentRequest,
  InitiatePaymentResult,
  PaymentGateway,
  RefundPaymentRequest,
  RefundPaymentResult,
} from "./PaymentGateway.js";
import type { FetchLike } from "./SslCommerzGateway.js";

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string;
}

export interface StripeCreateSessionRequest {
  idempotencyKey: string;
  amountBDT: number;
  productName: string;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}

export interface StripeCreateSessionResult {
  sessionId: string;
  checkoutUrl: string;
  paymentIntentId?: string;
}

export interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: {
      id?: string;
      payment_status?: string;
      payment_intent?: string | { id?: string } | null;
      amount_total?: number | null;
      currency?: string | null;
      metadata?: Record<string, string>;
      last_payment_error?: { message?: string } | null;
    };
  };
}

interface StripeSessionApiResponse {
  id?: string;
  url?: string;
  payment_intent?: string | null;
  error?: { message?: string };
}

interface StripeRefundApiResponse {
  id?: string;
  status?: string;
  amount?: number;
  error?: { message?: string };
}

export function getStripeConfigFromEnv(): StripeConfig | null {
  const env = getEnv();
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
    return null;
  }
  return {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
  };
}

export function computeStripeWebhookSignature(
  rawBody: string | Buffer,
  webhookSecret: string,
  timestampSec: number = Math.floor(Date.now() / 1000)
): string {
  const payloadStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const signedPayload = `${timestampSec}.${payloadStr}`;
  const v1 = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  return `t=${timestampSec},v1=${v1}`;
}

export class StripeGateway implements PaymentGateway {
  public readonly provider = "STRIPE" as const;
  private readonly config: StripeConfig;
  private readonly fetchImpl: FetchLike;
  private readonly apiBase = "https://api.stripe.com/v1";

  constructor(config: StripeConfig, fetchImpl: FetchLike = fetch) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  public get isLive(): boolean {
    return this.config.secretKey.startsWith("sk_live_");
  }

  public async initiatePayment(
    _input: InitiatePaymentRequest
  ): Promise<InitiatePaymentResult> {
    throw new AppError(
      400,
      "UNSUPPORTED_FLOW",
      "Stripe uses a hosted Checkout Session flow. Call POST /api/payments/stripe/init."
    );
  }

  public async createCheckoutSession(
    input: StripeCreateSessionRequest
  ): Promise<StripeCreateSessionResult> {
    const unitAmountPaisa = Math.round(input.amountBDT * 100);
    const form = new URLSearchParams({
      mode: "payment",
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      customer_email: input.customerEmail,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "bdt",
      "line_items[0][price_data][unit_amount]": String(unitAmountPaisa),
      "line_items[0][price_data][product_data][name]": input.productName.slice(
        0,
        200
      ),
    });

    for (const [key, value] of Object.entries(input.metadata)) {
      form.set(`metadata[${key}]`, value);
    }

    const response = await this.fetchImpl(`${this.apiBase}/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: form.toString(),
    });

    const data = (await response.json()) as StripeSessionApiResponse;
    if (!response.ok || !data.id || !data.url) {
      throw new AppError(
        502,
        "PAYMENT_GATEWAY_ERROR",
        data.error?.message ||
          `Stripe checkout session creation failed with HTTP ${response.status}.`
      );
    }

    return {
      sessionId: data.id,
      checkoutUrl: data.url,
      ...(data.payment_intent ? { paymentIntentId: data.payment_intent } : {}),
    };
  }

  public verifyWebhookSignature(
    rawBody: string | Buffer,
    signatureHeader: string | undefined,
    options: { nowMs?: number; toleranceSec?: number } = {}
  ): StripeWebhookEvent {
    if (!signatureHeader || !signatureHeader.trim()) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Missing Stripe-Signature header."
      );
    }

    const parts = signatureHeader.split(",").map((p) => p.trim());
    let timestampRaw: string | null = null;
    const v1Signatures: string[] = [];

    for (const part of parts) {
      const eqIdx = part.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = part.slice(0, eqIdx).trim();
      const value = part.slice(eqIdx + 1).trim();
      if (key === "t") timestampRaw = value;
      if (key === "v1" && value) v1Signatures.push(value);
    }

    const timestampSec = timestampRaw ? Number(timestampRaw) : NaN;
    if (!Number.isFinite(timestampSec) || v1Signatures.length === 0) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Malformed Stripe-Signature header."
      );
    }

    const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
    const toleranceSec = options.toleranceSec ?? 300;
    if (Math.abs(nowSec - timestampSec) > toleranceSec) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Stripe webhook timestamp is outside the allowed tolerance window."
      );
    }

    const payloadStr = Buffer.isBuffer(rawBody)
      ? rawBody.toString("utf8")
      : rawBody;
    const expectedHex = crypto
      .createHmac("sha256", this.config.webhookSecret)
      .update(`${timestampSec}.${payloadStr}`, "utf8")
      .digest("hex");
    const expectedBuf = Buffer.from(expectedHex, "utf8");

    const matched = v1Signatures.some((sig) => {
      const sigBuf = Buffer.from(sig, "utf8");
      if (sigBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(sigBuf, expectedBuf);
    });

    if (!matched) {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_SIGNATURE",
        "Stripe webhook signature verification failed."
      );
    }

    try {
      const parsed = JSON.parse(payloadStr) as StripeWebhookEvent;
      if (!parsed?.id || !parsed?.type || !parsed?.data?.object) {
        throw new Error("Missing event fields");
      }
      return parsed;
    } catch {
      throw new AppError(
        400,
        "INVALID_WEBHOOK_PAYLOAD",
        "Stripe webhook payload is not valid JSON."
      );
    }
  }

  public async refundPayment(
    input: RefundPaymentRequest & { stripePaymentIntentId?: string }
  ): Promise<RefundPaymentResult> {
    const paymentIntent = input.stripePaymentIntentId ?? input.providerTxnId;
    const roundedBDT = Math.max(0, Math.round(input.refundAmountBDT));
    const amountPaisa = roundedBDT * 100;

    const form = new URLSearchParams({
      payment_intent: paymentIntent,
      amount: String(amountPaisa),
      reason: "requested_by_customer",
      "metadata[reason]": input.reason.slice(0, 200),
    });

    const response = await this.fetchImpl(`${this.apiBase}/refunds`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    const data = (await response.json()) as StripeRefundApiResponse;
    if (!response.ok || !data.id) {
      throw new AppError(
        502,
        "PAYMENT_REFUND_FAILED",
        data.error?.message ||
          `Stripe refund failed with HTTP ${response.status}.`
      );
    }

    return {
      provider: this.provider,
      refundTxnId: data.id,
      status: "REFUNDED",
      refundAmountBDT: roundedBDT,
    };
  }
}

export function createStripeGatewayFromEnv(
  fetchImpl?: FetchLike
): StripeGateway | null {
  const config = getStripeConfigFromEnv();
  if (!config) return null;
  return new StripeGateway(config, fetchImpl);
}
