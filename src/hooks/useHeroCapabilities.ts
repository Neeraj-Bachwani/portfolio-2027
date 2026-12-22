"use client";

import { useEffect, useState } from "react";

export type HeroCapabilities = {
  /** null until checked on the client. */
  webgl: boolean | null;
  quality: "high" | "low";
  touch: boolean;
};

/**
 * Decides how much of the hero to run: full 3D, reduced 3D, or the static
 * fallback when WebGL isn't available.
 */
export function useHeroCapabilities(): HeroCapabilities {
  const [caps, setCaps] = useState<HeroCapabilities>({ webgl: null, quality: "high", touch: false });

  useEffect(() => {
    // API presence only: creating a throwaway context to probe cost ~230 ms on
    // load and held a second GPU context. If the real context can't be created,
    // the hero's error boundary swaps in the still instead.
    const webgl = typeof WebGL2RenderingContext !== "undefined" || typeof WebGLRenderingContext !== "undefined";
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const narrow = window.matchMedia("(max-width: 767px)").matches;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const lowMemory = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4;
    const fewCores = (navigator.hardwareConcurrency ?? 8) <= 4;
    const quality = touch || narrow || lowMemory || fewCores ? "low" : "high";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time client capability probe
    setCaps({ webgl, quality, touch });
  }, []);

  return caps;
}
