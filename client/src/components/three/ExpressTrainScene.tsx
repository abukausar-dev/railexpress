"use client";

import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, RoundedBox, Sparkles } from "@react-three/drei";
import type { Group } from "three";
import { useTheme } from "@/components/ThemeProvider";

const SLEEPER_POSITIONS = Array.from({ length: 24 }, (_, idx) => -11.5 + idx * 1.0);
const WINDOW_OFFSETS = [-1.5, -0.75, 0, 0.75, 1.5];
const WHEEL_OFFSETS = [-1.7, -0.9, 0.9, 1.7];

function BogieWheel({ position }: { position: [number, number, number] }) {
  return (
    <mesh position={position} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <cylinderGeometry args={[0.2, 0.2, 0.12, 20]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
    </mesh>
  );
}

function ExpressTrainModel({ isDark }: { isDark: boolean }) {
  const trainGroupRef = useRef<Group>(null);
  const trackPulseRef = useRef<Group>(null);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (trainGroupRef.current) {
      trainGroupRef.current.position.y = 0.02 + Math.sin(t * 2.4) * 0.015;
    }
    if (trackPulseRef.current) {
      trackPulseRef.current.position.x = ((t * 2.5) % 2) - 1;
    }
  });

  return (
    <group>
      {/* Track Bed & Ballast */}
      <mesh position={[0, -0.28, 0]} receiveShadow>
        <boxGeometry args={[28, 0.16, 3.2]} />
        <meshStandardMaterial color={isDark ? "#0b1218" : "#c7d6cf"} roughness={0.92} />
      </mesh>

      {/* Railway Sleepers */}
      <group ref={trackPulseRef}>
        {SLEEPER_POSITIONS.map((x) => (
          <mesh key={x} position={[x, -0.17, 0]} receiveShadow>
            <boxGeometry args={[0.24, 0.08, 1.9]} />
            <meshStandardMaterial color={isDark ? "#1e293b" : "#64748b"} roughness={0.85} />
          </mesh>
        ))}
      </group>

      {/* Steel Rails */}
      <mesh position={[0, -0.1, 0.56]}>
        <boxGeometry args={[28, 0.07, 0.08]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, -0.1, -0.56]}>
        <boxGeometry args={[28, 0.07, 0.08]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Subtle Emerald Guide Strips */}
      <mesh position={[0, -0.19, 0.92]}>
        <boxGeometry args={[28, 0.02, 0.03]} />
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.6} />
      </mesh>
      <mesh position={[0, -0.19, -0.92]}>
        <boxGeometry args={[28, 0.02, 0.03]} />
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.6} />
      </mesh>

      {/* Train Assembly */}
      <group ref={trainGroupRef} position={[0.4, 0, 0]}>
        {/* Lead Express Locomotive */}
        <group position={[1.95, 0, 0]}>
          {/* Chassis */}
          <RoundedBox args={[4.6, 0.24, 1.32]} radius={0.06} position={[0, 0.22, 0]} castShadow>
            <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.35} />
          </RoundedBox>

          {/* Main Obsidian-Emerald Body */}
          <RoundedBox args={[4.4, 1.05, 1.28]} radius={0.14} position={[-0.1, 0.84, 0]} castShadow>
            <meshStandardMaterial color="#0d2622" metalness={0.55} roughness={0.25} />
          </RoundedBox>

          {/* Aerodynamic Nose */}
          <mesh position={[2.18, 0.72, 0]} rotation={[0, 0, -0.28]} castShadow>
            <boxGeometry args={[0.92, 0.9, 1.24]} />
            <meshStandardMaterial color="#065f46" metalness={0.6} roughness={0.22} />
          </mesh>

          {/* Gold Express Livery Stripe */}
          <mesh position={[0.05, 0.68, 0.65]}>
            <boxGeometry args={[4.3, 0.09, 0.02]} />
            <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.45} />
          </mesh>
          <mesh position={[0.05, 0.68, -0.65]}>
            <boxGeometry args={[4.3, 0.09, 0.02]} />
            <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.45} />
          </mesh>

          {/* Cockpit Windshield */}
          <mesh position={[2.24, 1.04, 0]} rotation={[0, 0, -0.32]}>
            <boxGeometry args={[0.5, 0.36, 1.02]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0ea5e9"
              emissiveIntensity={0.55}
              metalness={0.9}
              roughness={0.1}
            />
          </mesh>

          {/* Dual Headlights */}
          <mesh position={[2.58, 0.56, 0.36]}>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={3.2} />
          </mesh>
          <mesh position={[2.58, 0.56, -0.36]}>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={3.2} />
          </mesh>
          <pointLight position={[3.2, 0.6, 0]} intensity={3.5} distance={7} color="#fef08a" />

          {/* Side Locomotive Windows */}
          {[-1.2, -0.3, 0.6].map((wx) => (
            <group key={wx}>
              <mesh position={[wx, 1.02, 0.65]}>
                <boxGeometry args={[0.56, 0.28, 0.02]} />
                <meshStandardMaterial color="#a7f3d0" emissive="#34d399" emissiveIntensity={0.75} />
              </mesh>
              <mesh position={[wx, 1.02, -0.65]}>
                <boxGeometry args={[0.56, 0.28, 0.02]} />
                <meshStandardMaterial color="#a7f3d0" emissive="#34d399" emissiveIntensity={0.75} />
              </mesh>
            </group>
          ))}

          {/* Roof Ventilation Pods */}
          <RoundedBox args={[1.8, 0.12, 0.7]} radius={0.04} position={[-0.4, 1.4, 0]}>
            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
          </RoundedBox>

          {/* Locomotive Wheels */}
          {WHEEL_OFFSETS.map((wx) => (
            <group key={wx}>
              <BogieWheel position={[wx, 0.07, 0.56]} />
              <BogieWheel position={[wx, 0.07, -0.56]} />
            </group>
          ))}
        </group>

        {/* Coupler */}
        <mesh position={[-0.55, 0.34, 0]}>
          <boxGeometry args={[0.55, 0.14, 0.32]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.3} />
        </mesh>

        {/* Coupled Passenger Coach (Snigdha / AC Chair) */}
        <group position={[-3.05, 0, 0]}>
          <RoundedBox args={[4.5, 0.22, 1.3]} radius={0.05} position={[0, 0.22, 0]} castShadow>
            <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.35} />
          </RoundedBox>

          <RoundedBox args={[4.42, 1.04, 1.28]} radius={0.12} position={[0, 0.84, 0]} castShadow>
            <meshStandardMaterial color="#0f2924" metalness={0.5} roughness={0.28} />
          </RoundedBox>

          {/* Emerald + Amber Trim */}
          <mesh position={[0, 0.64, 0.65]}>
            <boxGeometry args={[4.34, 0.07, 0.02]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.6} />
          </mesh>
          <mesh position={[0, 0.64, -0.65]}>
            <boxGeometry args={[4.34, 0.07, 0.02]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.6} />
          </mesh>

          {/* Warm Illuminated Passenger Windows */}
          {WINDOW_OFFSETS.map((wx) => (
            <group key={wx}>
              <mesh position={[wx, 0.98, 0.65]}>
                <boxGeometry args={[0.5, 0.34, 0.02]} />
                <meshStandardMaterial color="#fde68a" emissive="#f59e0b" emissiveIntensity={0.85} />
              </mesh>
              <mesh position={[wx, 0.98, -0.65]}>
                <boxGeometry args={[0.5, 0.34, 0.02]} />
                <meshStandardMaterial color="#fde68a" emissive="#f59e0b" emissiveIntensity={0.85} />
              </mesh>
            </group>
          ))}

          {/* Coach Wheels */}
          {WHEEL_OFFSETS.map((wx) => (
            <group key={wx}>
              <BogieWheel position={[wx, 0.07, 0.56]} />
              <BogieWheel position={[wx, 0.07, -0.56]} />
            </group>
          ))}
        </group>
      </group>

      {/* Atmospheric Speed Particles */}
      <Sparkles count={40} scale={[16, 3, 5]} size={1.8} speed={0.7} color="#34d399" />
    </group>
  );
}

export function ExpressTrainScene() {
  const { theme, mounted } = useTheme();
  const isDark = mounted ? theme === "dark" : false;
  const stageColor = isDark ? "#070c11" : "#e6f0ec";

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [5.4, 2.5, 6.4], fov: 40 }}
      className="h-full w-full"
    >
      <color attach="background" args={[stageColor]} />
      <fog attach="fog" args={[stageColor, 10, 24]} />

      <ambientLight intensity={isDark ? 0.65 : 1.05} />
      <directionalLight position={[6, 8, 5]} intensity={isDark ? 1.8 : 2.1} color="#ecfdf5" castShadow />
      <directionalLight position={[-6, 4, -4]} intensity={isDark ? 0.8 : 0.95} color="#10b981" />

      <ExpressTrainModel isDark={isDark} />

      <OrbitControls
        enablePan={false}
        enableZoom={false}
        autoRotate
        autoRotateSpeed={0.55}
        minPolarAngle={Math.PI / 4}
        maxPolarAngle={Math.PI / 2.15}
      />
    </Canvas>
  );
}
