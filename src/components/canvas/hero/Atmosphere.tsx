"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { heroState } from "@/lib/heroState";
import { RED } from "./heroConfig";

/** Dust in the air, a faint crimson haze behind the head, and depth fog. */
export function Atmosphere({ particles = 70 }: { particles?: number }) {
  const haze = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(RED) }, uStrength: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uStrength; varying vec2 vUv;
          void main() {
            float d = length(vUv - 0.5) * 2.0;
            float a = pow(1.0 - clamp(d, 0.0, 1.0), 2.6) * uStrength;
            gl_FragColor = vec4(uColor * a, a);
          }
        `,
      }),
    [],
  );

  useFrame(({ clock }) => {
    const breathe = 0.85 + 0.15 * Math.sin(clock.elapsedTime * 0.6);
    haze.uniforms.uStrength.value = 0.13 * heroState.intro * breathe * (1 + heroState.scroll * 0.4);
  });

  return (
    <>
      <fog attach="fog" args={["#050505", 5, 11]} />
      <mesh position={[0.4, 0.2, -2.2]} material={haze}>
        <planeGeometry args={[7, 7]} />
      </mesh>
      <Sparkles count={particles} scale={[7, 4.5, 4]} size={1.4} speed={0.18} opacity={0.35} color="#bdbdbd" noise={0.6} />
      <Sparkles count={Math.round(particles / 4)} scale={[5, 3.5, 3]} size={1.8} speed={0.12} opacity={0.3} color={RED} noise={0.4} />
    </>
  );
}
