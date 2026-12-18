"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Trash2,
  TrainFront,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { BookingProgressBar } from "@/components/BookingProgressBar";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import {
  fetchActiveHold,
  fetchPaymentProviders,
  fetchStripeSessionStatus,
  formatHoldCountdown,
  generateIdempotencyKey,
  initiateSslCommerzCheckout,
  initiateStripeCheckout,
  releaseSeatHold,
  submitBookingCheckout,
} from "@/lib/bookingApi";
import { buildLoginRedirectUrl } from "@/lib/navigation";
import { formatDhakaTime } from "@/lib/searchApi";
import {
  CheckoutPassengersSchema,
  SimulatedOutcomeSchema,
  type HoldDto,
  type PassengerInput,
  type PaymentMethodHint,
  type PaymentProvidersStatusDto,
  type SimulatedOutcome,
} from "@/types/booking";
import { SEAT_CLASS_META, formatBDT } from "@/types/railway";

type CheckoutGatewayMode = "SIMULATED" | "SSLCOMMERZ" | "STRIPE";

const SIMULATED_METHODS: Exclude<PaymentMethodHint, "SSLCOMMERZ" | "STRIPE">[] = [
  "SIMULATED_BKASH",
  "SIMULATED_NAGAD",
  "SIMULATED_CARD",
];

const METHOD_LABELS: Record<PaymentMethodHint, string> = {
  SIMULATED_BKASH: "bKash (Simulated)",
  SIMULATED_NAGAD: "Nagad (Simulated)",
  SIMULATED_CARD: "Debit / Credit Card (Simulated)",
  SSLCOMMERZ: "SSLCommerz (bKash / Nagad / Cards)",
  STRIPE: "Stripe (International Cards)",
};

function CheckoutPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();

  const [hold, setHold] = useState<HoldDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [passengers, setPassengers] = useState<PassengerInput[]>([]);
  const [gatewayMode, setGatewayMode] = useState<CheckoutGatewayMode>("SIMULATED");
  const [providers, setProviders] = useState<PaymentProvidersStatusDto>({
    simulatedEnabled: true,
    sslcommerzEnabled: false,
    sslcommerzMode: "SANDBOX",
    stripeEnabled: false,
    stripeMode: "TEST",
  });
  const [methodHint, setMethodHint] =
    useState<PaymentMethodHint>("SIMULATED_BKASH");
  const [simulatedOutcome, setSimulatedOutcome] =
    useState<SimulatedOutcome>("SUCCESS");
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);
  const [submitting, setSubmitting] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const handledRedirectNotice = useRef(false);

  useEffect(() => {
    void fetchPaymentProviders()
      .then((res) => {
        if (res.success) {
          setProviders(res.data);
        }
      })
      .catch(() => {
        // Keep simulated default if providers endpoint is temporarily unreachable
      });
  }, []);

  useEffect(() => {
    if (handledRedirectNotice.current) return;
    const paymentStatus = searchParams.get("payment");
    const stripeSessionId = searchParams.get("session_id");

    if (paymentStatus === "stripe_success" && stripeSessionId && user) {
      handledRedirectNotice.current = true;
      void fetchStripeSessionStatus(stripeSessionId).then((res) => {
        if (res.success && res.data.status === "PAID" && res.data.pnr) {
          toast.success(
            `Ticket Confirmed (${res.data.pnr})!`,
            "Stripe payment verified via webhook."
          );
          router.replace(`/bookings/${encodeURIComponent(res.data.pnr)}`);
        } else {
          toast.info(
            "Confirming Stripe payment...",
            "Your payment succeeded; ticket will appear in My Bookings as soon as the Stripe webhook finalizes."
          );
        }
      });
      return;
    }

    if (
      paymentStatus === "failed" ||
      paymentStatus === "cancelled" ||
      paymentStatus === "stripe_cancelled"
    ) {
      handledRedirectNotice.current = true;
      const reason = searchParams.get("reason");
      const isCancelled =
        paymentStatus === "cancelled" || paymentStatus === "stripe_cancelled";
      const providerLabel =
        paymentStatus === "stripe_cancelled" ? "Stripe" : "SSLCommerz";
      const msg = isCancelled
        ? `${providerLabel} payment was cancelled. Your active seat hold is still preserved — retry anytime.`
        : reason
          ? `${providerLabel} payment failed: ${reason} Your active hold is preserved.`
          : `${providerLabel} payment failed. Your active seat hold is still preserved — retry anytime.`;
      setCheckoutError(msg);
      toast.warning(isCancelled ? "Payment cancelled" : "Payment failed", msg);
      setIdempotencyKey(generateIdempotencyKey());
    }
  }, [searchParams, toast, user, router]);

  const loadHold = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchActiveHold();
      if (!res.success) {
        setLoadError(res.error.message);
        setHold(null);
        return;
      }
      setHold(res.data.hold);
    } catch {
      setLoadError("Unable to reach RailExpress hold service.");
      setHold(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(buildLoginRedirectUrl("/checkout"));
      return;
    }
    if (user) {
      void loadHold();
    }
  }, [authLoading, user, router, loadHold]);

  useEffect(() => {
    if (!hold) return;
    setPassengers((prev) => {
      const bySeat = new Map(prev.map((p) => [p.seatId, p]));
      return hold.seatIds.map((seatId, index) => {
        const existing = bySeat.get(seatId);
        if (existing) return existing;
        return {
          seatId,
          name: index === 0 ? user?.name ?? "" : "",
          age: 26,
          gender: "MALE",
          phone: index === 0 ? user?.phone ?? "" : "",
          email: index === 0 ? user?.email ?? "" : "",
          nidOrPassport: "",
        };
      });
    });
  }, [hold, user]);

  useEffect(() => {
    if (!hold) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hold]);

  const countdown = useMemo(
    () =>
      hold
        ? formatHoldCountdown(hold.expiresAt, nowMs)
        : { remainingMs: 0, expired: true, label: "00:00" },
    [hold, nowMs]
  );

  function updatePassenger(
    index: number,
    patch: Partial<PassengerInput>
  ): void {
    setPassengers((prev) =>
      prev.map((p, idx) => (idx === index ? { ...p, ...patch } : p))
    );
  }

  async function handleReleaseHold() {
    if (!hold) return;
    setReleasing(true);
    try {
      const res = await releaseSeatHold(hold.holdId);
      if (res.success) {
        toast.info("Seat hold released", `Seats ${hold.seatIds.join(", ")} are free again.`);
        router.push(
          `/trips/${hold.tripId}?fromStop=${hold.fromStopIndex}&toStop=${hold.toStopIndex}`
        );
      } else {
        toast.error("Release failed", res.error.message);
      }
    } catch {
      toast.error("Connection error", "Unable to release seat hold.");
    } finally {
      setReleasing(false);
    }
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (!hold) return;
    setCheckoutError(null);

    if (countdown.expired) {
      const msg = "Your 10-minute seat hold has expired. Please select seats again.";
      setCheckoutError(msg);
      toast.error("Hold expired", msg);
      return;
    }

    const parsedPassengers = CheckoutPassengersSchema.safeParse(
      passengers.map((p) => ({
        ...p,
        nidOrPassport: p.nidOrPassport?.trim() || undefined,
      }))
    );

    if (!parsedPassengers.success) {
      const firstErr =
        parsedPassengers.error.issues[0]?.message ??
        "Check passenger details for all selected seats.";
      setCheckoutError(firstErr);
      toast.warning("Incomplete passenger details", firstErr);
      return;
    }

    setSubmitting(true);
    try {
      if (gatewayMode === "SSLCOMMERZ") {
        const initRes = await initiateSslCommerzCheckout({
          holdId: hold.holdId,
          idempotencyKey,
          passengers: parsedPassengers.data,
        });

        if (!initRes.success) {
          setCheckoutError(initRes.error.message);
          toast.error("SSLCommerz init failed", initRes.error.message);
          setIdempotencyKey(generateIdempotencyKey());
          return;
        }

        toast.info(
          "Redirecting to SSLCommerz...",
          `Transaction ${initRes.data.tranId} created. Complete payment before your hold expires.`
        );
        window.location.assign(initRes.data.gatewayPageUrl);
        return;
      }

      if (gatewayMode === "STRIPE") {
        const initRes = await initiateStripeCheckout({
          holdId: hold.holdId,
          idempotencyKey,
          passengers: parsedPassengers.data,
        });

        if (!initRes.success) {
          setCheckoutError(initRes.error.message);
          toast.error("Stripe init failed", initRes.error.message);
          setIdempotencyKey(generateIdempotencyKey());
          return;
        }

        toast.info(
          "Redirecting to Stripe Checkout...",
          "Complete card payment before your 10-minute seat hold expires."
        );
        window.location.assign(initRes.data.checkoutUrl);
        return;
      }

      const res = await submitBookingCheckout({
        holdId: hold.holdId,
        idempotencyKey,
        methodHint,
        simulatedOutcome,
        passengers: parsedPassengers.data,
      });

      if (!res.success) {
        setCheckoutError(res.error.message);
        if (
          res.error.code === "PAYMENT_FAILED" ||
          res.error.code === "PAYMENT_TIMEOUT"
        ) {
          toast.error(
            res.error.code === "PAYMENT_FAILED"
              ? "Payment declined"
              : "Payment gateway timed out",
            `${res.error.message} Your ${countdown.label} hold is still active — retry anytime.`
          );
          // Generate fresh idempotencyKey for the next retry attempt
          setIdempotencyKey(generateIdempotencyKey());
        } else {
          toast.error("Checkout failed", res.error.message);
        }
        return;
      }

      toast.success(
        `Ticket Confirmed (${res.data.booking.pnr})!`,
        `Paid ${formatBDT(res.data.payment.amountBDT)} via ${METHOD_LABELS[methodHint]}.`
      );
      router.push(`/bookings/${encodeURIComponent(res.data.booking.pnr)}`);
    } catch {
      const msg = "Unable to complete checkout right now.";
      setCheckoutError(msg);
      toast.error("Connection error", msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="relative">
        <div className="rail-grid-bg pointer-events-none absolute inset-0 opacity-60" />

        <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <BookingProgressBar currentStep={3} />
          {loading || authLoading ? (
            <div className="surface-card flex items-center justify-center gap-2 rounded-3xl p-12 text-sm text-slate-600 dark:text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
              Loading your active seat hold...
            </div>
          ) : loadError ? (
            <div className="surface-card rounded-3xl border-amber-500/35 p-8 text-center">
              <AlertCircle className="mx-auto h-9 w-9 text-amber-600 dark:text-amber-400" />
              <h1 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                Could not load active hold
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => void loadHold()}
                className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : !hold ? (
            <div className="surface-card rounded-3xl p-10 text-center">
              <TrainFront className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
              <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
                No active seat hold found
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Select up to 6 seats in the 3D Cutaway Coach first to lock them for 10 minutes before checkout.
              </p>
              <Link
                href="/search"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
              >
                Search Trains
              </Link>
            </div>
          ) : countdown.expired ? (
            <div className="surface-card mx-auto max-w-xl rounded-3xl border-rose-500/35 p-10 text-center">
              <Clock className="mx-auto h-10 w-10 text-rose-500" />
              <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
                Your 10-Minute Seat Hold Expired
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Seats {hold.seatIds.join(", ")} on #{hold.trainNumber} {hold.trainName} have been released back to live inventory.
              </p>
              <Link
                href={`/trips/${hold.tripId}?fromStop=${hold.fromStopIndex}&toStop=${hold.toStopIndex}`}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Seat Map & Pick Again
              </Link>
            </div>
          ) : (
            <form
              onSubmit={handleCheckout}
              className="grid grid-cols-1 gap-6 lg:grid-cols-12"
            >
              {/* Left: Hold Timer Banner + Passenger Forms */}
              <div className="space-y-6 lg:col-span-8">
                <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5 sm:p-6">
                  <div>
                    <Link
                      href={`/trips/${hold.tripId}?fromStop=${hold.fromStopIndex}&toStop=${hold.toStopIndex}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back to Coach Seat Map
                    </Link>
                    <h1 className="mt-1.5 text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
                      Passenger Details & Settlement
                    </h1>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      #{hold.trainNumber} {hold.trainName} · {hold.fromStationName} (
                      {hold.fromStationCode}) → {hold.toStationName} ({hold.toStationCode}) ·{" "}
                      {formatDhakaTime(hold.boardingDepartureAt)} BST
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex items-center gap-2 rounded-2xl border px-4 py-2.5 ${
                        countdown.expired
                          ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : countdown.remainingMs < 120_000
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                            : "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                      }`}
                    >
                      <Clock className="h-4 w-4" />
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider opacity-80">
                          Hold Timer
                        </span>
                        <span className="font-mono text-base font-bold tabular-nums">
                          {countdown.label}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={releasing}
                      onClick={() => void handleReleaseHold()}
                      title="Release seat hold early"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-rose-500/40 hover:text-rose-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Release
                    </button>
                  </div>
                </div>

                {/* Per-seat Passenger Cards */}
                {passengers.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-2.5 text-xs dark:border-white/10 dark:bg-white/5">
                    <span className="text-slate-600 dark:text-slate-300">
                      Booking {passengers.length} seats? Apply lead passenger phone & email to all seats.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const lead = passengers[0];
                        if (!lead) return;
                        setPassengers((prev) =>
                          prev.map((item, i) =>
                            i === 0
                              ? item
                              : {
                                  ...item,
                                  phone: item.phone || lead.phone,
                                  email: item.email || lead.email,
                                }
                          )
                        );
                        toast.info(
                          "Contact copied",
                          "Lead passenger phone & email applied to all seats."
                        );
                      }}
                      className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:border-emerald-400/30 dark:text-emerald-300"
                    >
                      Copy Lead Contact to All
                    </button>
                  </div>
                )}

                <div className="space-y-4">
                  {passengers.map((p, idx) => (
                    <div key={p.seatId} className="surface-card rounded-3xl p-5 sm:p-6">
                      <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
                        <span className="font-mono rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          Seat {p.seatId} · {SEAT_CLASS_META[hold.seatClass].shortLabel}
                        </span>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Passenger {idx + 1} of {passengers.length}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Full Name
                          </label>
                          <input
                            type="text"
                            required
                            value={p.name}
                            onChange={(e) =>
                              updatePassenger(idx, { name: e.target.value })
                            }
                            placeholder="e.g. Tariqul Islam"
                            className="rail-input"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Age
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={120}
                              required
                              value={p.age}
                              onChange={(e) =>
                                updatePassenger(idx, {
                                  age: Number(e.target.value) || 1,
                                })
                              }
                              className="rail-input"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Gender
                            </label>
                            <select
                              value={p.gender}
                              onChange={(e) =>
                                updatePassenger(idx, {
                                  gender: e.target.value as PassengerInput["gender"],
                                })
                              }
                              className="rail-input"
                            >
                              <option value="MALE">Male</option>
                              <option value="FEMALE">Female</option>
                              <option value="OTHER">Other</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Mobile Phone
                          </label>
                          <input
                            type="tel"
                            required
                            value={p.phone}
                            onChange={(e) =>
                              updatePassenger(idx, { phone: e.target.value })
                            }
                            placeholder="+88017XXXXXXXX"
                            className="rail-input"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Contact Email
                          </label>
                          <input
                            type="email"
                            required
                            value={p.email}
                            onChange={(e) =>
                              updatePassenger(idx, { email: e.target.value })
                            }
                            placeholder="passenger@example.com"
                            className="rail-input"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            NID or Passport Number{" "}
                            <span className="font-normal text-slate-400">(optional)</span>
                          </label>
                          <input
                            type="text"
                            value={p.nidOrPassport ?? ""}
                            onChange={(e) =>
                              updatePassenger(idx, {
                                nidOrPassport: e.target.value,
                              })
                            }
                            placeholder="Optional national ID or passport"
                            className="rail-input"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Payment Sandbox & Fare Summary */}
              <aside className="lg:col-span-4">
                <div className="surface-card sticky top-24 space-y-5 rounded-3xl p-5 sm:p-6">
                  <div className="border-b border-slate-200/80 pb-4 dark:border-white/10">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      <CreditCard className="h-4 w-4" />
                      {gatewayMode === "SSLCOMMERZ"
                        ? `SSLCommerz (${providers.sslcommerzMode})`
                        : gatewayMode === "STRIPE"
                          ? `Stripe (${providers.stripeMode})`
                          : "Simulated Payment Gateway"}
                    </div>
                    <h2 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">
                      Order & Settlement Summary
                    </h2>
                  </div>

                  <div className="surface-subtle space-y-2 rounded-2xl p-4 text-xs">
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Seats ({hold.seatIds.length})</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {hold.seatIds.join(", ")}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Unit Fare</span>
                      <span className="font-mono tabular-nums">
                        {formatBDT(hold.unitFareBDT)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200/80 pt-2 text-sm font-bold text-slate-900 dark:border-white/10 dark:text-white">
                      <span>Total Payable</span>
                      <span className="font-mono text-lg text-emerald-600 tabular-nums dark:text-emerald-300">
                        {formatBDT(hold.totalAmountBDT)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Payment Gateway
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setGatewayMode("SIMULATED")}
                        className={`rounded-xl border px-2 py-2 text-xs font-bold transition ${
                          gatewayMode === "SIMULATED"
                            ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                            : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                        }`}
                      >
                        Simulated
                      </button>
                      <button
                        type="button"
                        disabled={!providers.sslcommerzEnabled}
                        onClick={() => setGatewayMode("SSLCOMMERZ")}
                        className={`rounded-xl border px-2 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          gatewayMode === "SSLCOMMERZ"
                            ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                            : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                        }`}
                      >
                        SSLCommerz
                        <span className="block text-[10px] font-medium opacity-80">
                          {providers.sslcommerzEnabled
                            ? providers.sslcommerzMode === "LIVE"
                              ? "Live"
                              : "Sandbox"
                            : "Off"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!providers.stripeEnabled}
                        onClick={() => setGatewayMode("STRIPE")}
                        className={`rounded-xl border px-2 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          gatewayMode === "STRIPE"
                            ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                            : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                        }`}
                      >
                        Stripe
                        <span className="block text-[10px] font-medium opacity-80">
                          {providers.stripeEnabled
                            ? providers.stripeMode === "LIVE"
                              ? "Live"
                              : "Test"
                            : "Off"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {gatewayMode === "SIMULATED" ? (
                    <>
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Payment Channel
                        </label>
                        <select
                          value={methodHint}
                          onChange={(e) =>
                            setMethodHint(e.target.value as PaymentMethodHint)
                          }
                          className="rail-input"
                        >
                          {SIMULATED_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {METHOD_LABELS[m]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Sandbox Outcome (Test Retry Behavior)
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {SimulatedOutcomeSchema.options.map((out) => (
                            <button
                              key={out}
                              type="button"
                              onClick={() => setSimulatedOutcome(out)}
                              className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                                simulatedOutcome === out
                                  ? out === "SUCCESS"
                                    ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                                    : "border-amber-600 bg-amber-500 text-white"
                                  : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                              }`}
                            >
                              {out}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : gatewayMode === "SSLCOMMERZ" ? (
                    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                      You will be redirected to SSLCommerz ({providers.sslcommerzMode}) to pay securely via bKash, Nagad, Rocket, or local cards. Your booking is confirmed only after server-to-server validation.
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                      You will be redirected to Stripe Checkout ({providers.stripeMode}) to pay via international Visa, Mastercard, or Amex in BDT. Your ticket is issued atomically via signed Stripe webhook.
                    </div>
                  )}

                  {checkoutError && (
                    <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || countdown.expired}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : gatewayMode === "SIMULATED" ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <ExternalLink className="h-4 w-4" />
                    )}
                    {submitting
                      ? gatewayMode === "SSLCOMMERZ"
                        ? "Launching SSLCommerz..."
                        : gatewayMode === "STRIPE"
                          ? "Launching Stripe..."
                          : "Processing Settlement..."
                      : gatewayMode === "SSLCOMMERZ"
                        ? `Pay ${formatBDT(hold.totalAmountBDT)} via SSLCommerz`
                        : gatewayMode === "STRIPE"
                          ? `Pay ${formatBDT(hold.totalAmountBDT)} via Stripe`
                          : `Pay ${formatBDT(hold.totalAmountBDT)} & Issue Ticket`}
                  </button>

                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {gatewayMode === "SSLCOMMERZ"
                      ? `Server-verified SSLCommerz ${providers.sslcommerzMode} · Hold preserved on cancel`
                      : gatewayMode === "STRIPE"
                        ? `Signed Stripe ${providers.stripeMode} webhook · Hold preserved on cancel`
                        : "Idempotent ACID transaction · No real money charged"}
                  </p>
                </div>
              </aside>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
          <Navbar />
          <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="surface-card flex items-center justify-center gap-2 rounded-3xl p-12 text-sm text-slate-600 dark:text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
              Loading checkout...
            </div>
          </main>
        </div>
      }
    >
      <CheckoutPageContent />
    </Suspense>
  );
}
