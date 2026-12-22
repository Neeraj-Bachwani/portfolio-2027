import { device } from "./device";

/**
 * The code of the live hero: three.js with the scene, and the ambient occlusion
 * pass (107 KB) only for devices that will show it. Fetched as soon as the page's
 * own script runs, not after React has gone over the page.
 */
export type HeroRuntime = typeof import("@/components/canvas/hero/HeroCanvas");
let runtime: Promise<HeroRuntime> | undefined;
let ao: typeof import("n8ao") | null = null;

const once = () =>
  Promise.all([import("@/components/canvas/hero/HeroCanvas"), device().tier === "high" ? import("n8ao") : null]).then(([canvas, n8ao]) => {
    ao = n8ao;
    return canvas;
  });

export function loadHeroRuntime() {
  // A chunk that didn't arrive gets one more try here; a later call starts over.
  return (runtime ??= once()
    .catch(() => new Promise((r) => setTimeout(r, 800)).then(once))
    .catch((e) => {
      runtime = undefined;
      throw e;
    }));
}
/** Available once the runtime has loaded; null where it isn't used. */
export const ambientOcclusion = () => ao;
