"use client";

import { useEffect, useRef } from "react";

/**
 * SPECIMEN_NB — custom cursor.
 *
 * The sculpture is modelled and rendered offline in Blender (cursor-lab/), as a
 * seamless 72-frame turn packed into /cursor/specimen.webp (12 x 6 cells of 80px).
 * At runtime a single 36px canvas cross-fades neighbouring frames for a smooth
 * turn; no WebGL runs live. An outer wrapper owns position only; the canvas is
 * never scaled or transformed, so the cursor is always exactly 36 x 36.
 *
 * The native cursor stays until the sheet has loaded, comes back if it fails,
 * is used on touch devices, and is kept over text fields and the sketch canvas.
 */
const SRC = "/cursor/specimen.webp";
const FRAMES = 72;
const COLS = 12;
const CELL = 80;
const SIZE = 36;
const TURN = 9; // seconds per revolution
const NATIVE =
  "input, textarea, select, [contenteditable=''], [contenteditable='true'], canvas.cursor-crosshair, [data-cursor='native']";

export function ChromeCursor() {
  const posRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const pos = posRef.current;
    const canvas = canvasRef.current;
    if (!pos || !canvas) return;
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return; // touch: native only

    const root = document.documentElement;
    const rmq = matchMedia("(prefers-reduced-motion: reduce)");
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(SIZE * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";

    let sheet: HTMLImageElement | null = null;
    let disposed = false;
    let raf = 0;
    let last = 0;
    let tx = 0,
      ty = 0,
      x = 0,
      y = 0;
    let inside = false;
    let visible = false;
    const t0 = performance.now();

    const show = (v: boolean) => {
      if (v !== visible) {
        visible = v;
        pos.style.opacity = v ? "1" : "0";
      }
    };

    const frame = (f: number, alpha: number) => {
      if (!sheet) return;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sheet, (f % COLS) * CELL, Math.floor(f / COLS) * CELL, CELL, CELL, 0, 0, SIZE, SIZE);
    };

    const tick = (now: number) => {
      raf = 0;
      if (!sheet || disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      // Position: subtle inertia (~25ms), none under reduced motion.
      const k = rmq.matches ? 1 : 1 - Math.exp(-dt / 0.025);
      x += (tx - x) * k;
      y += (ty - y) * k;
      pos.style.transform = `translate3d(${(x - SIZE / 2).toFixed(2)}px, ${(y - SIZE / 2).toFixed(2)}px, 0)`;

      // Rotation: continuous phase, cross-fading neighbouring rendered frames.
      // Half speed under reduced motion, but still turning.
      const phase = (((now - t0) / 1000 / (rmq.matches ? TURN * 2 : TURN)) % 1) * FRAMES;
      const f0 = Math.floor(phase) % FRAMES;
      const mix = phase - Math.floor(phase);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      frame(f0, 1);
      frame((f0 + 1) % FRAMES, mix);

      // Core pulse: a faint additive breath over the gem (fixed radius, always > 0).
      if (!rmq.matches) {
        const pulse = 0.5 + 0.5 * Math.sin((now - t0) / 800);
        const r = SIZE * 0.2;
        const c = SIZE / 2;
        const g = ctx.createRadialGradient(c, c, 0, c, c, r);
        g.addColorStop(0, `rgba(255,40,55,${(0.05 + pulse * 0.1).toFixed(3)})`);
        g.addColorStop(1, "rgba(255,30,45,0)");
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = g;
        ctx.fillRect(c - r, c - r, r * 2, r * 2);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = 1;

      if (inside) raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && sheet && !disposed) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return show(false);
      tx = e.clientX;
      ty = e.clientY;
      if (!inside) {
        inside = true;
        x = tx; // appear at the pointer, don't slide in
        y = ty;
      }
      const el = e.target instanceof Element ? e.target : null;
      show(!el?.closest(NATIVE));
      wake();
    };
    const onLeave = () => {
      inside = false;
      show(false);
    };
    const onVis = () => (document.hidden ? onLeave() : undefined);

    const start = () => {
      const img = new Image();
      img.decoding = "async";
      img.src = SRC;
      img
        .decode()
        .then(() => {
          if (disposed) return;
          if (img.naturalWidth < COLS * CELL) throw new Error("unexpected sprite sheet size");
          sheet = img;
          root.classList.add("cc-on"); // hide the native cursor only once ready
          addEventListener("pointermove", onMove, { passive: true });
          root.addEventListener("pointerleave", onLeave);
          document.addEventListener("visibilitychange", onVis);
        })
        .catch((err) => {
          root.classList.remove("cc-on"); // native cursor stays
          if (process.env.NODE_ENV !== "production") console.warn("ChromeCursor: falling back to the native cursor", err);
        });
    };

    // Load once the page is idle so the hero's first frames aren't contended.
    const ric = typeof window.requestIdleCallback === "function";
    const idle = ric ? requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 1200);

    return () => {
      disposed = true;
      if (ric) cancelIdleCallback(idle);
      else clearTimeout(idle);
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
      root.classList.remove("cc-on");
    };
  }, []);

  return (
    <div
      ref={posRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-[2147483000] opacity-0 transition-opacity duration-150"
      style={{ width: SIZE, height: SIZE, willChange: "transform" }}
    >
      <canvas ref={canvasRef} className="block" style={{ width: SIZE, height: SIZE }} />
    </div>
  );
}
