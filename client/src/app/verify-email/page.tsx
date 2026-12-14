"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { authClient } from "@/lib/authClient";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const { refreshUser } = useAuth();
  const toast = useToast();
  const urlToken = searchParams.get("token") ?? "";

  const [token, setToken] = useState(urlToken);
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    urlToken ? "verifying" : "idle"
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!urlToken) return;
    let active = true;

    authClient
      .verifyEmail({ query: { token: urlToken } })
      .then(async ({ error: verifyError }) => {
        if (!active) return;
        if (verifyError) {
          const msg = verifyError.message ?? "Invalid or expired verification token.";
          setStatus("error");
          setError(msg);
          toast.error("Verification failed", msg);
        } else {
          await refreshUser();
          setStatus("verified");
          toast.success("Email verified!", "Your RailExpress account is now active.");
        }
      })
      .catch(() => {
        if (!active) return;
        setStatus("error");
        setError("Unable to reach the Express API server.");
      });

    return () => {
      active = false;
    };
  }, [urlToken, refreshUser, toast]);

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token.trim()) return;
    setStatus("verifying");
    setError(null);

    try {
      const { error: verifyError } = await authClient.verifyEmail({
        query: { token: token.trim() },
      });
      if (verifyError) {
        const msg = verifyError.message ?? "Invalid or expired verification token.";
        setStatus("error");
        setError(msg);
        toast.error("Verification failed", msg);
      } else {
        await refreshUser();
        setStatus("verified");
        toast.success("Email verified!", "Your RailExpress account is now active.");
      }
    } catch {
      const msg = "Unable to reach the Express API server.";
      setStatus("error");
      setError(msg);
      toast.error("Connection error", msg);
    }
  }

  return (
    <AuthCardShell
      badge="Email Verification"
      title="Verify your email address"
      subtitle="Confirm your email token to activate sign-in and ticket booking."
    >
      {status === "verifying" ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
          Verifying your token...
        </div>
      ) : status === "verified" ? (
        <div className="space-y-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs text-emerald-900 dark:text-emerald-100">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Email Verified Successfully
          </div>
          <p className="text-slate-700 dark:text-slate-200">
            Your RailExpress account is active. You can continue to your profile or sign in.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/profile"
              className="inline-block rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-slate-950"
            >
              Go to Profile
            </Link>
            <Link
              href="/login"
              className="inline-block rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 dark:border-white/15 dark:bg-transparent dark:text-white"
            >
              Sign In
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleManualSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Verification Token
            </label>
            <input
              type="text"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste verification token from your email"
              className="rail-input"
              required
            />
          </div>

          {error && (
            <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            Verify Email
          </button>
        </form>
      )}
    </AuthCardShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-xs text-slate-500 dark:text-slate-400">
          Loading verification...
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
