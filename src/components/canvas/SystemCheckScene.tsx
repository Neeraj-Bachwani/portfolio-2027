"use client";

import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import type { Mesh } from "three";

function Probe() {
  const ref = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.x += delta * 0.15;
    ref.current.rotation.y += delta * 0.25;
  });
  return (
    <group>
      <mesh ref={ref}>
        <torusKnotGeometry args={[1, 0.32, 220, 32]} />
        <meshStandardMaterial color="#cfcfcf" metalness={1} roughness={0.18} />
      </mesh>
      <mesh rotation={[0.4, 0.6, 0]}>
        <icosahedronGeometry args={[1.9, 1]} />
        <meshBasicMaterial color="#ff1f2d" wireframe transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

/**
 * Phase-1 placeholder: proves R3F + Drei render with a chrome material.
 * Replaced by the real hero scene in Phase 2.
 */
export default function SystemCheckScene() {
  return (
    <Canvas camera={{ position: [0, 0, 5.5], fov: 40 }} dpr={[1, 2]} gl={{ antialias: true }}>
      {/* Studio-style reflections built in-scene (no remote HDR fetch) */}
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={3} position={[0, 4, -2]} scale={[8, 1, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[-4, 0, 2]} scale={[1, 6, 1]} />
        <Lightformer form="rect" intensity={2} color="#ff1f2d" position={[4, -1, 1]} scale={[0.4, 4, 1]} />
      </Environment>
      <Probe />
    </Canvas>
  );
}
