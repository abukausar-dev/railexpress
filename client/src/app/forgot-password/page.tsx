"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { authClient } from "@/lib/authClient";
import { ForgotPasswordFormSchema } from "@/types/auth";

export default function ForgotPasswordPage() {
  const toast = useToast();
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
        const msg = resetReqError.message ?? "Unable to request password reset.";
        setError(msg);
        toast.error("Request failed", msg);
      } else {
        const msg =
          "If an account exists for that email, a password reset link has been sent.";
        setSentMessage(msg);
        toast.info("Reset link requested", msg);
      }
    } catch {
      const msg = "Unable to reach the Express API server.";
      setError(msg);
      toast.error("Connection error", msg);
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
        <div className="space-y-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs text-emerald-900 dark:text-emerald-100">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Reset Link Requested
          </div>
          <p className="text-slate-700 dark:text-slate-200">{sentMessage}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/reset-password"
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-slate-950"
            >
              Enter Reset Token
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 dark:border-white/15 dark:bg-transparent dark:text-white"
            >
              Back to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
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
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Send Reset Link
          </button>

          <p className="text-center text-xs text-slate-600 dark:text-slate-400">
            Remembered it?{" "}
            <Link
              href="/login"
              className="font-semibold text-emerald-600 dark:text-emerald-400"
            >
              Back to Sign In
            </Link>
          </p>
        </form>
      )}
    </AuthCardShell>
  );
}
