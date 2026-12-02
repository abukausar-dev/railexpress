"use client";

import { useState } from "react";
import { Menu, ShieldCheck, Ticket, TrainFront, X } from "lucide-react";
import { CLIENT_ENV } from "@/lib/api";

const NAV_LINKS = [
  { href: "#search", label: "Search Trains" },
  { href: "#corridors", label: "Multi-Stop Routes" },
  { href: "#classes", label: "Coach Classes" },
  { href: "#policy", label: "Rules & Policy" },
] as const;

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#06090c]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
        <a href="#" className="flex items-center gap-2.5 text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/30">
            <TrainFront className="h-5 w-5 text-emerald-400" />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight">
              {CLIENT_ENV.appName}
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-emerald-400">
              Bangladesh Intercity
            </span>
          </div>
        </a>

        <nav className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-slate-300 transition-colors hover:text-emerald-300"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <span
            title="Available in Phase 6"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300"
          >
            <Ticket className="h-3.5 w-3.5 text-emerald-400" />
            PNR Lookup
          </span>
          <span
            title="Auth & Admin arrive in Phases 4–7"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Phase 2 Shell
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/5 p-2 text-slate-200 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#080d12] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-3">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-200 hover:bg-white/5 hover:text-emerald-300"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
