import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/** The files that are addressed through lib/asset.ts, and may therefore be kept by browsers for good. */
const VERSIONED = ["models", "textures", "cursor", "stills"];

/** Changes whenever one of those files does. */
function version() {
  const hash = createHash("sha256");
  for (const folder of VERSIONED) {
    const dir = path.join(process.cwd(), "public", folder);
    for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" }).sort()) if (path.extname(file)) hash.update(file).update(readFileSync(path.join(dir, file)));
  }
  return hash.digest("hex").slice(0, 10);
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Two root layouts, so the page for unknown addresses is a document of its own (app/global-not-found.tsx).
  experimental: { globalNotFound: true },
  // Development only: lets a phone on the same Wi-Fi run the dev server. Without it the page never hydrates.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  env: { ASSETS: version() },
  // Without the version in the address a file could change under the same name, so only addresses with one are kept.
  headers: async () =>
    process.env.NODE_ENV === "production"
      ? VERSIONED.map((folder) => ({
          source: `/${folder}/:path*`,
          has: [{ type: "query" as const, key: "v" }],
          headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
        }))
      : [],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
      // 65 KB of anti-aliasing pictures inside the effects library, for an effect this site doesn't use.
      "*.js": {
        condition: { path: /node_modules[\\/]postprocessing[\\/]build[\\/]index\.js$/ },
        loaders: ["./scripts/strip-smaa.cjs"],
        as: "*.js",
      },
    },
  },
};

export default nextConfig;
