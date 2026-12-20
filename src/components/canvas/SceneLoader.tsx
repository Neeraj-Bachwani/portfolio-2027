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
