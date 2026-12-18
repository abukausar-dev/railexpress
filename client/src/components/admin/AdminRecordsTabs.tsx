"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Loader2,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import {
  cancelAdminBookingByPnr,
  updateAdminUserRole,
} from "@/lib/adminApi";
import {
  buildAuditLogsCsv,
  buildBookingsCsv,
  downloadCsvFile,
} from "@/lib/adminHelpers";
import { formatDhakaDateLabel } from "@/lib/bookingsHelpers";
import { formatDhakaTime } from "@/lib/searchApi";
import type { AdminUserDto, AuditLogDto } from "@/types/admin";
import type { BookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

export function AdminBookingsPanel({
  bookings,
  onRefresh,
}: {
  bookings: BookingDto[];
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [cancellingPnr, setCancellingPnr] = useState<string | null>(null);

  async function handleAdminCancel(pnr: string) {
    setCancellingPnr(pnr);
    try {
      const res = await cancelAdminBookingByPnr(pnr, "Admin override cancellation");
      if (!res.success) {
        toast.error("Admin cancel failed", res.error.message);
        return;
      }
      toast.success(
        `PNR ${pnr} cancelled`,
        `100% refund of ${formatBDT(res.data.refundAmountBDT)} processed & seats released.`,
      );
      await onRefresh();
    } catch {
      toast.error("Network error", "Unable to cancel PNR.");
    } finally {
      setCancellingPnr(null);
    }
  }

  const filtered = bookings.filter((b) => {
    if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        b.pnr.toLowerCase().includes(q) ||
        b.trainName.toLowerCase().includes(q) ||
        b.trainNumber.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by PNR or train..."
            className="rail-input w-full rounded-xl py-2 pr-3 pl-9 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rail-input rounded-xl px-3 py-2 text-xs"
        >
          <option value="ALL">All Statuses</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="CANCELLED_BY_USER">Cancelled by User</option>
          <option value="CANCELLED_BY_ADMIN">Cancelled by Admin</option>
        </select>
        <button
          type="button"
          onClick={() =>
            downloadCsvFile(
              `railexpress-bookings-${new Date().toISOString().slice(0, 10)}.csv`,
              buildBookingsCsv(filtered),
            )
          }
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-700 disabled:opacity-45 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV ({filtered.length})
        </button>
      </div>

      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">PNR</th>
                <th className="px-4 py-3">Train & Leg</th>
                <th className="px-4 py-3">Seats</th>
                <th className="px-4 py-3">Fare / Refund</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ticket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {filtered.map((b) => (
                <tr key={b.pnr}>
                  <td className="font-mono px-4 py-3 font-bold text-slate-900 dark:text-white">
                    {b.pnr}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      #{b.trainNumber} {b.trainName}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {b.fromStationCode} → {b.toStationCode} ·{" "}
                      {formatDhakaDateLabel(b.boardingDepartureAt)}
                    </span>
                  </td>
                  <td className="font-mono px-4 py-3">{b.seatIds.join(", ")}</td>
                  <td className="font-mono px-4 py-3 tabular-nums">
                    <span className="font-bold text-emerald-600 dark:text-emerald-300">
                      {formatBDT(b.totalAmountBDT)}
                    </span>
                    {b.refundAmountBDT > 0 && (
                      <span className="block text-[11px] text-amber-700 dark:text-amber-300">
                        Refunded {formatBDT(b.refundAmountBDT)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        b.status === "CONFIRMED"
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/bookings/${encodeURIComponent(b.pnr)}`}
                        className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        Inspect →
                      </Link>
                      {b.status === "CONFIRMED" && (
                        <button
                          type="button"
                          onClick={() => void handleAdminCancel(b.pnr)}
                          disabled={cancellingPnr === b.pnr}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:border-rose-400/30 dark:text-rose-300"
                        >
                          {cancellingPnr === b.pnr ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          Cancel
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminAuditLogsPanel({ logs }: { logs: AuditLogDto[] }) {
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() =>
            downloadCsvFile(
              `railexpress-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
              buildAuditLogsCsv(logs),
            )
          }
          disabled={logs.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-700 disabled:opacity-45 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" />
          Export Audit CSV ({logs.length})
        </button>
      </div>

      <div className="surface-card overflow-hidden rounded-3xl">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3">Time (BST)</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="font-mono px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                  {formatDhakaDateLabel(log.createdAt)} {formatDhakaTime(log.createdAt)}
                </td>
                <td className="px-4 py-3">
                  <span className="font-mono rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800 dark:bg-white/10 dark:text-slate-200">
                    {log.action}
                  </span>
                </td>
                <td className="px-4 py-3 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {log.actorRole}
                </td>
                <td className="font-mono px-4 py-3 text-[11px] text-slate-700 dark:text-slate-300">
                  {log.resourceType}:{log.resourceId}
                </td>
                <td className="font-mono max-w-xs truncate px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                  {log.metadata ? JSON.stringify(log.metadata) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
    </div>
  );
}

export function AdminUsersPanel({
  users,
  currentAdminId,
  onRefresh,
}: {
  users: AdminUserDto[];
  currentAdminId: string;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filtered = users.filter((u) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  async function handleToggleRole(target: AdminUserDto) {
    const nextRole = target.role === "ADMIN" ? "USER" : "ADMIN";
    setUpdatingId(target.id);
    try {
      const res = await updateAdminUserRole(target.id, nextRole);
      if (!res.success) {
        toast.error("Role update failed", res.error.message);
        return;
      }
      toast.success(
        `Role updated for ${target.email}`,
        `User is now ${nextRole}.`,
      );
      await onRefresh();
    } catch {
      toast.error("Network error", "Unable to update user role.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search users by name, email, or role..."
            className="rail-input w-full rounded-xl py-2 pr-3 pl-9 text-xs"
          />
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {filtered.length} account(s)
        </span>
      </div>

      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Verified</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
              {filtered.map((u) => {
                const isSelf = u.id === currentAdminId;
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {u.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {u.email}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {u.emailVerified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          Unverified
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                          u.role === "ADMIN"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200"
                        }`}
                      >
                        {u.role === "ADMIN" && (
                          <ShieldCheck className="h-3 w-3" />
                        )}
                        {u.role}
                      </span>
                    </td>
                    <td className="font-mono px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDhakaDateLabel(u.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={isSelf || updatingId === u.id}
                        onClick={() => void handleToggleRole(u)}
                        className="rounded-xl border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/15 dark:text-slate-200"
                      >
                        {isSelf
                          ? "Current Admin"
                          : updatingId === u.id
                            ? "Saving..."
                            : u.role === "ADMIN"
                              ? "Demote to USER"
                              : "Promote to ADMIN"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
