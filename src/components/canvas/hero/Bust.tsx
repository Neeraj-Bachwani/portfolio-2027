"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { createChromeMaterial, MAX_SHARDS, type ChromeUniforms } from "./chromeMaterial";
import { createGlyphTexture } from "./AsciiEffect";
import { HERO } from "./heroConfig";
import { heroState, HERO_READY_EVENT } from "@/lib/heroState";

type GLTFResult = { nodes: { Bust: THREE.Mesh } };
type ShardsGLTF = { nodes: { Shards: THREE.Mesh } };

const { clamp, smoothstep } = THREE.MathUtils;

/** Shared between the bust and its plate twin: is the plate mesh on screen? */
type Swap = { ready: boolean; active: boolean };

/** The chrome bust: GLB geometry + liquid-chrome shader. */
export function Bust() {
  // No Draco (not used); meshopt decoder is bundled, so nothing is fetched remotely.
  const { nodes } = useGLTF(HERO.model, false) as unknown as GLTFResult;

  const geometry = useMemo(() => {
    const g = nodes.Bust.geometry.clone();
    g.rotateY(HERO.frontYaw);
    g.computeBoundingSphere();
    return g;
  }, [nodes]);

  const { material, uniforms } = useMemo(() => createChromeMaterial(), []);
  const mesh = useRef<THREE.Mesh>(null);
  const swap = useMemo<Swap>(() => ({ ready: false, active: false }), []);

  useEffect(() => {
    uniforms.uBandY.value = HERO.band.y;
    uniforms.uBandWidth.value = HERO.band.width;
    window.dispatchEvent(new Event(HERO_READY_EVENT));
    return () => {
      material.dispose();
      geometry.dispose();
    };
  }, [uniforms, material, geometry]);

  // Glitch scheduler: short random bursts, plus one whenever the user grabs it.
  const glitch = useMemo(() => ({ until: 0, next: 3 }), []);

  useFrame(({ clock }) => {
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
    const brk = smoothstep(sc, fracture[0], fracture[1]);
    uniforms.uBreak.value = brk;
    uniforms.uDissolve.value = smoothstep(sc, ascii[0], ascii[1]);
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
      <Suspense fallback={null}>
        <Shards uniforms={uniforms} swap={swap} />
      </Suspense>
    </>
  );
}

/** The bust cut into thick plates; shares the bust's uniforms. */
function Shards({ uniforms, swap }: { uniforms: ChromeUniforms; swap: Swap }) {
  const { nodes } = useGLTF(HERO.shards, false) as unknown as ShardsGLTF;
  const { gl, scene, camera } = useThree();
  const mesh = useRef<THREE.Mesh>(null);

  const geometry = useMemo(() => {
    const g = nodes.Shards.geometry.clone();
    g.rotateY(HERO.frontYaw);
    g.computeBoundingSphere();
    // Plate centres (outer surface only), for the per-plate pivots.
    const pos = g.getAttribute("position");
    const shard = g.getAttribute("_shard");
    const sum = Array.from({ length: MAX_SHARDS }, () => new THREE.Vector4());
    for (let i = 0; i < pos.count; i++) {
      if (shard.getY(i) > 0.5) continue;
      const c = Math.round(shard.getX(i));
      sum[c].x += pos.getX(i);
      sum[c].y += pos.getY(i);
      sum[c].z += pos.getZ(i);
      sum[c].w += 1;
    }
    sum.forEach((s, c) => {
      if (s.w > 0) uniforms.uCenter.value[c].set(s.x / s.w, s.y / s.w, s.z / s.w);
    });
    return g;
  }, [nodes, uniforms]);

  const material = useMemo(() => createChromeMaterial({ shards: true, uniforms }).material, [uniforms]);
  const glyphs = useMemo(() => createGlyphTexture(), []);
  useEffect(() => {
    uniforms.uGlyphs.value = glyphs.texture;
    uniforms.uGlyphCount.value = glyphs.count;
    return () => glyphs.texture.dispose();
  }, [glyphs, uniforms]);

  useEffect(() => {
    // Compile the plate shader now (hidden), so the swap never hitches.
    const m = mesh.current;
    if (m) {
      m.visible = true;
      gl.compile(scene, camera);
      m.visible = false;
    }
    swap.ready = true;
    return () => {
      swap.ready = false;
      material.dispose();
      geometry.dispose();
    };
  }, [gl, scene, camera, material, geometry, swap]);

  useFrame(() => {
    if (mesh.current) mesh.current.visible = swap.active;
    uniforms.uCellPx.value = Math.round(9 * gl.getPixelRatio());
  });

  // Plates drift outside the bust's bounds: skip frustum culling.
  return <mesh ref={mesh} geometry={geometry} material={material} visible={false} frustumCulled={false} />;
}

useGLTF.preload(HERO.model, false);
