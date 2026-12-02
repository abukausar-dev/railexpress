"use client";

import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { fetchApiHealth } from "@/lib/api";
import type { HealthResponse } from "@/types/api";

export function ApiStatusBadge() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchApiHealth()
      .then((res) => {
        if (!active) return;
        if (res.success) {
          setHealth(res.data);
        } else {
          setStatusError(res.error.message);
        }
      })
      .catch(() => {
        if (!active) return;
        setStatusError("Express API offline");
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/50 px-3.5 py-1.5 text-xs">
      <Activity className="h-3.5 w-3.5 text-emerald-400" />
      <span className="text-slate-300">API:</span>
      {health ? (
        <span className="font-semibold text-emerald-300">
          Online • v{health.version} ({health.environment}
          {health.database ? ` · DB: ${health.database}` : ""})
        </span>
      ) : statusError ? (
        <span className="font-semibold text-amber-300">{statusError}</span>
      ) : (
        <span className="font-semibold text-slate-400">Checking...</span>
      )}
    </div>
  );
}
