"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bust } from "./Bust";
import { Lighting } from "./Lighting";
import { InteractionRig } from "./InteractionRig";
import { AnchorProjector } from "./AnchorProjector";
import { Atmosphere } from "./Atmosphere";
import { Effects } from "./Effects";
import { CameraRig } from "./CameraRig";
import { HERO } from "./heroConfig";
import { loadBust, useBust } from "./models";
import type { Post } from "../Post";
import { Studio } from "./Studio";

// Parse the bust as soon as this chunk runs (its bytes are already streaming), in parallel with the GL context.
if (typeof window !== "undefined") loadBust().catch(() => {});

export type HeroCanvasProps = {
  quality: "high" | "low";
  active: boolean;
  /** Real frames are on screen (true), or the browser has taken the context away (false). */
  onLive: (live: boolean) => void;
};

/** The WebGL layer of the hero. Loaded client-side only (see lib/heroRuntime). */
export default function HeroCanvas({ quality, active, onLive }: HeroCanvasProps) {
  const maxDpr = quality === "high" ? 1.75 : 1.5;
  const [dpr, setDpr] = useState(maxDpr);
  const studio = useMemo(() => new Studio(), []);
  useEffect(() => () => studio.dispose(), [studio]);
  const post = useRef<Post>(null);
  const bust = useBust();

  // Far from the hero nothing is drawn, so its buffers (hundreds of MB on a large screen) can go.
  useEffect(() => {
    if (active) return;
    const id = window.setTimeout(() => post.current?.release(), 1200);
    return () => clearTimeout(id);
  }, [active]);

  return (
    <Canvas
      dpr={dpr}
      frameloop={active ? "always" : "never"}
      camera={{ position: HERO.camera.position, fov: HERO.camera.fov, near: 0.1, far: 30 }}
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}
      // Input is handled on the hero section element; the canvas ignores pointers.
      style={{ pointerEvents: "none" }}
      aria-hidden
    >
      <color attach="background" args={["#050505"]} />
      {/* Drop resolution if the device struggles; recover when it's fine. */}
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(maxDpr)} flipflops={3} onFallback={() => setDpr(1)} />
      {/* The graphics context is set up while the bust is still on its way; everything in it needs the bust. */}
      {bust && (
        <>
          <Lighting studio={studio} />
          <InteractionRig>
            <Bust geometry={bust} post={post} />
            <AnchorProjector />
          </InteractionRig>
          <Atmosphere particles={quality === "high" ? 80 : 30} />
          <CameraRig />
          <Effects quality={quality} studio={studio} post={post} onLive={onLive} />
        </>
      )}
    </Canvas>
  );
}
