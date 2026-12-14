"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import {
  AuthCardShell,
  GoogleContinueButton,
} from "@/components/auth/AuthCardShell";
import { authClient } from "@/lib/authClient";
import { RegisterFormSchema } from "@/types/auth";

export default function RegisterPage() {
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = RegisterFormSchema.safeParse({
      name,
      email,
      phone,
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your details.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: signUpError } = await authClient.signUp.email({
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        phone: parsed.data.phone || undefined,
        callbackURL: `${window.location.origin}/login`,
      });

      if (signUpError) {
        const msg = signUpError.message ?? "Unable to create account.";
        setError(msg);
        toast.error("Registration failed", msg);
        return;
      }

      const okMsg =
        "Account created. Please check your email and click the verification link before signing in.";
      setSuccessMessage(okMsg);
      toast.success("Account created!", "Check your email for the verification link.");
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
      badge="Create Account"
      title="Join RailExpress"
      subtitle="Register to lock seats for 10 minutes, download QR e-tickets, and manage trips."
    >
      {successMessage ? (
        <div className="space-y-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs text-emerald-900 dark:text-emerald-100">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Verification Email Sent
          </div>
          <p className="leading-relaxed text-slate-700 dark:text-slate-200">
            {successMessage}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/verify-email"
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-slate-950"
            >
              Enter Verification Token
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 dark:border-white/15 dark:bg-transparent dark:text-white"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <GoogleContinueButton onError={(msg) => setError(msg)} />

          <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
            or register with email
            <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Amina Rahman"
                className="rail-input"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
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

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phone Number <span className="text-slate-500">(optional)</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+88017XXXXXXXX"
                className="rail-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars with letters & numbers"
                className="rail-input"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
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
              Create Account
            </button>
          </form>

          <p className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
            >
              Sign in
            </Link>
          </p>
        </div>
      )}
    </AuthCardShell>
  );
}
