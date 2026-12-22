"use client";

import { Suspense, useState } from "react";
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
import { loadMesh } from "./models";
import { loadBustBuffer } from "@/lib/heroAssets";

// Parse the bust as soon as this chunk runs (its bytes are already streaming),
// so it's ready before the GL context is: the scene then mounts without suspending.
if (typeof window !== "undefined") loadMesh(HERO.model, "Bust", loadBustBuffer).catch(() => {});

export type HeroCanvasProps = {
  quality: "high" | "low";
  active: boolean;
};

/** The WebGL layer of the hero. Loaded client-side only (see SceneLoader). */
export default function HeroCanvas({ quality, active }: HeroCanvasProps) {
  const maxDpr = quality === "high" ? 1.75 : 1.5;
  const [dpr, setDpr] = useState(maxDpr);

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
      <Suspense fallback={null}>
        <Lighting />
        <InteractionRig>
          <Bust />
          <AnchorProjector />
        </InteractionRig>
        <Atmosphere particles={quality === "high" ? 80 : 30} />
        <CameraRig />
        <Effects quality={quality} />
      </Suspense>
    </Canvas>
  );
}
