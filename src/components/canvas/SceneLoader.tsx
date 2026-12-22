"use client";

import dynamic from "next/dynamic";

// WebGL is client-only: skip SSR and keep three.js out of the initial bundle.
// (The hero's canvas is loaded by lib/heroRuntime, the other scenes by components/scene/Place.)

// Small live chrome artifact (About panel, later the cursor).
export const ChromeArtifact = dynamic(() => import("./artifact/ChromeArtifact"), {
  ssr: false,
  loading: () => null,
});
