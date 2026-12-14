"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { CoachSelectorWorkspace } from "@/components/trips/CoachSelectorWorkspace";
import { fetchTripSeats } from "@/lib/searchApi";
import type { TripSeatMapDto } from "@/types/search";

function TripSeatMapContent() {
  const params = useParams<{ tripId: string }>();
  const searchParams = useSearchParams();

  const tripId = params.tripId;
  const fromStopRaw = Number(searchParams.get("fromStop") ?? "0");
  const toStopRaw = Number(searchParams.get("toStop") ?? "1");
  const seatClassParam = searchParams.get("seatClass") ?? undefined;

  const validStopArgs =
    Number.isInteger(fromStopRaw) &&
    Number.isInteger(toStopRaw) &&
    fromStopRaw >= 0 &&
    toStopRaw > fromStopRaw;

  const [data, setData] = useState<TripSeatMapDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSeatMap = useCallback(async () => {
    if (!tripId || !validStopArgs) {
      setError("Invalid boarding or alighting stop indices in the URL.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetchTripSeats(tripId, fromStopRaw, toStopRaw);
      if (res.success) {
        setData(res.data);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError("Unable to reach the RailExpress seat inventory API.");
    } finally {
      setLoading(false);
    }
  }, [tripId, validStopArgs, fromStopRaw, toStopRaw]);

  useEffect(() => {
    void loadSeatMap();
  }, [loadSeatMap]);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="relative">
        <div className="rail-grid-bg pointer-events-none absolute inset-0 opacity-60" />

        <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          {loading ? (
            <div className="space-y-5">
              <div className="surface-card h-40 animate-pulse rounded-3xl" />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="surface-card h-[520px] animate-pulse rounded-3xl lg:col-span-8" />
                <div className="surface-card h-80 animate-pulse rounded-3xl lg:col-span-4" />
              </div>
            </div>
          ) : error || !data ? (
            <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-3xl border-amber-500/35 p-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 text-amber-600 dark:text-amber-400" />
                <div>
                  <h1 className="text-base font-bold text-slate-900 dark:text-white">
                    Unable to load coach seat map
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {error ?? "Trip not found."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadSeatMap()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </button>
                <Link
                  href="/search"
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-white"
                >
                  Back to Search
                </Link>
              </div>
            </div>
          ) : (
            <CoachSelectorWorkspace
              data={data}
              initialSeatClass={seatClassParam}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default function TripSeatSelectionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-xs text-slate-500 dark:text-slate-400">
          Loading coach seat map...
        </div>
      }
    >
      <TripSeatMapContent />
    </Suspense>
  );
}
