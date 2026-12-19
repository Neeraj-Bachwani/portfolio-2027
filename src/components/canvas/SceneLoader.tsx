"use client";

import dynamic from "next/dynamic";

// WebGL is client-only: skip SSR and keep three.js out of the initial bundle.
export const SystemCheckScene = dynamic(() => import("./SystemCheckScene"), {
  ssr: false,
  loading: () => null,
});
