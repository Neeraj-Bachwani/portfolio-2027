import type Lenis from "lenis";

/** The page's smooth scroller while it runs (cinematic mode); set by SmoothScroll. */
export const smooth: { lenis: Lenis | null } = { lenis: null };

/** Goes straight to a scroll position, and leaves no momentum behind to pull the page back. */
export function jump(y: number) {
  if (smooth.lenis) smooth.lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo({ top: y, behavior: "instant" });
}
