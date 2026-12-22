"use client";

import { useEffect, type ReactNode } from "react";
import Lenis from "lenis";
import { smooth as page } from "@/lib/jump";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { useExperience } from "@/lib/experience";

/**
 * Lenis smooth scrolling driven by GSAP's ticker, so ScrollTrigger and Lenis
 * share one animation frame and stay in sync. Only in the cinematic experience (see lib/experience).
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const smooth = useExperience() === "cinematic";

  useEffect(() => {
    if (!smooth) return;

    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
    page.lenis = lenis;
    lenis.on("scroll", ScrollTrigger.update);

    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      page.lenis = null;
      lenis.destroy();
    };
  }, [smooth]);

  return <>{children}</>;
}
