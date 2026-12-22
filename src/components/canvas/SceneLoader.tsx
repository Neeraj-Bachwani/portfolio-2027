"use client";

import dynamic from "next/dynamic";

// WebGL is client-only: skip SSR and keep three.js out of the initial bundle.
export const HeroCanvas = dynamic(() => import("./hero/HeroCanvas"), {
  ssr: false,
  loading: () => null,
});

// Small live chrome artifact (About panel, later the cursor).
export const ChromeArtifact = dynamic(() => import("./artifact/ChromeArtifact"), {
  ssr: false,
  loading: () => null,
});

// THE_BUILT: the walk-through shrine (mounted only when the visitor gets close).
export const BuiltCanvas = dynamic(() => import("./built/BuiltCanvas"), {
  ssr: false,
  loading: () => null,
});

// THE_OTHER_END: the white room, the fall and the market (mounted when the visitor gets close).
export const EndCanvas = dynamic(() => import("./end/EndCanvas"), {
  ssr: false,
  loading: () => null,
});
