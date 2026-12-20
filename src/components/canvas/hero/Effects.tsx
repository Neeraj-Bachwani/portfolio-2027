"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Bloom, ChromaticAberration, EffectComposer, N8AO, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode, type BloomEffect } from "postprocessing";
import * as THREE from "three";
import { heroState } from "@/lib/heroState";
import { AsciiEffect } from "./AsciiEffect";
import { HERO } from "./heroConfig";

const CA_OFFSET = new THREE.Vector2(0.0006, 0.0003);
const { smoothstep } = THREE.MathUtils;

/**
 * Post stack, kept deliberately short:
 *  - N8AO (high tier only): ambient occlusion in the creases (eye sockets,
 *    nostrils, beard grooves) so the face reads as sculpted form.
 *  - Bloom only catches HDR values (the emissive red), kept restrained.
 *  - ASCII exit transition (idle until the visitor scrolls into the exit).
 *  - A whisper of chromatic aberration toward the edges for the lens feel.
 *  - Vignette to sink the corners into black. Neutral tone mapping last
 *    (keeps the crimson saturated, unlike AgX/ACES).
 */
export function Effects({ quality }: { quality: "high" | "low" }) {
  const gl = useThree((s) => s.gl);
  const ascii = useMemo(() => new AsciiEffect(), []);
  useEffect(() => () => ascii.dispose(), [ascii]);

  const bloom = useRef<BloomEffect>(null);
  const bloomBase = quality === "high" ? 0.7 : 0.55;

  // Glyph cell size in CSS px (bigger on low tier: fewer, chunkier glyphs).
  const cellCss = quality === "high" ? 9 : 12;

  useFrame(({ clock }) => {
    const sc = heroState.scroll;
    const [f0, f1] = HERO.exit.fade;
    if (bloom.current) bloom.current.intensity = bloomBase;
    // The full-screen ASCII sweep is retired; the pass stays for the per-plate
    // treatments (next step) and the closing fade.
    ascii.set({
      cell: cellCss * gl.getPixelRatio(),
      front: 0,
      dissolve: 0,
      fade: smoothstep(sc, f0, f1),
      // Scroll-scrubbed, so it stays for reduced motion, minus the flicker.
      time: heroState.reducedMotion ? 0 : clock.elapsedTime,
    });
  });

  if (quality === "low") {
    return (
      <EffectComposer multisampling={0}>
        <Bloom ref={bloom} mipmapBlur luminanceThreshold={1.35} luminanceSmoothing={0.2} intensity={bloomBase} radius={0.55} />
        <primitive object={ascii} />
        <ChromaticAberration offset={CA_OFFSET} radialModulation modulationOffset={0.35} />
        <Vignette offset={0.22} darkness={0.82} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={4}>
      <N8AO halfRes aoRadius={0.22} distanceFalloff={0.5} intensity={2.4} aoSamples={12} denoiseSamples={6} color="black" />
      <Bloom ref={bloom} mipmapBlur luminanceThreshold={1.35} luminanceSmoothing={0.2} intensity={bloomBase} radius={0.55} />
      <primitive object={ascii} />
      <ChromaticAberration offset={CA_OFFSET} radialModulation modulationOffset={0.35} />
      <Vignette offset={0.22} darkness={0.82} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
    </EffectComposer>
  );
}
