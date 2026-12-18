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

export interface SslCommerzConfig {
  storeId: string;
  storePassword: string;
  isLive: boolean;
}

export interface SslCommerzInitSessionRequest {
  tranId: string;
  amountBDT: number;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  productName: string;
  valueA?: string; // holdId
  valueB?: string; // userId
}

export interface SslCommerzInitSessionResult {
  gatewayPageUrl: string;
  sessionKey?: string;
}

export interface SslCommerzValidateRequest {
  valId: string;
  expectedTranId: string;
  expectedAmountBDT: number;
}

export interface SslCommerzValidateResult {
  valid: boolean;
  status: string;
  tranId: string;
  valId: string;
  bankTranId?: string;
  amountBDT: number;
  cardType?: string;
}

interface SslCommerzInitApiResponse {
  status?: string;
  failedreason?: string;
  GatewayPageURL?: string;
  sessionkey?: string;
}

interface SslCommerzValidationApiResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string | number;
  currency?: string;
  currency_type?: string;
  bank_tran_id?: string;
  card_type?: string;
}

interface SslCommerzRefundApiResponse {
  APIConnect?: string;
  status?: string;
  refund_ref_id?: string;
  errorReason?: string;
}

export type FetchLike = (
  input: string | URL,
  init?: RequestInit
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export function getSslCommerzConfigFromEnv(): SslCommerzConfig | null {
  const env = getEnv();
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
    return null;
  }
  return {
    storeId: env.SSLCOMMERZ_STORE_ID,
    storePassword: env.SSLCOMMERZ_STORE_PASSWD,
    isLive: Boolean(env.SSLCOMMERZ_IS_LIVE),
  };
}

export class SslCommerzGateway implements PaymentGateway {
  public readonly provider = "SSLCOMMERZ" as const;
  private readonly config: SslCommerzConfig;
  private readonly fetchImpl: FetchLike;

  constructor(config: SslCommerzConfig, fetchImpl: FetchLike = fetch) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  public get baseUrl(): string {
    return this.config.isLive
      ? "https://securepay.sslcommerz.com"
      : "https://sandbox.sslcommerz.com";
  }

  public async initiatePayment(
    _input: InitiatePaymentRequest
  ): Promise<InitiatePaymentResult> {
    throw new AppError(
      400,
      "UNSUPPORTED_FLOW",
      "SSLCommerz uses a hosted redirect flow. Call POST /api/payments/sslcommerz/init."
    );
  }

