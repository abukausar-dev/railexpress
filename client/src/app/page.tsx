import {
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";
import { ApiStatusBadge } from "@/components/ApiStatusBadge";
import { FeaturedCorridors } from "@/components/FeaturedCorridors";
import { Navbar } from "@/components/Navbar";
import { SearchWidget } from "@/components/SearchWidget";
import { HeroTrainViewer } from "@/components/three/HeroTrainViewer";
import {
  APP_CURRENCY,
  APP_CURRENCY_SYMBOL,
  CANCELLATION_CUTOFF_HOURS,
  MAX_SEATS_PER_BOOKING,
  SEAT_LOCK_MINUTES,
  SeatClassSchema,
} from "@/types/api";
import { SEAT_CLASS_META, formatBDT } from "@/types/railway";

const POLICY_CARDS = [
  {
    icon: Users,
    title: `Up to ${MAX_SEATS_PER_BOOKING} Seats / Booking`,
    detail: "Capture passenger Name, Age, Gender, Contact & optional NID/Passport per seat.",
  },
  {
    icon: Lock,
    title: `${SEAT_LOCK_MINUTES}-Minute Atomic Seat Hold`,
    detail: "Segment overlap locking prevents double-booking across intermediate stops.",
  },
  {
    icon: Clock,
    title: `${CANCELLATION_CUTOFF_HOURS}h Cancellation Cutoff`,
    detail: "90% refund (48h+), 75% (24–48h), 50% (2–24h), with instant seat release.",
  },
  {
    icon: CreditCard,
    title: "Pluggable Payment Adapter",
    detail: "Simulated checkout now; Stripe & SSLCommerz ready behind a unified gateway interface.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#06090c] text-[#f4f7f6]">
      <Navbar />

      <main className="relative overflow-hidden">
        <div className="rail-grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(circle_at_50%_15%,rgba(16,185,129,0.18),transparent_60%)]" />

        <div className="relative mx-auto max-w-7xl space-y-16 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          {/* Hero Section */}
          <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Phase 2 • 3D Hero & Design System
                </span>
                <ApiStatusBadge />
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
                Next-Gen Intercity Railway Ticketing in{" "}
                <span className="text-emerald-400">3D</span>
              </h1>

              <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                Book Bangladesh intercity routes in {APP_CURRENCY} ({APP_CURRENCY_SYMBOL}) with
                multi-stop intermediate segment availability, interactive Three.js coach previews,
                and atomic 10-minute seat holds.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href="#search"
                  className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  Search Routes
                </a>
                <a
                  href="#corridors"
                  className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:border-emerald-400/40"
                >
                  Explore Corridors
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              <HeroTrainViewer />
            </div>
          </section>

          {/* Search Shell */}
          <SearchWidget />

          {/* Featured Multi-Stop Corridors */}
          <FeaturedCorridors />

          {/* Coach Classes */}
          <section id="classes" className="space-y-6">
            <div>
              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
                Coach Fleet
              </span>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                Supported Seat Classes ({APP_CURRENCY})
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SeatClassSchema.options.map((sc) => {
                const meta = SEAT_CLASS_META[sc];
                return (
                  <div
                    key={sc}
                    className="glass-panel rounded-2xl p-5 transition hover:border-emerald-400/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white">{meta.shortLabel}</span>
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                        ~{formatBDT(meta.perKmRateBDT * 100)} / 100km
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-emerald-400/90">{meta.label}</p>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                      {meta.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Rules & Industry Standards */}
          <section id="policy" className="space-y-6 pb-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
                  Booking Standards
                </span>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                  Built for Real-World Concurrency & Reliability
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Server-validated fares & atomic locks
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {POLICY_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="glass-panel rounded-2xl p-5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-white">{card.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {card.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
