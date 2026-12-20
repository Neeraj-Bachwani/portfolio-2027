"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { heroDom } from "@/lib/heroState";
import { HERO, type AnchorId } from "./heroConfig";

/**
 * Projects model-space anchor points to screen space every frame and moves the
 * matching HTML elements (labels' dots, leader lines, targeting rings), so the
 * annotations stay attached to the sculpture as it rotates.
 * Must be a child of the rotating group.
 */
export function AnchorProjector() {
  const ref = useRef<THREE.Group>(null);
  const { camera, size } = useThree();
  const entries = useMemo(
    () => (Object.entries(HERO.anchors) as [AnchorId, readonly number[]][]).map(([id, p]) => ({
      id,
      local: new THREE.Vector3(p[0], p[1], p[2]),
      normal: new THREE.Vector3(p[0], 0, p[2]).normalize(),
    })),
    [],
  );
  const v = useMemo(() => new THREE.Vector3(), []);
  const n = useMemo(() => new THREE.Vector3(), []);
  const toCam = useMemo(() => new THREE.Vector3(), []);
  const rot = useMemo(() => new THREE.Quaternion(), []);

  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    g.getWorldQuaternion(rot);
    for (const e of entries) {
      v.copy(e.local);
      g.localToWorld(v);
      // Facing factor: fade labels whose point turns away from the camera.
      n.copy(e.normal).applyQuaternion(rot);
      toCam.copy(camera.position).sub(v).normalize();
      const facing = e.id === "core" ? 1 : THREE.MathUtils.smoothstep(n.dot(toCam), -0.1, 0.35);
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;

      const el = heroDom.anchors.get(e.id);
      if (el) {
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        el.style.setProperty("--facing", facing.toFixed(3));
      }
      const line = heroDom.lines.get(e.id);
      const start = heroDom.labelPoints.get(e.id);
      if (line && start) {
        line.setAttribute("x1", start.x.toFixed(1));
        line.setAttribute("y1", start.y.toFixed(1));
        line.setAttribute("x2", x.toFixed(1));
        line.setAttribute("y2", y.toFixed(1));
        line.style.opacity = facing.toFixed(3);
      }
    }
  });

  return <group ref={ref} />;
}
