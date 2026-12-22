"use client";

import { boot } from "@/lib/boot";
import { device } from "@/lib/device";
import { asset } from "@/lib/asset";
import { HERO } from "@/components/canvas/hero/heroConfig";

/**
 * Network side of the hero's one model, free of three.js so it can start with
 * the page, in parallel with the WebGL runtime chunk (the GLB used to wait for
 * that chunk to download and run before its own request began).
 */

/** Tries before giving up, and how long a silent connection may stay silent. */
const TRIES = 3;
const SILENCE = 10_000;

/** One attempt, streaming, so progress is real bytes. */
async function receive(url: string, expectedBytes: number, onProgress: (loaded: number, total: number) => void) {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), SILENCE);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
    // The body may arrive compressed (no usable Content-Length), so the known
    // file size is the fallback denominator.
    const header = Number(res.headers.get("content-length"));
    const total = !res.headers.get("content-encoding") && header > 0 ? header : expectedBytes;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(), SILENCE);
      chunks.push(value);
      loaded += value.byteLength;
      onProgress(loaded, Math.max(total, loaded));
    }
    if (process.env.NODE_ENV === "development" && loaded !== expectedBytes) console.warn(`[heroAssets] ${url} is ${loaded} bytes; update HERO.model (${expectedBytes}).`);
    const out = new Uint8Array(loaded);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    return out.buffer;
  } finally {
    clearTimeout(timer);
  }
}

const kb = (n: number) => Math.round(n / 1024);
let bust: Promise<ArrayBuffer> | undefined;

/** The bust: the one asset the boot screen waits for, with byte progress. */
export function loadBustBuffer() {
  return (bust ??= (async () => {
    const { file, bytes } = HERO.model[device().small ? "small" : "large"];
    for (let n = 1; ; n++) {
      try {
        const buf = await receive(asset(file), bytes, (loaded, total) => boot.progress("model", loaded / total, `${kb(loaded)} / ${kb(total)} KB`));
        boot.ok("model", `${kb(buf.byteLength)} KB`);
        return buf;
      } catch (err) {
        if (n === TRIES) {
          boot.fail("model", "UNREACHABLE");
          bust = undefined; // a later call starts over
          throw err;
        }
        boot.progress("model", 0, `RETRYING ${n}/${TRIES - 1}`);
        await new Promise((r) => setTimeout(r, 700 * n));
      }
    }
  })());
}
