"use client";

import { boot } from "@/lib/boot";
import { HERO } from "@/components/canvas/hero/heroConfig";

/**
 * Network side of the hero's assets, free of three.js so it can start at
 * hydration, in parallel with the WebGL runtime chunk (the GLB used to wait
 * for that chunk to download and run before its own request began).
 */

const buffers = new Map<string, Promise<ArrayBuffer>>();

/**
 * Fetches a binary asset once per page, streaming so progress is real bytes.
 * The body may arrive compressed (no usable Content-Length), so the known
 * file size is the fallback denominator.
 */
export function fetchBuffer(url: string, expectedBytes: number, onProgress?: (loaded: number, total: number) => void) {
  let p = buffers.get(url);
  if (!p) {
    p = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      const header = Number(res.headers.get("content-length"));
      const total = !res.headers.get("content-encoding") && header > 0 ? header : expectedBytes;
      if (!res.body || !onProgress) return res.arrayBuffer();
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        onProgress(loaded, Math.max(total, loaded));
      }
      const out = new Uint8Array(loaded);
      let at = 0;
      for (const c of chunks) {
        out.set(c, at);
        at += c.byteLength;
      }
      if (process.env.NODE_ENV === "development" && loaded !== expectedBytes) {
        console.warn(`[heroAssets] ${url} is ${loaded} bytes; update HERO.bytes (${expectedBytes}).`);
      }
      return out.buffer;
    })();
    buffers.set(url, p);
    // A failed request may be retried by a later call (e.g. after a reload of the section).
    p.catch(() => buffers.delete(url));
  }
  return p;
}

const kb = (n: number) => Math.round(n / 1024);

/** The bust: the one asset the boot screen waits for, with byte progress. */
export function loadBustBuffer() {
  return fetchBuffer(HERO.model, HERO.bytes.model, (loaded, total) =>
    boot.progress("model", loaded / total, `${kb(loaded)} / ${kb(total)} KB`),
  ).then(
    (buf) => {
      boot.ok("model", `${kb(buf.byteLength)} KB`);
      return buf;
    },
    (err) => {
      boot.fail("model", "UNREACHABLE");
      throw err;
    },
  );
}

/** The plate twin of the bust: only needed once the visitor scrolls, so it waits for the reveal. */
export function loadShardsBuffer() {
  return fetchBuffer(HERO.shards, HERO.bytes.shards);
}
