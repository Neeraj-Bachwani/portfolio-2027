"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { heroState } from "@/lib/heroState";
import { RED } from "./heroConfig";

/**
 * Chrome is only as good as what it reflects. Instead of a downloaded HDRI we
 * build a studio in-scene: softboxes, strip lights and crimson panels that
 * become the reflections. Rendered once into a cube map (frames={1}).
 */
export function Lighting() {
  const scene = useThree((s) => s.scene);

  // Fade the reflections up with the entrance, so the bust "lights on".
  useFrame(() => {
    scene.environmentIntensity = 0.08 + heroState.intro * 0.92;
  });

  return (
    <>
      <Environment resolution={512} frames={1} background={false}>
        <color attach="background" args={["#020202"]} />
        {/* Key softbox overhead */}
        <Lightformer form="rect" intensity={1.6} position={[0, 5, 1]} scale={[8, 2.5, 1]} />
        {/* Tall strips left and right: long vertical highlights down the face */}
        <Lightformer form="rect" intensity={1.1} position={[-5, 1, 2]} scale={[1.2, 9, 1]} />
        <Lightformer form="rect" intensity={0.55} position={[5, 0.5, 2.5]} scale={[0.6, 8, 1]} />
        {/* Crimson rim panels behind */}
        <Lightformer form="rect" intensity={0.8} color={RED} position={[4, 0, -4]} scale={[1.4, 10, 1]} />
        <Lightformer form="rect" intensity={0.6} color={RED} position={[-4.5, -1, -3]} scale={[0.8, 7, 1]} />
        {/* Large dim front fill: gives the chrome its silver body (camera-side reflection) */}
        <Lightformer form="rect" intensity={0.45} position={[0, 0.5, 6]} scale={[12, 7, 1]} />
        <Lightformer form="rect" intensity={0.25} position={[-6, 0, -1]} scale={[6, 8, 1]} />
        {/* Faint floor bounce so the underside isn't dead black */}
        <Lightformer form="rect" intensity={0.15} position={[0, -5, 1]} scale={[10, 2, 1]} />
        {/* A thin ring for a sharp, technical specular */}
        <Lightformer form="ring" intensity={1.2} position={[2, 3, 4]} scale={1.2} />
      </Environment>

      <directionalLight position={[2.5, 4, 3]} intensity={0.6} />
      <spotLight position={[-3, 1.2, -3]} color={RED} intensity={4.5} angle={0.7} penumbra={1} distance={12} />
      <spotLight position={[3.5, -0.5, -2.5]} color={RED} intensity={2.2} angle={0.6} penumbra={1} distance={10} />
    </>
  );
}
