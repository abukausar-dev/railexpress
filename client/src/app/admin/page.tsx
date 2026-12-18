"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Banknote,
  Loader2,
  MapPin,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  TrainFront,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { AdminStationsPanel, AdminTrainsPanel } from "@/components/admin/AdminCatalogTabs";
import {
  AdminAttentionStrip,
  AdminVisualAnalytics,
} from "@/components/admin/AdminOverviewPanels";
import {
  AdminAuditLogsPanel,
  AdminBookingsPanel,
  AdminUsersPanel,
} from "@/components/admin/AdminRecordsTabs";
import { AdminTripsTab } from "@/components/admin/AdminTripsTab";
import {
  fetchAdminAnalytics,
  fetchAdminAuditLogs,
  fetchAdminBookings,
  fetchAdminStations,
  fetchAdminTrains,
  fetchAdminTrips,
  fetchAdminUsers,
} from "@/lib/adminApi";
import {
  computeAdminAttentionItems,
  computeTrainOccupancyBreakdown,
} from "@/lib/adminHelpers";
import type {
  AdminAnalyticsDto,
  AdminStationDto,
  AdminTrainDto,
  AdminTripSummaryDto,
  AdminUserDto,
  AuditLogDto,
} from "@/types/admin";
import type { BookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

type AdminTabId = "TRIPS" | "STATIONS" | "TRAINS" | "BOOKINGS" | "USERS" | "AUDIT";

const ADMIN_TABS: ReadonlyArray<{ id: AdminTabId; label: string }> = [
  { id: "TRIPS", label: "Trips & Seat Ops" },
  { id: "STATIONS", label: "Stations" },
  { id: "TRAINS", label: "Trains" },
  { id: "BOOKINGS", label: "Platform Bookings" },
  { id: "USERS", label: "Users & Roles" },
  { id: "AUDIT", label: "Audit Logs" },
];

export default function AdminDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTabId>("TRIPS");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AdminAnalyticsDto | null>(null);
  const [stations, setStations] = useState<AdminStationDto[]>([]);
  const [trains, setTrains] = useState<AdminTrainDto[]>([]);
  const [trips, setTrips] = useState<AdminTripSummaryDto[]>([]);
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [users, setUsers] = useState<AdminUserDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);

  const attentionItems = useMemo(
    () => (analytics ? computeAdminAttentionItems(analytics, trips) : []),
    [analytics, trips],
  );
  const occupancyRows = useMemo(
    () => computeTrainOccupancyBreakdown(trips),
    [trips],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, sRes, tRes, trRes, bRes, uRes, lRes] = await Promise.all([
        fetchAdminAnalytics(),
        fetchAdminStations(),
        fetchAdminTrains(),
        fetchAdminTrips({ limit: 50 }),
        fetchAdminBookings({ limit: 50 }),
        fetchAdminUsers(),
        fetchAdminAuditLogs({ limit: 60 }),
      ]);

      if (!aRes.success) {
        setError(aRes.error.message);
        return;
      }
      setAnalytics(aRes.data.analytics);
      if (sRes.success) setStations(sRes.data.stations);
      if (tRes.success) setTrains(tRes.data.trains);
      if (trRes.success) setTrips(trRes.data.trips);
      if (bRes.success) setBookings(bRes.data.bookings);
      if (uRes.success) setUsers(uRes.data.users);
      if (lRes.success) setAuditLogs(lRes.data.logs);
    } catch {
      setError("Failed to load Admin operations console.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== "ADMIN") {
      setLoading(false);
      return;
    }
    void loadAll();
  }, [authLoading, user, loadAll]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {authLoading || loading ? (
          <div className="surface-card flex items-center justify-center gap-3 rounded-3xl p-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
            Loading Operations Console...
          </div>
        ) : !user || user.role !== "ADMIN" ? (
          <div className="surface-card mx-auto max-w-lg rounded-3xl p-8 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white">
              Admin Access Required
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              This operations console requires an authenticated RailExpress{" "}
              <code className="font-mono font-bold">ADMIN</code> account.
            </p>
            <Link
              href={user ? "/" : "/login"}
              className="mt-5 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
            >
              {user ? "Return Home" : "Sign In"}
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Operations Control Room
                </span>
                <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  RailExpress Admin Console
                </h1>
              </div>

              <button
                type="button"
                onClick={() => void loadAll()}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
              >
                Refresh Telemetry
              </button>
            </div>

            {error && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {/* Clickable KPI Cards */}
            {analytics && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveTab("BOOKINGS")}
                  className="surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Net Revenue</span>
                    <Banknote className="h-4 w-4 text-emerald-500" />
                  </div>
                  <p className="font-mono mt-2 text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-300">
                    {formatBDT(analytics.netRevenueBDT)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Gross {formatBDT(analytics.grossRevenueBDT)} · Refunded{" "}
                    {formatBDT(analytics.totalRefundedBDT)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("BOOKINGS")}
                  className="surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Confirmed PNRs</span>
                    <ReceiptText className="h-4 w-4 text-emerald-500" />
                  </div>
                  <p className="font-mono mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {analytics.bookingsByStatus.CONFIRMED}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    User Cancel {analytics.bookingsByStatus.CANCELLED_BY_USER} · Admin Cancel{" "}
                    {analytics.bookingsByStatus.CANCELLED_BY_ADMIN}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("TRIPS")}
                  className="surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Scheduled Occupancy</span>
                    <Activity className="h-4 w-4 text-emerald-500" />
                  </div>
                  <p className="font-mono mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {analytics.occupancyPercentage}%
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {analytics.tripsByStatus.SCHEDULED} scheduled ·{" "}
                    {analytics.tripsByStatus.CANCELLED} cancelled trips
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("TRAINS")}
                  className="surface-card rounded-2xl p-4 text-left transition hover:border-emerald-500/45"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Catalog & Live Holds</span>
                    <TrainFront className="h-4 w-4 text-emerald-500" />
                  </div>
                  <p className="font-mono mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {trains.length} Trains · {stations.length} Stations
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <MapPin className="mr-1 inline h-3 w-3" />
                    {analytics.activeHoldsCount} active 10-min seat hold(s)
                  </p>
                </button>
              </div>
            )}

            {/* Actionable Attention / Triage Strip */}
            {analytics && (
              <AdminAttentionStrip
                items={attentionItems}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}

            {/* Visual Analytics: Revenue Mix & Train Occupancy */}
            {analytics && (
              <AdminVisualAnalytics
                analytics={analytics}
                occupancyRows={occupancyRows}
                onJumpToTrips={() => setActiveTab("TRIPS")}
              />
            )}

            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-2">
              {ADMIN_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/50 dark:text-emerald-300"
                      : "border-slate-200 bg-white text-slate-600 hover:border-emerald-500/30 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Active Tab Panel */}
            {activeTab === "TRIPS" && <AdminTripsTab trips={trips} onRefresh={loadAll} />}
            {activeTab === "STATIONS" && (
              <AdminStationsPanel stations={stations} onRefresh={loadAll} />
            )}
            {activeTab === "TRAINS" && (
              <AdminTrainsPanel trains={trains} stations={stations} onRefresh={loadAll} />
            )}
            {activeTab === "BOOKINGS" && (
              <AdminBookingsPanel bookings={bookings} onRefresh={loadAll} />
            )}
            {activeTab === "USERS" && (
              <AdminUsersPanel
                users={users}
                currentAdminId={user.id}
                onRefresh={loadAll}
              />
            )}
            {activeTab === "AUDIT" && <AdminAuditLogsPanel logs={auditLogs} />}
          </div>
        )}
      </main>
    </div>
  );
}
