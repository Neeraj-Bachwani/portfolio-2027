"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import type { BloomEffect } from "postprocessing";
import type { PerspectiveCamera } from "three";
import { endState } from "@/lib/endState";
import type { Tier } from "../built/assets";
import { EndGrade } from "./EndGrade";
import { EndWorld } from "./EndWorld";

type Props = { tier: Tier; active: boolean; onLost: () => void };

function World({ tier, onLevel, onLost }: { tier: Tier; onLevel: (l: number) => void; onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const world = useRef<EndWorld | null>(null);
  const bloom = useRef<BloomEffect>(null);
  const grade = useMemo(() => new EndGrade(), []);

  useEffect(() => {
    const w = new EndWorld(gl, scene, camera, tier);
    w.onLevel = onLevel;
    world.current = w;
    if (process.env.NODE_ENV === "development") Object.assign(window, { __end: { world: w, gl, state: endState } });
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
    w.spinFans(dt);
    grade.set(w.post);
    if (bloom.current) bloom.current.intensity = w.post.bloom * (tier === "high" ? 0.62 : 0.5);
  });

  return (
    <EffectComposer multisampling={tier === "high" ? 4 : 2}>
      <Bloom ref={bloom} mipmapBlur luminanceThreshold={0.8} luminanceSmoothing={0.35} intensity={0.6} radius={0.74} />
      <primitive object={grade} />
    </EffectComposer>
  );
}

/** The WebGL layer of THE_OTHER_END. Client only (see SceneLoader). */
export default function EndCanvas({ tier, active, onLost }: Props) {
  const top = tier === "high" ? 1.5 : 1.35;
  const [level, setLevel] = useState(0);
  return (
    <Canvas dpr={[1, level > 0 ? 1 : top]} frameloop={active ? "always" : "never"} gl={{ antialias: false, powerPreference: "high-performance", stencil: false, alpha: false }} style={{ pointerEvents: "none" }} aria-hidden>
      <World tier={tier} onLevel={setLevel} onLost={onLost} />
    </Canvas>
  );
}
