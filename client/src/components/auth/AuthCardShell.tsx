"use client";

import { useState, type ReactNode } from "react";
import { Navbar } from "@/components/Navbar";
import { authClient } from "@/lib/authClient";

interface AuthCardShellProps {
  badge: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthCardShell({
  badge,
  title,
  subtitle,
  children,
}: AuthCardShellProps) {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />
      <main className="relative flex min-h-[calc(100vh-69px)] items-center justify-center px-4 py-12">
        <div className="rail-grid-bg pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[380px] bg-[radial-gradient(circle_at_50%_15%,rgba(16,185,129,0.14),transparent_60%)]" />
        <div className="surface-card relative z-10 w-full max-w-md rounded-3xl p-6 sm:p-8">
          <span className="inline-block rounded-full border border-emerald-600/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-300">
            {badge}
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {subtitle}
          </p>
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function GoogleContinueButton({
  onError,
}: {
  onError?: (message: string) => void;
}) {
  const [redirecting, setRedirecting] = useState(false);

  async function handleGoogleSignIn() {
    setRedirecting(true);
    try {
      const callbackURL = `${window.location.origin}/profile`;
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL,
      });
      if (result.error) {
        onError?.(result.error.message ?? "Google Sign-In is unavailable.");
        setRedirecting(false);
      }
    } catch {
      onError?.("Unable to start Google Sign-In.");
      setRedirecting(false);
    }
  }

  return (
    <button
      type="button"
      disabled={redirecting}
      onClick={() => void handleGoogleSignIn()}
      className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-emerald-500/40 hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:border-emerald-400/40 dark:hover:bg-white/10"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
        />
      </svg>
      {redirecting ? "Connecting to Google..." : "Continue with Google"}
    </button>
  );
}
