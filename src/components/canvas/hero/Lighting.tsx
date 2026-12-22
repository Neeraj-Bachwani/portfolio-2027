"use client";

import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { heroState } from "@/lib/heroState";
import { RED } from "./heroConfig";
import type { Studio } from "./Studio";

/** The studio's reflections, and the few real lights. */
export function Lighting({ studio }: { studio: Studio }) {
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    scene.environment = studio.texture;
    return () => {
      scene.environment = null;
    };
  }, [scene, studio]);

  // Fade the reflections up with the entrance, so the bust "lights on".
  useFrame(() => {
    scene.environmentIntensity = 0.08 + heroState.intro * 0.92;
  });

  return (
    <>
      <directionalLight position={[2.5, 4, 3]} intensity={0.6} />
      <spotLight position={[-3, 1.2, -3]} color={RED} intensity={4.5} angle={0.7} penumbra={1} distance={12} />
      <spotLight position={[3.5, -0.5, -2.5]} color={RED} intensity={2.2} angle={0.6} penumbra={1} distance={10} />
    </>
  );
}
