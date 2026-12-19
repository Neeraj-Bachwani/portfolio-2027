"use client";

import { useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { heroState, heroDom } from "@/lib/heroState";
import { HERO } from "./heroConfig";

const { damp, clamp, radToDeg, smoothstep } = THREE.MathUtils;

/**
 * Turns input into physical-feeling rotation:
 *  - hover: the head turns gently toward the cursor
 *  - drag (mouse / touch): direct rotation with inertia on release
 *  - limits: soft-clamped yaw/pitch so it never spins out of control
 *  - idle: a slow breathing sway once untouched for a few seconds
 * Everything is frame-rate independent (MathUtils.damp).
 */
export function InteractionRig({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const viewport = useThree((s) => s.viewport);
  const s = useRef({
    dragYaw: 0, dragPitch: 0, velYaw: 0, velPitch: 0,
    hoverYaw: 0, hoverPitch: 0, idle: 1, yaw: 0, pitch: 0, frame: 0,
  }).current;

  useFrame(({ clock }, rawDt) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(rawDt, 1 / 20);
    const t = clock.elapsedTime;
    const now = performance.now();
    const { limits } = HERO;

    // 1. Consume drag input.
    const { dx, dy } = heroState.drag;
    heroState.drag.dx = heroState.drag.dy = 0;
    if (heroState.dragging) {
      const ky = 0.0065, kp = 0.0045;
      // Rubber band: pushing further past a limit meets growing resistance.
      const resist = (val: number, delta: number, lim: number) =>
        Math.abs(val) > lim && Math.sign(delta) === Math.sign(val) ? delta / (1 + (Math.abs(val) - lim) * 12) : delta;
      s.dragYaw += resist(s.dragYaw, dx * ky, limits.yaw);
      s.dragPitch += resist(s.dragPitch, dy * kp, limits.pitch);
      s.velYaw = damp(s.velYaw, (dx * ky) / dt, 12, dt);
      s.velPitch = damp(s.velPitch, (dy * kp) / dt, 12, dt);
    } else {
      // Inertia after release.
      s.dragYaw += s.velYaw * dt;
      s.dragPitch += s.velPitch * dt;
      s.velYaw = damp(s.velYaw, 0, 3.5, dt);
      s.velPitch = damp(s.velPitch, 0, 3.5, dt);
      // Drift back to rest a few seconds after the last touch.
      if (now - heroState.lastInput > 3500) {
        s.dragYaw = damp(s.dragYaw, 0, 0.7, dt);
        s.dragPitch = damp(s.dragPitch, 0, 0.9, dt);
      }
    }
    // Soft limits: overshoot is allowed while dragging, then springs back.
    const yawLim = limits.yaw, pitchLim = limits.pitch;
    const springK = heroState.dragging ? 1.5 : 9;
    s.dragYaw = damp(s.dragYaw, clamp(s.dragYaw, -yawLim, yawLim), springK, dt);
    s.dragPitch = damp(s.dragPitch, clamp(s.dragPitch, -pitchLim, pitchLim), springK, dt);
    if (Math.abs(s.dragYaw) > yawLim) s.velYaw *= 0.85;
    if (Math.abs(s.dragPitch) > pitchLim) s.velPitch *= 0.85;

    // 2. Hover look-at (mouse only).
    const hoverOn = heroState.hasHover && !heroState.dragging ? 1 : 0;
    s.hoverYaw = damp(s.hoverYaw, heroState.pointer.x * 0.3 * hoverOn, 2.5, dt);
    s.hoverPitch = damp(s.hoverPitch, -heroState.pointer.y * 0.12 * hoverOn, 2.5, dt);

    // 3. Idle sway fades out while the visitor is interacting.
    const engaged = heroState.dragging || now - heroState.lastInput < 2500;
    s.idle = damp(s.idle, engaged ? 0 : 1, 1.2, dt);
    const idleYaw = (Math.sin(t * 0.23) * 0.14 + Math.sin(t * 0.61) * 0.03) * s.idle;
    const idlePitch = Math.sin(t * 0.31) * 0.035 * s.idle;

    // 4. Entrance + exit choreography. On exit the head squares up to the
    // viewer and user input fades out (it returns when scrolling back up).
    const intro = heroState.intro;
    const sc = heroState.scroll;
    const introYaw = (1 - intro) * -0.9;
    const face = smoothstep(sc, HERO.exit.face[0], HERO.exit.face[1]);
    const input = 1 - face;

    const targetYaw = (s.dragYaw + s.hoverYaw + idleYaw) * input + introYaw + HERO.exit.faceYaw * face;
    const targetPitch = (s.dragPitch + s.hoverPitch + idlePitch) * input;
    const follow = heroState.dragging ? 14 : 5;
    s.yaw = damp(s.yaw, targetYaw, follow, dt);
    s.pitch = damp(s.pitch, targetPitch, follow, dt);
    g.rotation.set(s.pitch, s.yaw, 0);

    // Layout: offset right on wide screens, rise in on entrance, lift on scroll.
    const wide = viewport.aspect > 1.15;
    const baseX = wide ? Math.min(viewport.width * 0.17, 1.05) : 0;
    const baseY = wide ? -0.04 : 0.34;
    g.position.x = damp(g.position.x, baseX * input, 4, dt);
    g.position.y = baseY * input - (1 - intro) * 0.35 + Math.sin(t * 0.5) * 0.015 * s.idle * input;
    // Larger on wide screens; capped by viewport height so the head never crops.
    const baseScale = wide ? Math.min(1.22, (viewport.height * 0.8) / 2) : Math.min(0.85, viewport.width / 2.5);
    g.scale.setScalar(baseScale * (0.94 + intro * 0.06));

    heroState.rotation.x = s.pitch;
    heroState.rotation.y = s.yaw;

    // Live readout (every 4th frame is plenty).
    if (heroDom.readout && s.frame++ % 4 === 0) {
      const f = (r: number) => `${r >= 0 ? "+" : "−"}${Math.abs(radToDeg(r)).toFixed(1).padStart(4, "0")}°`;
      heroDom.readout.textContent = `ROT.Y ${f(s.yaw)}  ROT.X ${f(s.pitch)}`;
    }
  });

  return <group ref={group}>{children}</group>;
}

