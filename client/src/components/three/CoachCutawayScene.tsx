"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, RoundedBox } from "@react-three/drei";
import { Vector3 } from "three";
import { useTheme } from "@/components/ThemeProvider";
import { SEAT_CLASS_META, formatBDT } from "@/types/railway";
import type {
  ComputedSeatStatus,
  TripCoachDto,
  TripSeatDto,
} from "@/types/search";

export type CoachCameraPreset = "overview" | "aisle" | "top";

interface CoachCutawaySceneProps {
  coach: TripCoachDto;
  selectedSeatIds: string[];
  onToggleSeat: (seat: TripSeatDto) => void;
  cameraPreset: CoachCameraPreset;
  bookable: boolean;
}

const SEAT_STATUS_COLORS: Record<
  ComputedSeatStatus | "SELECTED",
  { cushion: string; frame: string; emissive: string; intensity: number }
> = {
  AVAILABLE: {
    cushion: "#e2f5ee",
    frame: "#059669",
    emissive: "#10b981",
    intensity: 0.14,
  },
  SELECTED: {
    cushion: "#10b981",
    frame: "#047857",
    emissive: "#34d399",
    intensity: 0.55,
  },
  LOCKED: {
    cushion: "#f59e0b",
    frame: "#b45309",
    emissive: "#f59e0b",
    intensity: 0.25,
  },
  BOOKED: {
    cushion: "#64748b",
    frame: "#334155",
    emissive: "#000000",
    intensity: 0,
  },
  BLOCKED: {
    cushion: "#1e293b",
    frame: "#0f172a",
    emissive: "#000000",
    intensity: 0,
  },
};

function getColX(col: number, cols: number): number {
  if (cols === 4) {
    const offsets = [-1.18, -0.58, 0.58, 1.18];
    return offsets[col] ?? 0;
  }
  const span = (cols - 1) * 0.72;
  return col * 0.72 - span / 2;
}

function getRowZ(row: number, rows: number, rowSpacing: number): number {
  return (row - (rows - 1) / 2) * rowSpacing;
}

function getCameraTargetForPreset(
  preset: CoachCameraPreset,
  coachLength: number
): { position: [number, number, number]; target: [number, number, number] } {
  switch (preset) {
    case "aisle":
      return {
        position: [0, 1.95, coachLength / 2 + 2.8],
        target: [0, 0.65, -coachLength * 0.25],
      };
    case "top":
      return {
        position: [0, Math.max(9.2, coachLength * 0.88), 0.05],
        target: [0, 0, 0],
      };
    case "overview":
    default:
      return {
        position: [5.6, 5.2, Math.max(6.8, coachLength * 0.58)],
        target: [0, 0.4, 0],
      };
  }
}

