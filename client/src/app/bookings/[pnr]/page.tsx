"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Loader2,
  Printer,
  ShieldCheck,
  TrainFront,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { BookingProgressBar } from "@/components/BookingProgressBar";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { fetchBookingByPnr } from "@/lib/bookingApi";
import { buildLoginRedirectUrl } from "@/lib/navigation";
import { formatDhakaTime } from "@/lib/searchApi";
import type { BookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

export default function BookingTicketPage() {
  const params = useParams<{ pnr: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();

  const pnr = params.pnr ? decodeURIComponent(params.pnr) : "";

  const [booking, setBooking] = useState<BookingDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const loadTicket = useCallback(async () => {
    if (!pnr) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBookingByPnr(pnr);
      if (res.success) {
        setBooking(res.data.booking);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Unable to load booking ticket.");
    } finally {
      setLoading(false);
    }
  }, [pnr]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(
        buildLoginRedirectUrl(
          pnr ? `/bookings/${encodeURIComponent(pnr)}` : "/bookings",
        ),
      );
      return;
    }
    if (user && pnr) {
      void loadTicket();
    }
  }, [authLoading, user, pnr, router, loadTicket]);

  async function handleCopy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`, text.slice(0, 48));
    } catch {
      toast.error("Copy failed", "Clipboard access is unavailable.");
    }
  }

  const qrVerifyUrl = booking
    ? `${origin || "http://localhost:3000"}/verify-pnr?qrToken=${encodeURIComponent(booking.qrToken)}`
    : "";

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="print:hidden">
        <Navbar />
      </div>

      <main className="relative mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        {loading || authLoading ? (
          <div className="surface-card flex items-center justify-center gap-2 rounded-3xl p-12 text-sm text-slate-600 dark:text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
            Loading your QR E-Ticket...
          </div>
        ) : error || !booking ? (
          <div className="surface-card rounded-3xl border-amber-500/35 p-8 text-center">
            <AlertCircle className="mx-auto h-9 w-9 text-amber-600 dark:text-amber-400" />
            <h1 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
              Unable to load ticket
            </h1>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {error ?? "Booking not found."}
            </p>
            <Link
              href="/search"
              className="mt-4 inline-block rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Back to Search
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <BookingProgressBar currentStep={4} />
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                  Electronic Boarding Pass
                </span>
                <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                  PNR {booking.pnr}
                </h1>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  href="/bookings"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                >
                  ← My Bookings
                </Link>
                <button
                  type="button"
                  onClick={() => void handleCopy("PNR", booking.pnr)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy PNR
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy("QR Token", booking.qrToken)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Copy QR Token
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toast.info("Opening print dialog", "Select Save as PDF to archive your ticket.");
                    window.print();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
              </div>
            </div>

            {/* Boarding Pass Card */}
            <article className="surface-card overflow-hidden rounded-3xl print:border-slate-300 print:shadow-none">
              <div
                className={`flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 px-6 py-5 text-white dark:border-white/10 ${
                  booking.status === "CONFIRMED" ? "bg-emerald-600" : "bg-amber-600"
                }`}
              >
                <div className="flex items-center gap-3">
                  <TrainFront className="h-6 w-6" />
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-widest opacity-85">
                      RailExpress Intercity E-Ticket
                    </span>
                    <h2 className="text-lg font-extrabold">
                      #{booking.trainNumber} {booking.trainName}
                    </h2>
                  </div>
                </div>

                <div className="text-right">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {booking.status}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-12">
                <div className="space-y-5 md:col-span-8">
                  <div className="surface-subtle grid grid-cols-2 gap-4 rounded-2xl p-4">
                    <div>
                      <span className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                        Boarding (BST)
                      </span>
                      <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white">
                        {formatDhakaTime(booking.boardingDepartureAt)}
                      </p>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {booking.fromStationName} ({booking.fromStationCode})
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                        Alighting (BST)
                      </span>
                      <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white">
                        {formatDhakaTime(booking.alightingArrivalAt)}
                      </p>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {booking.toStationName} ({booking.toStationCode})
                      </p>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Passenger Manifest & Seats
                    </h3>
                    <div className="divide-y divide-slate-200/80 rounded-2xl border border-slate-200/80 dark:divide-white/10 dark:border-white/10">
                      {booking.passengers.map((p) => (
                        <div
                          key={p.seatId}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                        >
                          <div>
                            <span className="font-mono mr-2 rounded bg-emerald-500/12 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                              {p.seatId}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {p.name}
                            </span>
                            <span className="ml-2 text-slate-500 dark:text-slate-400">
                              ({p.age}y · {p.gender})
                            </span>
                          </div>
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            {p.phone}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80 pt-4 text-xs dark:border-white/10">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">PNR Reference:</span>{" "}
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {booking.pnr}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Total Fare Paid:</span>{" "}
                      <span className="font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
                        {formatBDT(booking.totalAmountBDT)}
                      </span>
                      {booking.refundAmountBDT > 0 && (
                        <span className="ml-2 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-700 dark:text-amber-300">
                          Refunded {formatBDT(booking.refundAmountBDT)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right QR Code Panel */}
                <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-5 text-center md:col-span-4 dark:border-white/10">
                  <QRCodeSVG value={qrVerifyUrl} size={156} level="M" />
                  <p className="font-mono mt-3 text-xs font-bold text-slate-900">
                    {booking.pnr}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Signed Tamper-Proof E-Ticket QR
                  </p>
                  <Link
                    href={`/verify-pnr?qrToken=${encodeURIComponent(booking.qrToken)}`}
                    className="mt-3 text-[11px] font-semibold text-emerald-600 hover:underline print:hidden"
                  >
                    Test Public Verification →
                  </Link>
                </div>
              </div>
            </article>
          </div>
        )}
      </main>
    </div>
  );
}
