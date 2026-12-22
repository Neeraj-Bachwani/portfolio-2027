/**
 * What this device should be given. One answer for the whole page, worked out once
 * (in the browser; the server has nothing to ask).
 */
export type Tier = "high" | "low";
export type Device = {
  webgl: boolean;
  tier: Tier;
  touch: boolean;
  /** Phones and tablets get the lighter bust. Must match the preload links in (site)/layout.tsx. */
  small: boolean;
  /** Not enough memory to keep every scene prepared at once. */
  tight: boolean;
};
export const SMALL = "(max-width: 767px), (pointer: coarse)";
/** Everything else, spelled out: older browsers don't know `not` in front of a list. */
export const LARGE = "(min-width: 767.02px) and (pointer: fine), (min-width: 767.02px) and (pointer: none)";

let known: Device | undefined;
export function device(): Device {
  if (known) return known;
  // API presence only: creating a throwaway context to probe cost ~230 ms on
  // load and held a second GPU context. If the real context can't be created,
  // the hero's error boundary swaps in the still instead.
  const webgl = typeof WebGL2RenderingContext !== "undefined" || typeof WebGLRenderingContext !== "undefined";
  const touch = matchMedia("(pointer: coarse)").matches;
  const small = matchMedia(SMALL).matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  return (known = { webgl, touch, small, tier: small || memory <= 4 || cores <= 4 ? "low" : "high", tight: memory <= 3 });
}
