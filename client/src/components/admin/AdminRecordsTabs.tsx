"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { formatDhakaDateLabel } from "@/lib/bookingsHelpers";
import { formatDhakaTime } from "@/lib/searchApi";
import type { AuditLogDto } from "@/types/admin";
import type { BookingDto } from "@/types/booking";
import { formatBDT } from "@/types/railway";

export function AdminBookingsPanel({ bookings }: { bookings: BookingDto[] }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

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
                    <Link
                      href={`/bookings/${encodeURIComponent(b.pnr)}`}
                      className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Inspect →
                    </Link>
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
  );
}
