"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { Tier } from "@/lib/device";
import type { World } from "./World";

export type ShowProps = {
  tier: Tier;
  /** On screen, or about to be. Nothing is drawn otherwise. */
  active: boolean;
  /** The browser took the graphics context away (memory pressure, driver reset). */
  onLost: () => void;
  /** It can't be made at all. */
  onFail: () => void;
  /** It can, but this device is far too slow for it. */
  onSlow: () => void;
};
type Props = ShowProps & { world: new (gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, tier: Tier) => World };

function Stage({ world: Place, tier, active, onLost, onFail, onSlow, onLevel }: Props & { onLevel: (l: number) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const world = useRef<World | null>(null);

  useEffect(() => {
    const w = new Place(gl, scene, camera, tier);
    Object.assign(w, { onLevel, onFail, onSlow });
    world.current = w;
    return () => {
      world.current = null;
      w.dispose();
    };
  }, [Place, gl, scene, camera, tier, onLevel, onFail, onSlow]);
  useEffect(() => {
    const el = gl.domElement;
    el.addEventListener("webglcontextlost", onLost);
    return () => el.removeEventListener("webglcontextlost", onLost);
  }, [gl, onLost]);
  useEffect(() => {
    if (active) return;
    const id = window.setTimeout(() => world.current?.release(), 1200);
    return () => clearTimeout(id);
  }, [active]);

  // Positive priority: this draws the frame, so R3F doesn't.
  useFrame(({ clock }, dt) => world.current?.frame(dt, clock.elapsedTime), 1);
  return null;
}

/** The canvas of a live place. It exists long before the place is on screen, and is only drawn to while it is. */
export function Show(props: Props) {
  const top = props.tier === "high" ? 1.5 : 1.35;
  const [level, setLevel] = useState(0);
  return (
    <Canvas
      dpr={[1, level > 0 ? 1 : top]}
      frameloop={props.active ? "always" : "never"}
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false, alpha: false }}
      style={{ pointerEvents: "none" }}
      aria-hidden
    >
      <Stage {...props} onLevel={setLevel} />
    </Canvas>
  );
}
