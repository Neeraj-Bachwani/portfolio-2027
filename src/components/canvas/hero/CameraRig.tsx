"use client";

import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { heroState } from "@/lib/heroState";
import { HERO } from "./heroConfig";

/**
 * Slow entrance dolly, then the exit push-in: the camera closes in on the eye
 * band while the head squares up, then eases back as the head breaks apart.
 */
export function CameraRig() {
  const camera = useThree((s) => s.camera);
  useFrame((_, dt) => {
    const [x, y, z] = HERO.camera.position;
    const { face, scan, fracture } = HERO.exit;
    const sc = heroState.scroll;
    // Reduced motion: a much gentler push (dolly moves are a vestibular trigger).
    const amount = heroState.reducedMotion ? 0.25 : 1;
    // Push in while the head squares up and is scanned; ease back out as it breaks
    // apart so the drifting plates stay in frame.
    const push =
      (THREE.MathUtils.smootherstep(sc, face[0], face[1]) * 3.0 +
        THREE.MathUtils.smoothstep(sc, scan[0], scan[1]) * 0.4 -
        THREE.MathUtils.smootherstep(sc, fracture[0], fracture[1]) * 2.6) *
      amount;
    const targetZ = z + (1 - heroState.intro) * 1.2 - push;
    // Aim at the eye band (model y 0.09, scaled) as we close in.
    const targetY = y + (0.12 - y) * Math.min(1, Math.max(0, push) / (3 * amount));
    camera.position.x = x;
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 4, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 4, dt);
    camera.lookAt(0, camera.position.y - 0.05, 0);
  });
  return null;
}
