"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import type { PerspectiveCamera } from "three";
import { BuiltWorld } from "./BuiltWorld";
import { GradeEffect } from "./GradeEffect";
import type { Tier } from "./assets";

type Props = { tier: Tier; active: boolean; /** The browser took the GPU context away (memory pressure, driver reset). */ onLost: () => void };

function World({ tier, onLevel, onLost }: { tier: Tier; onLevel: (l: number) => void; onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const world = useRef<BuiltWorld | null>(null);
  const grade = useMemo(() => new GradeEffect(), []);

  useEffect(() => {
    const w = new BuiltWorld(gl, scene, camera, tier);
    w.onLevel = onLevel;
    world.current = w;
    if (process.env.NODE_ENV === "development") Object.assign(window, { __built: { world: w, gl } });
    return () => {
      world.current = null;
      w.dispose();
    };
  }, [gl, scene, camera, tier, onLevel]);
  useEffect(() => () => grade.dispose(), [grade]);
  useEffect(() => {
    const el = gl.domElement;
    el.addEventListener("webglcontextlost", onLost);
    return () => el.removeEventListener("webglcontextlost", onLost);
  }, [gl, onLost]);

  useFrame(({ clock }, dt) => {
    const w = world.current;
    if (!w) return;
    w.update(dt, clock.elapsedTime);
    grade.set(w.post);
  });

  return (
    <EffectComposer multisampling={tier === "high" ? 4 : 2}>
      <Bloom mipmapBlur luminanceThreshold={0.85} luminanceSmoothing={0.35} intensity={tier === "high" ? 0.5 : 0.42} radius={0.72} />
      <primitive object={grade} />
    </EffectComposer>
  );
}

/** The WebGL layer of THE_BUILT. Client only (see SceneLoader). */
export default function BuiltCanvas({ tier, active, onLost }: Props) {
  const top = tier === "high" ? 1.5 : 1.35;
  const [level, setLevel] = useState(0);
  return (
    <Canvas
      dpr={[1, level > 0 ? 1 : top]}
      frameloop={active ? "always" : "never"}
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false, alpha: false }}
      style={{ pointerEvents: "none" }}
      aria-hidden
    >
      <World tier={tier} onLevel={setLevel} onLost={onLost} />
    </Canvas>
  );
}
