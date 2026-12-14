import {
  ArrowUpRight,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Users,
} from "lucide-react";
import { ApiStatusBadge } from "@/components/ApiStatusBadge";
import { CoachFleetShowcase } from "@/components/CoachFleetShowcase";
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
} from "@/types/api";

const POLICY_PILLARS = [
  {
    icon: Users,
    title: `Up to ${MAX_SEATS_PER_BOOKING} Seats / Booking`,
    detail: "Per-seat Name, Age, Gender, Contact & optional NID/Passport.",
  },
  {
    icon: Lock,
    title: `${SEAT_LOCK_MINUTES}-Min Atomic Lock`,
    detail: "Segment overlap locking blocks double-booked intermediate legs.",
  },
  {
    icon: Clock,
    title: `${CANCELLATION_CUTOFF_HOURS}h Cancellation Cutoff`,
    detail: "Tiered refunds (90% / 75% / 50%) with instant seat segment release.",
  },
  {
    icon: CreditCard,
    title: "Pluggable Settlement",
    detail: "Simulated checkout in MVP; SSLCommerz & Stripe ready post-MVP.",
  },
] as const;

const HERO_METRICS = [
  { label: "Intercity Stations", value: "8 Hubs" },
  { label: "Booking Horizon", value: "10 Days" },
  { label: "Atomic Seat Lock", value: `${SEAT_LOCK_MINUTES} Min` },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />

      <main className="relative overflow-hidden">
        <div className="rail-grid-bg pointer-events-none absolute inset-0 opacity-75" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(circle_at_25%_10%,rgba(16,185,129,0.14),transparent_55%),radial-gradient(circle_at_80%_20%,rgba(245,158,11,0.08),transparent_48%)]" />

        <div className="relative mx-auto max-w-7xl space-y-20 px-4 py-10 sm:px-6 lg:px-8 lg:py-16">
          {/* Hero Section */}
          <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  3D Segment Ticketing
                </span>
                <ApiStatusBadge />
              </div>

              <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.08] dark:text-white">
                Bangladesh Intercity Rail,{" "}
                <span className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent dark:from-emerald-400 dark:to-teal-300">
                  Reimagined in 3D
                </span>
              </h1>

              <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                Search multi-stop corridors in {APP_CURRENCY} ({APP_CURRENCY_SYMBOL}), inspect live
                intermediate segment availability, and pick seats directly inside a 3D cutaway coach.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href="#search"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  Search Routes
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <a
                  href="#corridors"
                  className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-xs transition hover:border-emerald-500/40 hover:text-emerald-700 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:border-emerald-400/40"
                >
                  Explore Corridors
                </a>
              </div>

              <dl className="grid grid-cols-3 gap-3 pt-2">
                {HERO_METRICS.map((metric) => (
                  <div
                    key={metric.label}
                    className="surface-card rounded-2xl px-3.5 py-3"
                  >
                    <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {metric.label}
                    </dt>
                    <dd className="font-mono mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {metric.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:col-span-7">
              <HeroTrainViewer />
            </div>
          </section>

          {/* Search Console */}
          <SearchWidget />

          {/* Featured Multi-Stop Corridors */}
          <FeaturedCorridors />

          {/* Interactive Coach Fleet Showcase */}
          <CoachFleetShowcase />

          {/* Booking Standards Ribbon */}
          <section id="policy" className="pb-6">
            <div className="surface-card overflow-hidden rounded-3xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-6 py-4 dark:border-white/10">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">
                    Booking Standards
                  </span>
                  <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Built for Concurrency, Cutoff Accuracy & Trust
                  </h2>
                </div>
                <span className="surface-subtle inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Server-validated fares & locks
                </span>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x dark:divide-white/10">
                {POLICY_PILLARS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <div key={card.title} className="p-6">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                        <Icon className="h-4 w-4" />
                      </div>
                      <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {card.detail}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 py-8 backdrop-blur-sm dark:border-white/10 dark:bg-[#06090c]/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 lg:px-8 dark:text-slate-400">
          <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
            <TrainFront className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            RailExpress Bangladesh Intercity
          </span>
          <span>
            Timezone: Asia/Dhaka (UTC+06:00) · Synthetic Schedule & Simulated Settlement (MVP)
          </span>
        </div>
      </footer>
    </div>
  );
}
