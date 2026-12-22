"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { createChromeMaterial, type ChromeUniforms } from "./chromeMaterial";
import { createGlyphTexture } from "./AsciiEffect";
import { HERO } from "./heroConfig";
import { heroState } from "@/lib/heroState";
import { boot } from "@/lib/boot";
import { dry, linked } from "../compile";
import type { Post } from "../Post";
import { makePlates } from "./plates";

const { clamp, smoothstep } = THREE.MathUtils;

/** Shared between the bust and its plates: may they take its place, have they, and how much of the break-up may they show. */
type Swap = { ready: boolean; active: boolean; share: number };

const bootDone = () => boot.get().done;

/** The chrome bust: GLB geometry + liquid-chrome shader. */
export function Bust({ geometry, post }: { geometry: THREE.BufferGeometry; post: RefObject<Post | null> }) {
  const { material, uniforms } = useMemo(() => createChromeMaterial(), []);
  const mesh = useRef<THREE.Mesh>(null);
  const swap = useMemo<Swap>(() => ({ ready: false, active: false, share: 1 }), []);
  const revealed = useSyncExternalStore(boot.subscribe, bootDone, () => false);

  // The plates it breaks into, cut from this very geometry: right at the reveal,
  // off the main thread, so they are there however soon the visitor scrolls.
  const [plates, setPlates] = useState<Awaited<ReturnType<typeof makePlates>> | null>(null);
  useEffect(() => {
    if (!revealed) return;
    let alive = true;
    makePlates(geometry).then(
      (p) => alive && setPlates(p),
      () => {}, // the bust just doesn't break
    );
    return () => {
      alive = false;
    };
  }, [revealed, geometry]);

  useEffect(() => {
    uniforms.uBandY.value = HERO.band.y;
    uniforms.uBandWidth.value = HERO.band.width;
    return () => {
      material.dispose();
      geometry.dispose(); // only its copy on the GPU: the mesh stays loaded
    };
  }, [uniforms, material, geometry]);

  // Glitch scheduler: short random bursts, plus one whenever the user grabs it.
  const glitch = useMemo(() => ({ until: 0, next: 3 }), []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const now = performance.now();
    const sc = heroState.scroll;
    const { scan, fracture, ascii } = HERO.exit;
    uniforms.uTime.value = t;

    // Scan: the band rises from the eyes to the crown, then sweeps down the
    // whole head; the cut lines ignite behind it on the way down.
    const u = clamp((sc - scan[0]) / (scan[1] - scan[0]), 0, 1);
    const up = smoothstep(u, 0, 0.25);
    const down = smoothstep(u, 0.25, 1);
    uniforms.uBandY.value = u <= 0.25 ? THREE.MathUtils.lerp(HERO.band.y, 1.1, up) : THREE.MathUtils.lerp(1.1, -1.15, down);
    const scanning = u > 0 && u < 1 ? 1 : 0;

    // Scroll-driven (the visitor controls it), so it also plays with reduced
    // motion; the camera move is what gets toned down there.
    // Plates that weren't ready when the visitor got there start whole and catch up.
    swap.share = Math.min(1, swap.share + dt / 0.7);
    const share = smoothstep(swap.share, 0, 1);
    const brk = smoothstep(sc, fracture[0], fracture[1]) * share;
    uniforms.uBreak.value = brk;
    uniforms.uDissolve.value = smoothstep(sc, ascii[0], ascii[1]) * share;
    uniforms.uSeam.value = down * (1 - smoothstep(brk, 0.05, 0.5));

    // Band ignites mid-entrance with a few flickers, then holds.
    const intro = heroState.intro;
    const ignite = smoothstep(intro, 0.45, 0.75);
    const flicker = ignite < 1 && ignite > 0 ? (Math.sin(t * 90) > 0.2 ? 1 : 0.15) : 1;
    const pre = Math.min(sc, scan[0]); // scroll before the scan starts
    const onHead = u >= 1 ? 0 : 1; // the band leaves the head at the end of the scan
    uniforms.uBandIntensity.value = ignite * flicker * (1 + pre * 0.8 + scanning * 0.6) * onHead;
    uniforms.uBandWidth.value = HERO.band.width * (1 + pre * 0.6);
    uniforms.uCrack.value = smoothstep(intro, 0.6, 1) * (1 + pre * 1.5);

    if (now - heroState.glitchKick < 50) glitch.until = t + 0.22;
    if (t > glitch.next) {
      glitch.until = t + 0.08 + Math.random() * 0.16;
      glitch.next = t + 2.5 + Math.random() * 4;
    }
    uniforms.uGlitch.value = t < glitch.until && !scanning ? 0.6 + Math.random() * 0.4 : 0;

    // Seamless swap: both meshes render identically until the plates move.
    swap.active = swap.ready && sc >= scan[0];
    if (mesh.current) mesh.current.visible = !swap.active;
  });

  return (
    <>
      <mesh ref={mesh} geometry={geometry} material={material} />
      {plates && <Plates {...plates} uniforms={uniforms} swap={swap} post={post} />}
    </>
  );
}

type PlatesProps = { geometry: THREE.BufferGeometry; centers: Float32Array; uniforms: ChromeUniforms; swap: Swap; post: RefObject<Post | null> };

/** The bust cut into thick plates; shares the bust's uniforms. */
function Plates({ geometry, centers, uniforms, swap, post }: PlatesProps) {
  const gl = useThree((s) => s.gl);
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => {
    for (let c = 0; c < centers.length / 3; c++) uniforms.uCenter.value[c].fromArray(centers, c * 3);
  }, [centers, uniforms]);

  const material = useMemo(() => createChromeMaterial({ shards: true, uniforms }).material, [uniforms]);
  const glyphs = useMemo(() => createGlyphTexture(), []);
  useEffect(() => {
    uniforms.uGlyphs.value = glyphs.texture;
    uniforms.uGlyphCount.value = glyphs.count;
    return () => glyphs.texture.dispose();
  }, [glyphs, uniforms]);

  useEffect(() => {
    // One frame with the plates in it but nothing drawn: their buffers go to the
    // GPU and their program is made. Only then may they take the bust's place.
    let alive = true;
    const m = mesh.current!;
    m.visible = true;
    if (post.current) dry(gl, () => post.current!.render(0));
    m.visible = false;
    linked(gl).then(() => {
      if (!alive) return;
      swap.ready = true;
      swap.share = heroState.scroll > HERO.exit.fracture[0] ? 0 : 1;
    });
    return () => {
      alive = false;
      swap.ready = false;
      material.dispose();
      geometry.dispose();
    };
  }, [gl, material, geometry, swap, post]);

  useFrame(() => {
    if (mesh.current) mesh.current.visible = swap.active;
    uniforms.uCellPx.value = Math.round(9 * gl.getPixelRatio());
  });

  // Plates drift outside the bust's bounds: skip frustum culling.
  return <mesh ref={mesh} geometry={geometry} material={material} visible={false} frustumCulled={false} />;
}

