"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/ToastProvider";
import {
  AuthCardShell,
  GoogleContinueButton,
} from "@/components/auth/AuthCardShell";
import { authClient } from "@/lib/authClient";
import { getDefaultPostLoginPath, getSafeNextPath } from "@/lib/navigation";
import { LoginFormSchema } from "@/types/auth";

const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured: "Google Sign-In is not configured on the server yet.",
  unable_to_create_user: "Could not create your Google user account.",
};

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshUser } = useAuth();
  const toast = useToast();

  const oauthErrorParam = searchParams.get("error");
  const safeNextPath = getSafeNextPath(searchParams.get("next"));
  const initialError = oauthErrorParam
    ? (OAUTH_ERRORS[oauthErrorParam] ?? "Sign-in could not be completed.")
    : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResendMessage(null);
    setNeedsVerification(false);

    const parsed = LoginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your login inputs.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: signInError } = await authClient.signIn.email({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        const message = signInError.message ?? "Invalid email or password.";
        setError(message);
        toast.error("Sign in failed", message);
        if (
          signInError.status === 403 ||
          signInError.code === "EMAIL_NOT_VERIFIED" ||
          /verify/i.test(message)
        ) {
          setNeedsVerification(true);
        }
        return;
      }

      await refreshUser();
      const sessionRes = await authClient.getSession();
      const signedInRole = (
        sessionRes.data?.user as { role?: string } | undefined
      )?.role;
      toast.success("Welcome back!", "You are now signed in to RailExpress.");
      router.push(safeNextPath ?? getDefaultPostLoginPath(signedInRole));
    } catch {
      const msg = "Unable to reach the Express API server.";
      setError(msg);
      toast.error("Connection error", msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!email) return;
    setResendMessage(null);
    try {
      const { error: sendError } = await authClient.sendVerificationEmail({
        email: email.trim().toLowerCase(),
        callbackURL: `${window.location.origin}/login`,
      });
      if (sendError) {
        const msg = sendError.message ?? "Unable to resend verification email.";
        setError(msg);
        toast.error("Resend failed", msg);
      } else {
        const msg =
          "If an unverified account exists for that email, a verification link has been sent.";
        setResendMessage(msg);
        toast.info("Verification email requested", msg);
      }
    } catch {
      const msg = "Unable to resend verification email right now.";
      setError(msg);
      toast.error("Resend failed", msg);
    }
  }

  return (
    <AuthCardShell
      badge="Passenger & Admin Sign In"
      title="Welcome back to RailExpress"
      subtitle="Sign in with your verified email or continue with Google."
    >
      <div className="space-y-4">
        <GoogleContinueButton onError={(msg) => setError(msg)} />

        <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
          or email sign in
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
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

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
              >
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="rail-input"
              required
            />
          </div>

          {error && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <p>{error}</p>
              {needsVerification && (
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  className="mt-2 inline-flex items-center gap-1.5 font-semibold text-emerald-700 underline dark:text-emerald-300"
                >
                  <MailCheck className="h-3.5 w-3.5" />
                  Resend verification email
                </button>
              )}
            </div>
          )}

          {resendMessage && (
            <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              {resendMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>

        <p className="pt-2 text-center text-xs text-slate-600 dark:text-slate-400">
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-semibold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
          >
            Create one
          </Link>
        </p>
      </div>
    </AuthCardShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-xs text-slate-500 dark:text-slate-400">
          Loading sign-in...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
