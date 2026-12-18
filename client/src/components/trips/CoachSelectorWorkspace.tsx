"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  Clock,
  Eye,
  Grid2x2,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
  TrainFront,
  X,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { BookingProgressBar } from "@/components/BookingProgressBar";
import { useToast } from "@/components/ToastProvider";
import type { CoachCameraPreset } from "@/components/three/CoachCutawayScene";
import { SeatGrid2D } from "@/components/trips/SeatGrid2D";
import {
  createSeatHold,
  fetchActiveHold,
  formatHoldCountdown,
  releaseSeatHold,
} from "@/lib/bookingApi";
import {
  buildLoginRedirectUrl,
  consumePendingSeatSelection,
  savePendingSeatSelection,
} from "@/lib/navigation";
import {
  fetchTripSeats,
  formatDhakaTime,
  formatDurationLabel,
} from "@/lib/searchApi";
import {
  calculateSelectionSubtotalBDT,
  toggleSeatInSelection,
  type SeatSelectionState,
} from "@/lib/seatSelection";
import { BOOKING_CUTOFF_MINUTES, MAX_SEATS_PER_BOOKING } from "@/types/api";
import type { HoldDto } from "@/types/booking";
import { SEAT_CLASS_META, formatBDT } from "@/types/railway";
import type { TripSeatDto, TripSeatMapDto } from "@/types/search";

const CoachCutawayScene = dynamic(
  () =>
    import("@/components/three/CoachCutawayScene").then(
      (mod) => mod.CoachCutawayScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#e6f0ec] text-xs font-medium text-slate-600 dark:bg-[#070c11] dark:text-slate-400">
        Loading 3D Cutaway Coach Engine...
      </div>
    ),
  }
);

class SeatMapWebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const CAMERA_PRESETS: readonly { id: CoachCameraPreset; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "aisle", label: "Aisle View" },
  { id: "top", label: "Top-Down" },
];

