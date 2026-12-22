"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, BloomEffect, ChromaticAberrationEffect, EffectPass, ToneMappingEffect, ToneMappingMode, VignetteEffect, type Pass } from "postprocessing";
import * as THREE from "three";
import { boot } from "@/lib/boot";
import { heroState } from "@/lib/heroState";
import { ambientOcclusion } from "@/lib/heroRuntime";
import { dry, linked } from "../compile";
import { Post } from "../Post";
import { AsciiEffect } from "./AsciiEffect";
import { HERO } from "./heroConfig";
import type { Studio } from "./Studio";

const { smoothstep } = THREE.MathUtils;
/** Frames drawn behind the boot screen before it may leave. */
const WARM_FRAMES = 2;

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
function stack(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, high: boolean) {
  const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 1.35, luminanceSmoothing: 0.2, intensity: high ? 0.7 : 0.55, radius: 0.55 });
  const ascii = new AsciiEffect();
  const lens = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0006, 0.0003), radialModulation: true, modulationOffset: 0.35 });
  const passes: Pass[] = [
    new EffectPass(camera, bloom, ascii),
    new EffectPass(camera, lens, new VignetteEffect({ offset: 0.22, darkness: 0.82 }), new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL })),
  ];
  const n8ao = high && ambientOcclusion();
  if (n8ao) {
    const ao = new n8ao.N8AOPostPass(scene, camera);
    Object.assign(ao.configuration, { halfRes: true, aoRadius: 0.22, distanceFalloff: 0.5, intensity: 2.4, aoSamples: 12, denoiseSamples: 6, color: new THREE.Color("black") });
    passes.unshift(ao);
  }
  return { post: new Post(gl, scene, camera, passes, high ? 4 : 0), ascii };
}

/**
 * Draws the hero, and gets it ready to be drawn: every shader program is made
 * at once while the boot screen is up (see ../compile), then the studio is
 * photographed, then the first frames are drawn and the boot screen may go.
 */
export function Effects({ quality, studio, post, onLive }: { quality: "high" | "low"; studio: Studio; post: RefObject<Post | null>; onLive: (live: boolean) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const film = useRef<{ ascii: AsciiEffect; drawn: number; ready: boolean } | null>(null);
  const high = quality === "high";
  // Glyph cell size in CSS px (bigger on low tier: fewer, chunkier glyphs).
  const cell = high ? 9 : 12;

  useEffect(() => {
    const s = stack(gl, scene, camera, high);
    const f = { ascii: s.ascii, drawn: 0, ready: false };
    post.current = s.post;
    film.current = f;
    let alive = true;

    const prepare = async () => {
      f.ready = false;
      performance.mark?.("hero:compile");
      dry(gl, () => {
        studio.draw(gl);
        s.post.render(0);
      });
      await linked(gl, (n, all) => boot.progress("scene", 0.1 + (0.7 * n) / Math.max(1, all), `COMPILING ${n}/${all}`));
      if (!alive || gl.getContext().isContextLost()) return;
      performance.mark?.("hero:compiled");
      studio.draw(gl);
      f.ready = true;
    };
    boot.progress("scene", 0.1, "COMPILING");
    void prepare();
    // The browser took the graphics context away, and perhaps gives it back: everything in it is gone.
    const lost = () => {
      f.ready = false;
      f.drawn = 0;
      boot.ok("scene", "STILL IMAGE"); // if it happens during the boot
      onLive(false);
    };
    const restored = () => void prepare();
    gl.domElement.addEventListener("webglcontextlost", lost);
    gl.domElement.addEventListener("webglcontextrestored", restored);
    return () => {
      alive = false;
      gl.domElement.removeEventListener("webglcontextlost", lost);
      gl.domElement.removeEventListener("webglcontextrestored", restored);
      post.current = film.current = null;
      s.post.dispose();
    };
  }, [gl, scene, camera, high, studio, post, onLive]);

  useFrame(({ clock }, dt) => {
    const f = film.current;
    if (!f?.ready) return;
    const [f0, f1] = HERO.exit.fade;
    // The full-screen ASCII sweep is retired; the pass stays for the per-plate
    // treatments and the closing fade.
    f.ascii.set({
      cell: cell * gl.getPixelRatio(),
      front: 0,
      dissolve: 0,
      fade: smoothstep(heroState.scroll, f0, f1),
      // Scroll-scrubbed, so it stays for reduced motion, minus the flicker.
      time: heroState.reducedMotion ? 0 : clock.elapsedTime,
    });
    post.current?.render(dt);
    // Ready once real frames of the full pipeline (post stack included) are on screen.
    if (f.drawn < WARM_FRAMES && ++f.drawn === WARM_FRAMES) {
      boot.ok("scene");
      onLive(true);
    }
    // Positive priority: this draws the frame, so R3F doesn't.
  }, 1);

  return null;
}
