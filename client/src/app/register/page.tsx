"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import {
  AuthCardShell,
  GoogleContinueButton,
} from "@/components/auth/AuthCardShell";
import { authClient } from "@/lib/authClient";
import { RegisterFormSchema } from "@/types/auth";

export default function RegisterPage() {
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
        setError(signUpError.message ?? "Unable to create account.");
        return;
      }

      setSuccessMessage(
        "Account created. Please check your email and click the verification link before signing in."
      );
    } catch {
      setError("Unable to reach the Express API server.");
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
        <div className="space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-100">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            Verification Email Sent
          </div>
          <p className="leading-relaxed text-slate-200">{successMessage}</p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/verify-email"
              className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
            >
              Enter Verification Token
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <GoogleContinueButton onError={(msg) => setError(msg)} />

          <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-500">
            <span className="h-px flex-1 bg-white/10" />
            or register with email
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Amina Rahman"
                className="w-full rounded-xl border border-white/15 bg-[#091017] px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-400"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/15 bg-[#091017] px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-400"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Phone Number <span className="text-slate-500">(optional)</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+88017XXXXXXXX"
                className="w-full rounded-xl border border-white/15 bg-[#091017] px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars with letters & numbers"
                className="w-full rounded-xl border border-white/15 bg-[#091017] px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-400"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-white/15 bg-[#091017] px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-400"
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
              Create Account
            </button>
          </form>

          <p className="pt-1 text-center text-xs text-slate-400">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Sign in
            </Link>
          </p>
        </div>
      )}
    </AuthCardShell>
  );
}
