"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  QrCode,
  Search,
  Ticket,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { verifyPublicBooking } from "@/lib/bookingApi";
import { formatDhakaTime } from "@/lib/searchApi";
import type { VerifiedBookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

function VerifyPnrContent() {
  const searchParams = useSearchParams();
  const toast = useToast();

  const initialQr = searchParams.get("qrToken") ?? "";
  const initialPnr = searchParams.get("pnr") ?? "";
  const initialContact = searchParams.get("contact") ?? "";

  const [mode, setMode] = useState<"pnr" | "qr">(initialQr ? "qr" : "pnr");
  const [pnr, setPnr] = useState(initialPnr);
  const [contact, setContact] = useState(initialContact);
  const [qrToken, setQrToken] = useState(initialQr);

  const [loading, setLoading] = useState(Boolean(initialQr || (initialPnr && initialContact)));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifiedBookingDto | null>(null);

  const runVerification = useCallback(
    async (
      payload: { pnr?: string; contact?: string; qrToken?: string },
      silentToast: boolean = false
    ) => {
      setLoading(true);
      setError(null);
      setResult(null);
      try {
        const res = await verifyPublicBooking(payload);
        if (res.success) {
          setResult(res.data);
          if (!silentToast) {
            toast.success(
              `PNR ${res.data.pnr} Verified`,
              `Status: ${res.data.status} · ${res.data.seatIds.join(", ")}`
            );
          }
        } else {
          setError(res.error.message);
          if (!silentToast) {
            toast.error("Verification failed", res.error.message);
          }
        }
      } catch {
        const msg = "Unable to reach the PNR verification service.";
        setError(msg);
        if (!silentToast) {
          toast.error("Connection error", msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (initialQr) {
      void runVerification({ qrToken: initialQr }, true);
    } else if (initialPnr && initialContact) {
      void runVerification({ pnr: initialPnr, contact: initialContact }, true);
    }
  }, [initialQr, initialPnr, initialContact, runVerification]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === "qr") {
      if (!qrToken.trim()) {
        toast.warning("Missing QR Token", "Paste the signed QR token to verify.");
        return;
      }
      void runVerification({ qrToken: qrToken.trim() });
    } else {
      if (!pnr.trim() || !contact.trim()) {
        toast.warning("Missing fields", "Enter both PNR and passenger phone or email.");
        return;
      }
      void runVerification({ pnr: pnr.trim(), contact: contact.trim() });
    }
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="relative mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rail-grid-bg pointer-events-none fixed inset-0 opacity-50" />

        <div className="surface-card relative z-10 space-y-6 rounded-3xl p-6 sm:p-8">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              <Ticket className="h-3.5 w-3.5" />
              Public Ticket Verification
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Verify PNR or Signed QR E-Ticket
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Confirm ticket status, route segment, and seats without exposing sensitive passenger IDs.
            </p>
          </div>

          <div className="flex gap-2 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-white/10 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setMode("pnr")}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                mode === "pnr"
                  ? "bg-white text-emerald-700 shadow-xs dark:bg-emerald-500 dark:text-slate-950"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              PNR + Contact
            </button>
            <button
              type="button"
              onClick={() => setMode("qr")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                mode === "qr"
                  ? "bg-white text-emerald-700 shadow-xs dark:bg-emerald-500 dark:text-slate-950"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              Signed QR Token
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "pnr" ? (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    PNR Reference
                  </label>
                  <input
                    type="text"
                    value={pnr}
                    onChange={(e) => setPnr(e.target.value)}
                    placeholder="RX-261220-A1B2C3"
                    className="rail-input font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Booking Phone or Email
                  </label>
                  <input
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="+88017... or you@example.com"
                    className="rail-input"
                    required
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  E-Ticket Signed QR JWT
                </label>
                <textarea
                  rows={3}
                  value={qrToken}
                  onChange={(e) => setQrToken(e.target.value)}
                  placeholder="Paste signed QR token..."
                  className="rail-input font-mono text-xs"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Verify Ticket
            </button>
          </form>

          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="surface-subtle space-y-3 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  {result.pnr}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    result.valid
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {result.status}
                </span>
              </div>

              <div className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                <p className="font-bold">
                  #{result.trainNumber} {result.trainName}
                </p>
                <p>
                  {result.fromStationName} ({result.fromStationCode}) →{" "}
                  {result.toStationName} ({result.toStationCode})
                </p>
                <p className="font-mono text-slate-500 dark:text-slate-400">
                  Dep {formatDhakaTime(result.boardingDepartureAt)} · Arr{" "}
                  {formatDhakaTime(result.alightingArrivalAt)} BST
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 text-xs dark:border-white/10">
                <span>
                  Seats ({result.passengerCount}):{" "}
                  <strong className="font-mono">{result.seatIds.join(", ")}</strong>
                </span>
                <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-300">
                  {formatBDT(result.totalAmountBDT)}
                </span>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function VerifyPnrPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-xs text-slate-500">
          Loading verifier...
        </div>
      }
    >
      <VerifyPnrContent />
    </Suspense>
  );
}
