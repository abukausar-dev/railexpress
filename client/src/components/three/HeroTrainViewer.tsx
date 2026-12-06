"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";
import { Box, Layers, TrainFront } from "lucide-react";

const ExpressTrainScene = dynamic(
  () => import("./ExpressTrainScene").then((mod) => mod.ExpressTrainScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#e6f0ec] text-xs font-medium text-slate-600 dark:bg-[#070c11] dark:text-slate-400">
        Initializing Three.js 3D Engine...
      </div>
    ),
  }
);

class WebGLErrorBoundary extends Component<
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

function SchematicFallback({ reason }: { reason?: string }) {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#e7f3ee] via-[#f4faf7] to-[#dcf0e7] p-6 text-center dark:from-[#071117] dark:via-[#06090c] dark:to-[#081c17]">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 shadow-sm">
        <TrainFront className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
      </div>
      <p className="font-display mt-4 text-sm font-bold text-slate-900 dark:text-white">
        RailExpress 2D Schematic View
      </p>
      <p className="mt-1 max-w-xs text-xs text-slate-600 dark:text-slate-400">
        {reason ?? "Switched to low-power 2D mode. Toggle Interactive 3D anytime."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {["Locomotive", "KA (AC Berth)", "KHA (AC Chair)", "GA (First)"].map((coach) => (
          <span
            key={coach}
            className="rounded-lg border border-emerald-600/20 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-xs dark:border-white/10 dark:bg-white/5 dark:text-emerald-300"
          >
            {coach}
          </span>
        ))}
      </div>
    </div>
  );
}

export function HeroTrainViewer() {
  const [use3D, setUse3D] = useState(true);
  const [webglReady, setWebglReady] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      setWebglReady(Boolean(gl));
    } catch {
      setWebglReady(false);
    }
  }, []);

  const show3D = use3D && webglReady !== false;

  return (
    <div className="surface-card relative h-[330px] w-full overflow-hidden rounded-3xl sm:h-[400px]">
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2 rounded-full border border-slate-900/10 bg-white/85 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-black/65 dark:text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        {show3D ? "Interactive 3D • Drag to orbit" : "2D Schematic Mode"}
      </div>

      <button
        type="button"
        onClick={() => setUse3D((prev) => !prev)}
        className="absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-slate-900/10 bg-white/90 px-3.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-md transition hover:border-emerald-500/50 hover:text-emerald-700 dark:border-white/15 dark:bg-black/65 dark:text-slate-200 dark:hover:border-emerald-400/50 dark:hover:text-emerald-300"
      >
        {show3D ? (
          <>
            <Layers className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Switch to 2D
          </>
        ) : (
          <>
            <Box className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Enable 3D
          </>
        )}
      </button>

      {show3D ? (
        <WebGLErrorBoundary
          fallback={<SchematicFallback reason="WebGL unavailable on this device." />}
        >
          <ExpressTrainScene />
        </WebGLErrorBoundary>
      ) : (
        <SchematicFallback
          reason={
            webglReady === false
              ? "WebGL is disabled in this browser; showing 2D schematic."
              : undefined
          }
        />
      )}
    </div>
  );
}