  public async initSession(
    input: SslCommerzInitSessionRequest
  ): Promise<SslCommerzInitSessionResult> {
    const form = new URLSearchParams({
      store_id: this.config.storeId,
      store_passwd: this.config.storePassword,
      total_amount: input.amountBDT.toFixed(2),
      currency: "BDT",
      tran_id: input.tranId,
      success_url: input.successUrl,
      fail_url: input.failUrl,
      cancel_url: input.cancelUrl,
      ipn_url: input.ipnUrl,
      shipping_method: "NO",
      product_name: input.productName.slice(0, 200),
      product_category: "Railway Ticket",
      product_profile: "non-physical-goods",
      cus_name: input.customerName.slice(0, 50),
      cus_email: input.customerEmail.slice(0, 50),
      cus_add1: "Dhaka, Bangladesh",
      cus_city: "Dhaka",
      cus_country: "Bangladesh",
      cus_phone: input.customerPhone.slice(0, 20),
      ...(input.valueA ? { value_a: input.valueA } : {}),
      ...(input.valueB ? { value_b: input.valueB } : {}),
    });

    const response = await this.fetchImpl(`${this.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    if (!response.ok) {
      throw new AppError(
        502,
        "PAYMENT_GATEWAY_ERROR",
        `SSLCommerz session initialization failed with HTTP ${response.status}.`
      );
    }

    const payload = (await response.json()) as SslCommerzInitApiResponse;
    if (payload.status !== "SUCCESS" || !payload.GatewayPageURL) {
      throw new AppError(
        502,
        "PAYMENT_GATEWAY_ERROR",
        payload.failedreason || "SSLCommerz rejected the payment session request."
      );
    }

    return {
      gatewayPageUrl: payload.GatewayPageURL,
      ...(payload.sessionkey ? { sessionKey: payload.sessionkey } : {}),
    };
  }

  public async validateTransaction(
    input: SslCommerzValidateRequest
  ): Promise<SslCommerzValidateResult> {
    const params = new URLSearchParams({
      val_id: input.valId,
      store_id: this.config.storeId,
      store_passwd: this.config.storePassword,
      format: "json",
    });

    const response = await this.fetchImpl(
      `${this.baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`,
      { method: "GET" }
    );

    if (!response.ok) {
      throw new AppError(
        502,
        "PAYMENT_VALIDATION_FAILED",
        `SSLCommerz validator returned HTTP ${response.status}.`
      );
    }

    const data = (await response.json()) as SslCommerzValidationApiResponse;
    const status = (data.status ?? "").toUpperCase();
    const isValidStatus = status === "VALID" || status === "VALIDATED";
    const parsedAmount = Number(data.amount ?? NaN);
    const currency = (data.currency_type ?? data.currency ?? "BDT").toUpperCase();

    if (
      !isValidStatus ||
      data.tran_id !== input.expectedTranId ||
      !Number.isFinite(parsedAmount) ||
      Math.round(parsedAmount) !== Math.round(input.expectedAmountBDT) ||
      currency !== "BDT"
    ) {
      throw new AppError(
        400,
        "PAYMENT_VALIDATION_FAILED",
        "SSLCommerz transaction validation failed (status, transaction ID, currency, or amount mismatch)."
      );
    }

    return {
      valid: true,
      status,
      tranId: data.tran_id,
      valId: data.val_id ?? input.valId,
      ...(data.bank_tran_id ? { bankTranId: data.bank_tran_id } : {}),
      amountBDT: Math.round(parsedAmount),
      ...(data.card_type ? { cardType: data.card_type } : {}),
    };
  }

  public async refundPayment(
    input: RefundPaymentRequest & { bankTranId?: string }
  ): Promise<RefundPaymentResult> {
    const bankTranId = input.bankTranId ?? input.providerTxnId;
    const roundedAmount = Math.max(0, Math.round(input.refundAmountBDT));

    const params = new URLSearchParams({
      bank_tran_id: bankTranId,
      refund_amount: roundedAmount.toFixed(2),
      refund_remarks: input.reason.slice(0, 120),
      store_id: this.config.storeId,
      store_passwd: this.config.storePassword,
      format: "json",
    });

    const response = await this.fetchImpl(
      `${this.baseUrl}/validator/api/merchantTransIDvalidationAPI.php?${params.toString()}`,
      { method: "GET" }
    );

    if (!response.ok) {
      throw new AppError(
        502,
        "PAYMENT_REFUND_FAILED",
        `SSLCommerz refund API returned HTTP ${response.status}.`
      );
    }

    const data = (await response.json()) as SslCommerzRefundApiResponse;
    const status = (data.status ?? "").toLowerCase();
    if (status !== "success" && status !== "processing") {
      throw new AppError(
        502,
        "PAYMENT_REFUND_FAILED",
        data.errorReason || "SSLCommerz refund request was not accepted."
      );
    }

    const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
    return {
      provider: this.provider,
      refundTxnId: data.refund_ref_id ?? `SSL-REF-${suffix}`,
      status: "REFUNDED",
      refundAmountBDT: roundedAmount,
    };
  }
}

export function createSslCommerzGatewayFromEnv(
  fetchImpl?: FetchLike
): SslCommerzGateway | null {
  const config = getSslCommerzConfigFromEnv();
  if (!config) return null;
  return new SslCommerzGateway(config, fetchImpl);
}
