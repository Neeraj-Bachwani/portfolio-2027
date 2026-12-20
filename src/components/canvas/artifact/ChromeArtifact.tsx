"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { RED } from "../hero/heroConfig";

/**
 * CORE_01: organic chrome bands knotted around a faceted crimson core.
 * Lives in an editorial panel (and later becomes the cursor). Procedural:
 * three thick torus-knot strands of liquid chrome, an emissive icosahedral
 * core with a pulsing inner light. Renders only while on screen.
 */
function Artifact() {
  const group = useRef<THREE.Group>(null);
  const core = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);

  const { strands, chrome, coreMat } = useMemo(() => {
    const strands = [
      new THREE.TorusKnotGeometry(1, 0.17, 220, 24, 2, 3),
      new THREE.TorusKnotGeometry(1.12, 0.09, 200, 16, 3, 2),
      new THREE.TorusKnotGeometry(0.86, 0.06, 180, 12, 1, 4),
    ];
    const chrome = new THREE.MeshPhysicalMaterial({ color: "#d9dadd", metalness: 1, roughness: 0.12, clearcoat: 0.5, clearcoatRoughness: 0.1 });
    const coreMat = new THREE.MeshStandardMaterial({ color: "#2a0306", emissive: RED, emissiveIntensity: 2.2, roughness: 0.25, metalness: 0.3, flatShading: true });
    return { strands, chrome, coreMat };
  }, []);
  useEffect(() => () => {
    strands.forEach((g) => g.dispose());
    chrome.dispose();
    coreMat.dispose();
  }, [strands, chrome, coreMat]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (group.current) {
      group.current.rotation.y += dt * 0.25;
      group.current.rotation.x = Math.sin(t * 0.3) * 0.25;
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    if (core.current) {
      core.current.rotation.y -= dt * 0.6;
      core.current.scale.setScalar(0.42 + pulse * 0.03);
    }
    coreMat.emissiveIntensity = 1.6 + pulse * 1.4;
    if (light.current) light.current.intensity = 6 + pulse * 6;
  });

  return (
    <group ref={group}>
      {strands.map((g, i) => (
        <mesh key={i} geometry={g} material={chrome} rotation={[i * 0.9, i * 1.3, 0]} />
      ))}
      <mesh ref={core} material={coreMat}>
        <icosahedronGeometry args={[1, 0]} />
      </mesh>
      <pointLight ref={light} color={RED} distance={4} decay={2} />
    </group>
  );
}

export default function ChromeArtifact({ className = "" }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "100px" });
    if (host.current) io.observe(host.current);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={host} className={className} aria-hidden="true">
      <Canvas
        frameloop={visible ? "always" : "never"}
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 4.2], fov: 35 }}
        gl={{ antialias: true, alpha: true }}
      >
        <Environment resolution={256} frames={1}>
          <Lightformer form="rect" intensity={2} position={[0, 4, 2]} scale={[6, 2, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[-4, 0, 2]} scale={[1, 8, 1]} />
          <Lightformer form="rect" intensity={1.4} color={RED} position={[4, -1, -2]} scale={[1.2, 8, 1]} />
          <Lightformer form="ring" intensity={1.5} position={[2, 2, 4]} scale={1} />
        </Environment>
        <Artifact />
      </Canvas>
    </div>
  );
}