function CameraPresetRig({
  preset,
  coachLength,
}: {
  preset: CoachCameraPreset;
  coachLength: number;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animatingRef = useRef(true);
  const goalPos = useMemo(() => new Vector3(), []);
  const goalTarget = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const coords = getCameraTargetForPreset(preset, coachLength);
    goalPos.set(...coords.position);
    goalTarget.set(...coords.target);
    animatingRef.current = true;
  }, [preset, coachLength, goalPos, goalTarget]);

  useFrame((_, delta) => {
    if (!animatingRef.current) return;
    const step = Math.min(1, delta * 5.2);
    camera.position.lerp(goalPos, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(goalTarget, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(goalPos) < 0.05) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan
      minDistance={3.2}
      maxDistance={18}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2.12}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

function SeatMesh({
  seat,
  position,
  selected,
  hovered,
  isBerth,
  bookable,
  onHover,
  onSelect,
}: {
  seat: TripSeatDto;
  position: [number, number, number];
  selected: boolean;
  hovered: boolean;
  isBerth: boolean;
  bookable: boolean;
  onHover: (seat: TripSeatDto | null) => void;
  onSelect: (seat: TripSeatDto) => void;
}) {
  const visualState = selected ? "SELECTED" : seat.status;
  const palette = SEAT_STATUS_COLORS[visualState];
  const interactive = bookable && seat.status === "AVAILABLE";

  const width = isBerth ? 0.58 : 0.48;
  const depth = isBerth ? 0.86 : 0.48;
  const liftY = hovered && interactive ? 0.06 : 0;

  return (
    <group
      position={[position[0], position[1] + liftY, position[2]]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(seat);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        onHover(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(seat);
      }}
    >
      {/* Seat Cushion */}
      <RoundedBox args={[width, 0.16, depth]} radius={0.04} position={[0, 0.22, 0]} castShadow>
        <meshStandardMaterial
          color={palette.cushion}
          roughness={0.42}
          metalness={0.08}
          emissive={palette.emissive}
          emissiveIntensity={hovered && interactive ? 0.45 : palette.intensity}
        />
      </RoundedBox>

      {/* Contoured Backrest (facing forward toward -Z) */}
      <RoundedBox
        args={[width, isBerth ? 0.44 : 0.56, 0.12]}
        radius={0.03}
        position={[0, isBerth ? 0.46 : 0.52, depth / 2 - 0.05]}
        rotation={[0.14, 0, 0]}
        castShadow
      >
        <meshStandardMaterial
          color={palette.frame}
          roughness={0.38}
          metalness={0.18}
          emissive={palette.emissive}
          emissiveIntensity={hovered && interactive ? 0.3 : palette.intensity * 0.6}
        />
      </RoundedBox>

      {/* Headrest / Pillow Accent */}
      <RoundedBox
        args={[width * 0.72, 0.14, 0.11]}
        radius={0.03}
        position={[0, isBerth ? 0.34 : 0.82, isBerth ? depth / 2 - 0.16 : depth / 2 - 0.09]}
      >
        <meshStandardMaterial
          color={selected ? "#d1fae5" : "#f8fafc"}
          roughness={0.5}
        />
      </RoundedBox>

      {/* Pedestal Base */}
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[0.14, 0.18, 0.14, 12]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.35} />
      </mesh>
    </group>
  );
}

function CoachCutawayModel({
  coach,
  selectedSeatIds,
  hoveredSeatId,
  bookable,
  isDark,
  onHoverSeat,
  onSelectSeat,
}: {
  coach: TripCoachDto;
  selectedSeatIds: string[];
  hoveredSeatId: string | null;
  bookable: boolean;
  isDark: boolean;
  onHoverSeat: (seat: TripSeatDto | null) => void;
  onSelectSeat: (seat: TripSeatDto) => void;
}) {
  const isBerth = coach.seatClass === "AC_BERTH";
  const rowSpacing = isBerth ? 1.28 : 0.96;
  const coachLength = Math.max(7.2, coach.rows * rowSpacing + 1.4);
  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);

  const floorColor = isDark ? "#0f1722" : "#dbe6e1";
  const aisleColor = isDark ? "#172434" : "#c5d8d0";
  const hullColor = isDark ? "#132a25" : "#0f513f";
  const windowPositions = useMemo(
    () =>
      Array.from({ length: Math.max(4, Math.floor(coach.rows / 2)) }, (_, idx) => {
        const usable = coachLength - 1.6;
        const step = usable / Math.max(1, Math.floor(coach.rows / 2) - 1);
        return -usable / 2 + idx * step;
      }),
    [coach.rows, coachLength]
  );

  return (
    <group>
      {/* Studio Ground Plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.14, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial
          color={isDark ? "#070c11" : "#e3ede9"}
          roughness={0.95}
        />
      </mesh>

      {/* Cutaway Coach Deck */}
      <RoundedBox
        args={[3.45, 0.18, coachLength]}
        radius={0.05}
        position={[0, -0.04, 0]}
        receiveShadow
      >
        <meshStandardMaterial color={floorColor} roughness={0.75} metalness={0.15} />
      </RoundedBox>

      {/* Central Walk-in Aisle Carpet */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <boxGeometry args={[0.64, 0.02, coachLength - 0.5]} />
        <meshStandardMaterial color={aisleColor} roughness={0.85} />
      </mesh>

      {/* Subtle Emerald LED Aisle Guide Strips */}
      <mesh position={[-0.34, 0.075, 0]}>
        <boxGeometry args={[0.025, 0.015, coachLength - 0.6]} />
        <meshStandardMaterial
          color="#10b981"
          emissive="#10b981"
          emissiveIntensity={isDark ? 1.4 : 0.7}
        />
      </mesh>
      <mesh position={[0.34, 0.075, 0]}>
        <boxGeometry args={[0.025, 0.015, coachLength - 0.6]} />
        <meshStandardMaterial
          color="#10b981"
          emissive="#10b981"
          emissiveIntensity={isDark ? 1.4 : 0.7}
        />
      </mesh>

      {/* Cutaway Lower Side Hull Walls */}
      <RoundedBox
        args={[0.1, 0.56, coachLength]}
        radius={0.02}
        position={[-1.72, 0.28, 0]}
        castShadow
      >
        <meshStandardMaterial color={hullColor} metalness={0.4} roughness={0.35} />
      </RoundedBox>
      <RoundedBox
        args={[0.1, 0.56, coachLength]}
        radius={0.02}
        position={[1.72, 0.28, 0]}
        castShadow
      >
        <meshStandardMaterial color={hullColor} metalness={0.4} roughness={0.35} />
      </RoundedBox>

      {/* Panoramic Cutaway Glass Window Ribbons */}
      {windowPositions.map((z) => (
        <group key={z}>
          <mesh position={[-1.72, 0.72, z]}>
            <boxGeometry args={[0.05, 0.36, 0.92]} />
            <meshStandardMaterial
              color="#7dd3fc"
              transparent
              opacity={0.32}
              metalness={0.2}
              roughness={0.1}
            />
          </mesh>
          <mesh position={[1.72, 0.72, z]}>
            <boxGeometry args={[0.05, 0.36, 0.92]} />
            <meshStandardMaterial
              color="#7dd3fc"
              transparent
              opacity={0.32}
              metalness={0.2}
              roughness={0.1}
            />
          </mesh>
        </group>
      ))}

      {/* Front & Rear Bulkheads + Directional Gold Nose Marker (-Z = Front) */}
      <RoundedBox
        args={[3.45, 0.95, 0.14]}
        radius={0.04}
        position={[0, 0.48, -coachLength / 2 + 0.06]}
        castShadow
      >
        <meshStandardMaterial color={hullColor} metalness={0.35} roughness={0.4} />
      </RoundedBox>
      <mesh position={[0, 0.85, -coachLength / 2 + 0.15]}>
        <boxGeometry args={[1.4, 0.12, 0.04]} />
        <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.4} />
      </mesh>

      <RoundedBox
        args={[3.45, 0.7, 0.14]}
        radius={0.04}
        position={[0, 0.35, coachLength / 2 - 0.06]}
        castShadow
      >
        <meshStandardMaterial color={hullColor} metalness={0.35} roughness={0.4} />
      </RoundedBox>

      {/* Interactive Coach Seats */}
      {coach.seats.map((seat) => {
        const x = getColX(seat.col, coach.cols);
        const z = getRowZ(seat.row, coach.rows, rowSpacing);
        return (
          <SeatMesh
            key={seat.seatId}
            seat={seat}
            position={[x, 0, z]}
            selected={selectedSet.has(seat.seatId)}
            hovered={hoveredSeatId === seat.seatId}
            isBerth={isBerth}
            bookable={bookable}
            onHover={onHoverSeat}
            onSelect={onSelectSeat}
          />
        );
      })}
    </group>
  );
}