export function CoachSelectorWorkspace({
  data: initialData,
  initialSeatClass,
}: {
  data: TripSeatMapDto;
  initialSeatClass?: string;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<TripSeatMapDto>(initialData);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const tripDraftKey = `${initialData.trip.tripId}:${initialData.trip.fromStopIndex}:${initialData.trip.toStopIndex}`;

  const initialCoach =
    data.coaches.find((c) => c.seatClass === initialSeatClass)?.coachCode ??
    data.coaches[0]?.coachCode ??
    "";

  const [activeCoachCode, setActiveCoachCode] = useState(initialCoach);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [webglReady, setWebglReady] = useState<boolean | null>(null);
  const [cameraPreset, setCameraPreset] =
    useState<CoachCameraPreset>("overview");
  const [selection, setSelection] = useState<SeatSelectionState>({
    coachCode: null,
    seatIds: [],
  });
  const [activeHold, setActiveHold] = useState<HoldDto | null>(null);
  const [locking, setLocking] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "notice" | "error" | "ready";
    text: string;
  } | null>(null);

  const refreshSeatMap = useCallback(
    async (silent: boolean = true) => {
      if (!silent) setSyncing(true);
      try {
        const res = await fetchTripSeats(
          data.trip.tripId,
          data.trip.fromStopIndex,
          data.trip.toStopIndex,
        );
        if (!res.success) return;
        const fresh = res.data;
        setData(fresh);

        setSelection((prev) => {
          if (!prev.coachCode || prev.seatIds.length === 0) return prev;
          const coach = fresh.coaches.find(
            (c) => c.coachCode === prev.coachCode,
          );
          if (!coach) return { coachCode: null, seatIds: [] };
          const avail = new Set(
            coach.seats
              .filter((s) => s.status === "AVAILABLE")
              .map((s) => s.seatId),
          );
          const remaining = prev.seatIds.filter((id) => avail.has(id));
          if (remaining.length !== prev.seatIds.length) {
            const lost = prev.seatIds.filter((id) => !avail.has(id));
            toast.warning(
              "Seat availability changed",
              `Seat(s) ${lost.join(", ")} were just taken and removed from your selection.`,
            );
            return {
              coachCode: remaining.length > 0 ? prev.coachCode : null,
              seatIds: remaining,
            };
          }
          return prev;
        });
      } catch {
        // Non-blocking background sync
      } finally {
        if (!silent) setSyncing(false);
      }
    },
    [data.trip.tripId, data.trip.fromStopIndex, data.trip.toStopIndex, toast],
  );

  // Restore guest-selected seats after returning from /login
  useEffect(() => {
    if (!user) return;
    const draft = consumePendingSeatSelection(tripDraftKey);
    if (!draft || !draft.coachCode || draft.seatIds.length === 0) return;
    const coach = data.coaches.find((c) => c.coachCode === draft.coachCode);
    if (!coach) return;
    const avail = new Set(
      coach.seats.filter((s) => s.status === "AVAILABLE").map((s) => s.seatId),
    );
    const validSeats = draft.seatIds.filter((id) => avail.has(id));
    if (validSeats.length > 0) {
      setActiveCoachCode(draft.coachCode);
      setSelection({ coachCode: draft.coachCode, seatIds: validSeats });
      toast.info(
        "Seats restored",
        `Your selected seat(s) ${validSeats.join(", ")} are ready to lock.`,
      );
    }
  }, [user, tripDraftKey, data.coaches, toast]);

  // Smart 15s background polling (pauses when tab is hidden)
  useEffect(() => {
    if (!data.trip.bookable) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshSeatMap(true);
      }
    }, 15_000);
    return () => window.clearInterval(id);
  }, [data.trip.bookable, refreshSeatMap]);

  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      setWebglReady(Boolean(gl));
    } catch {
      setWebglReady(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setActiveHold(null);
      return;
    }
    let active = true;
    fetchActiveHold()
      .then((res) => {
        if (!active || !res.success) return;
        setActiveHold(res.data.hold);
      })
      .catch(() => {
        // Non-blocking check
      });
    return () => {
      active = false;
    };
  }, [user]);

  const activeCoach = useMemo(
    () =>
      data.coaches.find((c) => c.coachCode === activeCoachCode) ??
      data.coaches[0],
    [data.coaches, activeCoachCode]
  );

  const selectedCoach = useMemo(
    () => data.coaches.find((c) => c.coachCode === selection.coachCode) ?? null,
    [data.coaches, selection.coachCode]
  );

  const selectedSeatObjects = useMemo(() => {
    if (!selectedCoach) return [];
    const lookup = new Map(selectedCoach.seats.map((s) => [s.seatId, s]));
    return selection.seatIds
      .map((id) => lookup.get(id))
      .filter((s): s is TripSeatDto => Boolean(s));
  }, [selectedCoach, selection.seatIds]);

  const subtotalBDT = selectedCoach
    ? calculateSelectionSubtotalBDT(
        selection.seatIds.length,
        selectedCoach.fareBDT
      )
    : 0;

  function handleToggleSeat(seat: TripSeatDto) {
    const wasSelected =
      selection.coachCode === seat.coachCode &&
      selection.seatIds.includes(seat.seatId);
    const res = toggleSeatInSelection(selection, seat, data.trip.bookable);
    setSelection(res.nextState);
    if (res.error) {
      setFeedback({ type: "error", text: res.error });
      toast.warning("Seat unavailable", res.error);
    } else if (res.notice) {
      setFeedback({ type: "notice", text: res.notice });
      toast.info(`Switched to Coach ${seat.coachCode}`, res.notice);
    } else {
      setFeedback(null);
      if (wasSelected) {
        toast.info(
          `Seat ${seat.seatId} unselected`,
          `${res.nextState.seatIds.length} of ${MAX_SEATS_PER_BOOKING} seats selected.`
        );
      } else {
        toast.success(
          `Seat ${seat.seatId} selected`,
          `Coach ${seat.coachCode} · ${res.nextState.seatIds.length}/${MAX_SEATS_PER_BOOKING} seats.`
        );
      }
    }
  }

  const show3D = viewMode === "3d" && webglReady !== false;
  const searchBackHref = `/search?from=${data.trip.fromStationCode}&to=${data.trip.toStationCode}&date=${data.trip.journeyDate}`;

  if (!activeCoach) {
    return (
      <div className="surface-card rounded-3xl p-8 text-center text-sm text-slate-600 dark:text-slate-300">
        No coaches found for this trip.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <BookingProgressBar currentStep={2} />
      {/* Route & Train Header */}
      <div className="surface-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <Link
              href={searchBackHref}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Search Results
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <TrainFront className="h-3.5 w-3.5" />#{data.trip.trainNumber}
              </span>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                {data.trip.trainName}
              </h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {data.trip.fromStationName} ({data.trip.fromStationCode}) →{" "}
                {data.trip.toStationName} ({data.trip.toStationCode})
              </span>{" "}
              · {data.trip.journeyDate} ·{" "}
              <span className="font-mono">
                {formatDhakaTime(data.trip.boardingDepartureAt)} →{" "}
                {formatDhakaTime(data.trip.alightingArrivalAt)}
              </span>{" "}
              ({formatDurationLabel(data.trip.durationMinutes)} ·{" "}
              {data.trip.distanceKm} km)
            </p>
          </div>

          {!data.trip.bookable ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <Clock className="h-3.5 w-3.5" />
              Online booking closed (&lt;{BOOKING_CUTOFF_MINUTES}m cutoff)
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void refreshSeatMap(false)}
              disabled={syncing}
              title="Auto-syncs every 15s · Click to refresh now"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-300"
            >
              {syncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Live Sync · 15s
            </button>
          )}
        </div>

        {/* Coach Tabs */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {data.coaches.map((coach) => {
            const isActive = coach.coachCode === activeCoach.coachCode;
            const hasSelection = selection.coachCode === coach.coachCode;
            const meta = SEAT_CLASS_META[coach.seatClass];

            return (
              <button
                key={coach.coachCode}
                type="button"
                onClick={() => setActiveCoachCode(coach.coachCode)}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                  isActive
                    ? "border-emerald-600 bg-emerald-500/10 ring-2 ring-emerald-500/20 dark:border-emerald-400"
                    : "border-slate-200 bg-white/70 hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/[0.03]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    Coach {coach.coachCode}
                  </span>
                  <span className="font-mono text-xs font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
                    {formatBDT(coach.fareBDT)}
                  </span>
                </div>
                <span className="mt-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {meta.shortLabel}
                </span>
                <div className="mt-1.5 flex w-full items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{coach.availableSeats} free</span>
                  {hasSelection && selection.seatIds.length > 0 && (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950">
                      {selection.seatIds.length} picked
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Workspace: 3D/2D Viewport + Summary Rail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="surface-card flex flex-col overflow-hidden rounded-3xl lg:col-span-8">
          {/* Viewport Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-3 sm:px-5 dark:border-white/10">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-white/10 dark:bg-white/5">
              <button
                type="button"
                disabled={webglReady === false}
                onClick={() => setViewMode("3d")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  show3D
                    ? "bg-white text-emerald-700 shadow-xs dark:bg-emerald-500 dark:text-slate-950"
                    : "text-slate-600 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300"
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                3D Cutaway
              </button>
              <button
                type="button"
                onClick={() => setViewMode("2d")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  !show3D
                    ? "bg-white text-emerald-700 shadow-xs dark:bg-emerald-500 dark:text-slate-950"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                <Grid2x2 className="h-3.5 w-3.5" />
                2D Seat Grid
              </button>
            </div>

            {show3D && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Eye className="mr-0.5 h-3.5 w-3.5 text-slate-400" />
                {CAMERA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCameraPreset(preset.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      cameraPreset === preset.id
                        ? "border-emerald-600 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300"
                        : "border-slate-200 bg-white text-slate-600 hover:border-emerald-500/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3D / 2D Stage */}
          <div className="relative h-[440px] w-full sm:h-[520px]">
            {show3D ? (
              <SeatMapWebGLErrorBoundary
                fallback={
                  <SeatGrid2D
                    coach={activeCoach}
                    selectedSeatIds={
                      selection.coachCode === activeCoach.coachCode
                        ? selection.seatIds
                        : []
                    }
                    onToggleSeat={handleToggleSeat}
                    bookable={data.trip.bookable}
                  />
                }
              >
                <CoachCutawayScene
                  coach={activeCoach}
                  selectedSeatIds={
                    selection.coachCode === activeCoach.coachCode
                      ? selection.seatIds
                      : []
                  }
                  onToggleSeat={handleToggleSeat}
                  cameraPreset={cameraPreset}
                  bookable={data.trip.bookable}
                />
              </SeatMapWebGLErrorBoundary>
            ) : (
              <SeatGrid2D
                coach={activeCoach}
                selectedSeatIds={
                  selection.coachCode === activeCoach.coachCode
                    ? selection.seatIds
                    : []
                }
                onToggleSeat={handleToggleSeat}
                bookable={data.trip.bookable}
              />
            )}
          </div>

          {/* Color Legend Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 px-5 py-3 text-[11px] text-slate-600 dark:border-white/10 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-emerald-600/50 bg-[#e2f5ee]" />
                Available
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-emerald-500" />
                Selected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-amber-500" />
                Locked (Hold)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-slate-500" />
                Booked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-slate-800" />
                Blocked
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {activeCoach.availableSeats}/{activeCoach.totalSeats} seats free in Coach{" "}
              {activeCoach.coachCode}
            </span>
          </div>
        </div>

        {/* Sticky Booking Summary Rail */}
        <aside className="lg:col-span-4">
          <div className="surface-card sticky top-24 space-y-5 rounded-3xl p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Seat Selection Summary
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Max {MAX_SEATS_PER_BOOKING} seats · Single-class hold
                </p>
              </div>
              <span className="font-mono rounded-full bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {selection.seatIds.length} / {MAX_SEATS_PER_BOOKING}
              </span>
            </div>

            {selectedCoach && selectedSeatObjects.length > 0 ? (
              <div className="space-y-4">
                <div className="surface-subtle rounded-2xl p-3.5 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                    <span>
                      Coach {selectedCoach.coachCode} ·{" "}
                      {SEAT_CLASS_META[selectedCoach.seatClass].shortLabel}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatBDT(selectedCoach.fareBDT)} / seat
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedSeatObjects.map((seat) => (
                    <span
                      key={seat.seatId}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-200"
                    >
                      <span className="font-mono">{seat.seatId}</span>
                      {seat.isWindow && (
                        <span className="text-[10px] opacity-75">Win</span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleSeat(seat)}
                        aria-label={`Remove seat ${seat.seatId}`}
                        className="rounded p-0.5 hover:bg-emerald-600/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between border-t border-slate-200/80 pt-4 dark:border-white/10">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Estimated Subtotal
                  </span>
                  <span className="font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
                    {formatBDT(subtotalBDT)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="surface-subtle rounded-2xl p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Click any available seat in the 3D cutaway coach (or 2D grid) to
                begin your selection.
              </div>
            )}

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                  feedback.type === "error"
                    ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                }`}
              >
                {feedback.type === "error" ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {activeHold && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-bold">
                  Active Seat Hold ({formatHoldCountdown(activeHold.expiresAt).label})
                </p>
                <p className="mt-0.5 text-[11px] opacity-90">
                  Seats {activeHold.seatIds.join(", ")} on #{activeHold.trainNumber}.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Link
                    href="/checkout"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
                  >
                    Resume Checkout
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await releaseSeatHold(activeHold.holdId);
                      if (res.success) {
                        setActiveHold(null);
                        toast.info("Previous hold released", "You can now lock new seats.");
                      } else {
                        toast.error("Release failed", res.error.message);
                      }
                    }}
                    className="rounded-lg border border-amber-600/30 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-amber-500/15"
                  >
                    Release Hold
                  </button>
                </div>
              </div>
            )}

            {!user ? (
              <button
                type="button"
                onClick={() => {
                  if (selection.seatIds.length > 0) {
                    savePendingSeatSelection(tripDraftKey, selection);
                  }
                  const returnPath = `/trips/${data.trip.tripId}?fromStop=${data.trip.fromStopIndex}&toStop=${data.trip.toStopIndex}`;
                  router.push(buildLoginRedirectUrl(returnPath));
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              >
                <Lock className="h-4 w-4" />
                Sign In to Lock Seats
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  selection.seatIds.length === 0 || !data.trip.bookable || locking
                }
                onClick={async () => {
                  setLocking(true);
                  setFeedback(null);
                  try {
                    const res = await createSeatHold({
                      tripId: data.trip.tripId,
                      fromStopIndex: data.trip.fromStopIndex,
                      toStopIndex: data.trip.toStopIndex,
                      seatIds: selection.seatIds,
                    });
                    if (!res.success) {
                      setFeedback({ type: "error", text: res.error.message });
                      toast.error("Could not lock seats", res.error.message);
                      if (res.error.code === "SEAT_CONFLICT") {
                        void refreshSeatMap(false);
                      }
                      return;
                    }
                    setActiveHold(res.data.hold);
                    toast.success(
                      "Seats locked for 10 minutes!",
                      `Proceeding to checkout for ${res.data.hold.seatIds.join(", ")}.`
                    );
                    router.push("/checkout");
                  } catch {
                    const msg = "Unable to reach the RailExpress hold API.";
                    setFeedback({ type: "error", text: msg });
                    toast.error("Connection error", msg);
                  } finally {
                    setLocking(false);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              >
                {locking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {locking ? "Locking Seats..." : "Reserve Seats (10-Min Hold)"}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
