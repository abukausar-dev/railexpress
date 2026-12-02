"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";
import { Box, Layers, TrainFront } from "lucide-react";

const ExpressTrainScene = dynamic(
  () => import("./ExpressTrainScene").then((mod) => mod.ExpressTrainScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#070c11] text-xs font-medium text-slate-400">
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
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#071117] via-[#06090c] to-[#081c17] p-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/10">
        <TrainFront className="h-8 w-8 text-emerald-400" />
      </div>
      <p className="mt-4 text-sm font-semibold text-white">
        RailExpress 2D Schematic View
      </p>
      <p className="mt-1 max-w-xs text-xs text-slate-400">
        {reason ?? "Switched to low-power 2D mode. Toggle Interactive 3D anytime."}
      </p>
      <div className="mt-6 flex items-center gap-2">
        {["Locomotive", "KA (AC Berth)", "KHA (AC Chair)", "GA (Shovan)"].map((coach) => (
          <span
            key={coach}
            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-emerald-300"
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
    <div className="relative h-[320px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#070c11] shadow-2xl sm:h-[380px]">
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1 text-[11px] font-medium text-emerald-300 backdrop-blur-md">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        {show3D ? "Interactive Three.js • Drag to orbit" : "2D Schematic Mode"}
      </div>

      <button
        type="button"
        onClick={() => setUse3D((prev) => !prev)}
        className="absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-md transition hover:border-emerald-400/50 hover:text-emerald-300"
      >
        {show3D ? (
          <>
            <Layers className="h-3.5 w-3.5 text-emerald-400" />
            Switch to 2D
          </>
        ) : (
          <>
            <Box className="h-3.5 w-3.5 text-emerald-400" />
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