export function CoachCutawayScene({
  coach,
  selectedSeatIds,
  onToggleSeat,
  cameraPreset,
  bookable,
}: CoachCutawaySceneProps) {
  const { theme, mounted } = useTheme();
  const isDark = mounted ? theme === "dark" : false;
  const stageColor = isDark ? "#070c11" : "#e6f0ec";

  const [hoveredSeat, setHoveredSeat] = useState<TripSeatDto | null>(null);

  const rowSpacing = coach.seatClass === "AC_BERTH" ? 1.28 : 0.96;
  const coachLength = Math.max(7.2, coach.rows * rowSpacing + 1.4);

  useEffect(() => {
    const canHoverClick =
      Boolean(hoveredSeat) &&
      bookable &&
      hoveredSeat?.status === "AVAILABLE";
    document.body.style.cursor = canHoverClick ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hoveredSeat, bookable]);

  const hoveredSelected = hoveredSeat
    ? selectedSeatIds.includes(hoveredSeat.seatId)
    : false;

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [5.6, 5.2, 8.2], fov: 42 }}
        className="h-full w-full"
      >
        <color attach="background" args={[stageColor]} />
        <fog attach="fog" args={[stageColor, 14, 34]} />

        <ambientLight intensity={isDark ? 0.72 : 1.05} />
        <directionalLight
          position={[7, 11, 6]}
          intensity={isDark ? 1.7 : 1.95}
          color="#f8fafc"
          castShadow
        />
        <directionalLight
          position={[-6, 5, -5]}
          intensity={isDark ? 0.75 : 0.85}
          color="#10b981"
        />

        <CoachCutawayModel
          coach={coach}
          selectedSeatIds={selectedSeatIds}
          hoveredSeatId={hoveredSeat?.seatId ?? null}
          bookable={bookable}
          isDark={isDark}
          onHoverSeat={setHoveredSeat}
          onSelectSeat={onToggleSeat}
        />

        <CameraPresetRig preset={cameraPreset} coachLength={coachLength} />
      </Canvas>

      {/* Floating Seat Inspection HUD */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-10 max-w-xs rounded-2xl border border-slate-900/10 bg-white/90 px-3.5 py-2.5 text-xs shadow-md backdrop-blur-md dark:border-white/15 dark:bg-[#0b1219]/90">
        {hoveredSeat ? (
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {hoveredSeat.seatId}
              </span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                {hoveredSelected ? "SELECTED" : hoveredSeat.status}
              </span>
              {hoveredSeat.isWindow && (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  Window
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {SEAT_CLASS_META[coach.seatClass].shortLabel} · Row {hoveredSeat.row + 1} ·{" "}
              <span className="font-mono font-semibold">{formatBDT(coach.fareBDT)}</span>
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Hover or click any seat in 3D • Drag to orbit, scroll to zoom
          </p>
        )}
      </div>
    </div>
  );
}
