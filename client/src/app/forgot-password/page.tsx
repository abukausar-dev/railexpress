"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { authClient } from "@/lib/authClient";
import { ForgotPasswordFormSchema } from "@/types/auth";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = ForgotPasswordFormSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: resetReqError } = await authClient.requestPasswordReset({
        email: parsed.data.email,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetReqError) {
        setError(resetReqError.message ?? "Unable to request password reset.");
      } else {
        setSentMessage(
          "If an account exists for that email, a password reset link has been sent."
        );
      }
    } catch {
      setError("Unable to reach the Express API server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCardShell
      badge="Account Recovery"
      title="Forgot your password?"
      subtitle="Enter your email address and we'll send you a 30-minute reset link."
    >
      {sentMessage ? (
        <div className="space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-100">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Reset Link Requested
          </div>
          <p className="text-slate-200">{sentMessage}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/reset-password"
              className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
            >
              Enter Reset Token
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Back to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/15 bg-[#091017] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
              required
            />
          </div>

          {error && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Send Reset Link
          </button>

          <p className="text-center text-xs text-slate-400">
            Remembered it?{" "}
            <Link href="/login" className="font-semibold text-emerald-400">
              Back to Sign In
            </Link>
          </p>
        </form>
      )}
    </AuthCardShell>
  );
}
