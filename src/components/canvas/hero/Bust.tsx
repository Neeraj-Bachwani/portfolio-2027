"use client";

import { Suspense, use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { createChromeMaterial, MAX_SHARDS, type ChromeUniforms } from "./chromeMaterial";
import { createGlyphTexture } from "./AsciiEffect";
import { HERO } from "./heroConfig";
import { heroState } from "@/lib/heroState";
import { boot } from "@/lib/boot";
import { loadBustBuffer, loadShardsBuffer } from "@/lib/heroAssets";
import { loadMesh } from "./models";

const { clamp, smoothstep } = THREE.MathUtils;

/** Shared between the bust and its plate twin: is the plate mesh on screen? */
type Swap = { ready: boolean; active: boolean };

/** Frames the warmed scene renders (hidden by the boot screen) before it may be shown. */
const WARM_FRAMES = 2;
const bootDone = () => boot.get().done;
/** Length of the hero entrance (Hero.tsx's intro timeline). */
const INTRO_MS = 4600;

/** The chrome bust: GLB geometry + liquid-chrome shader. */
export function Bust() {
  // Bytes stream in from lib/heroAssets (started at hydration, with progress);
  // meshopt decoding is bundled, so nothing is fetched from a third party.
  const source = use(loadMesh(HERO.model, "Bust", loadBustBuffer));
  const { gl, scene, camera } = useThree();

  const geometry = useMemo(() => {
    const g = source.geometry.clone();
    g.rotateY(HERO.frontYaw);
    g.computeBoundingSphere();
    return g;
  }, [source]);

  const { material, uniforms } = useMemo(() => createChromeMaterial(), []);
  const mesh = useRef<THREE.Mesh>(null);
  const swap = useMemo<Swap>(() => ({ ready: false, active: false }), []);
  // 0: compiling; then counts frames drawn with the bust visible.
  const warm = useRef(0);
  const revealed = useSyncExternalStore(boot.subscribe, bootDone, () => false);

  // The plates are only needed once the visitor scrolls. Decoding them (and
  // finding ~300 plate centres) costs ~50 ms on a laptop and ~200 ms on a
  // phone, so the decode waits for the entrance to finish, or the first scroll.
  const [wantShards, setWantShards] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    loadShardsBuffer().catch(() => {}); // download now (off the main thread); decode later
    const go = () => setWantShards(true);
    const timer = window.setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 1500 }) : go()), INTRO_MS);
    addEventListener("scroll", go, { once: true, passive: true });
    return () => {
      clearTimeout(timer);
      removeEventListener("scroll", go);
    };
  }, [revealed]);

  useEffect(() => {
    uniforms.uBandY.value = HERO.band.y;
    uniforms.uBandWidth.value = HERO.band.width;
    return () => {
      material.dispose();
      geometry.dispose();
    };
  }, [uniforms, material, geometry]);

  // Compile the scene's shaders off the main thread (KHR_parallel_shader_compile)
  // while the bust stays hidden, so its first frame never stalls on a link.
  useEffect(() => {
    let alive = true;
    boot.progress("scene", 0.15, "COMPILING");
    gl.compileAsync(scene, camera).then(() => {
      if (!alive) return;
      warm.current = 1;
      boot.progress("scene", 0.6, "FIRST FRAME");
    });
    return () => {
      alive = false;
    };
  }, [gl, scene, camera]);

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
    if (mesh.current) mesh.current.visible = warm.current > 0 && !swap.active;

    // Ready once real frames of the full pipeline (post stack included) are on screen.
    if (warm.current > 0 && warm.current <= WARM_FRAMES) {
      if (warm.current++ === WARM_FRAMES) boot.ok("scene");
    }
  });

  return (
    <>
      <mesh ref={mesh} geometry={geometry} material={material} visible={false} />
      {wantShards && (
        <Suspense fallback={null}>
          <Shards uniforms={uniforms} swap={swap} />
        </Suspense>
      )}
    </>
  );
}

/** The bust cut into thick plates; shares the bust's uniforms. */
function Shards({ uniforms, swap }: { uniforms: ChromeUniforms; swap: Swap }) {
  const source = use(loadMesh(HERO.shards, "Shards", loadShardsBuffer));
  const { gl, scene, camera } = useThree();
  const mesh = useRef<THREE.Mesh>(null);

  const geometry = useMemo(() => {
    const g = source.geometry.clone();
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
  }, [source, uniforms]);

  const material = useMemo(() => createChromeMaterial({ shards: true, uniforms }).material, [uniforms]);
  const glyphs = useMemo(() => createGlyphTexture(), []);
  useEffect(() => {
    uniforms.uGlyphs.value = glyphs.texture;
    uniforms.uGlyphCount.value = glyphs.count;
    return () => glyphs.texture.dispose();
  }, [glyphs, uniforms]);

  useEffect(() => {
    // Compile the plate shader in parallel (hidden; compile covers invisible
    // meshes), and only allow the swap once it's linked, so it never hitches.
    let alive = true;
    gl.compileAsync(scene, camera).then(() => {
      if (alive) swap.ready = true;
    });
    return () => {
      alive = false;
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

