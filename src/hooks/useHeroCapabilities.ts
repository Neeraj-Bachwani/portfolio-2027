"use client";

import { useEffect, useState } from "react";
import { device, type Tier } from "@/lib/device";

export type HeroCapabilities = {
  /** null until checked on the client. */
  webgl: boolean | null;
  quality: Tier;
  touch: boolean;
};

/**
 * Decides how much of the hero to run: full 3D, reduced 3D, or the static
 * fallback when WebGL isn't available. The answer itself is lib/device; this
 * hands it over after hydration, so the first client render matches the server's.
 */
export function useHeroCapabilities(): HeroCapabilities {
  const [caps, setCaps] = useState<HeroCapabilities>({ webgl: null, quality: "high", touch: false });

  useEffect(() => {
    const { webgl, tier: quality, touch } = device();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time client capability probe
    setCaps({ webgl, quality, touch });
  }, []);

  return caps;
}
