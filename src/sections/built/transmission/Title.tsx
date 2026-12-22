"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { Project } from "@/content/projects";

/**
 * The name as a picture. Every line is measured once and then set to the full
 * width of its column, so any replacement title fills the composition.
 */
export function Title({ project: { name, transmission } }: { project: Project }) {
  const root = useRef<HTMLHeadingElement>(null);
  const { style, title } = transmission;

  useLayoutEffect(() => {
    const el = root.current!;
    const fit = () =>
      el.querySelectorAll<HTMLElement>("[data-line]").forEach((l) => {
        const ink = l.firstElementChild as HTMLElement;
        l.style.setProperty("--k", (ink.offsetWidth / parseFloat(getComputedStyle(ink).fontSize)).toFixed(3));
      });
    fit();
    let on = true;
    void document.fonts.ready.then(() => on && fit());
    return () => {
      on = false;
    };
  }, [name]);

  return (
    <h3 ref={root} id="built-project" className="tx-title">
      <span className="sr-only">{name}</span>
      {title.map((t, i) => (
        <span key={i} aria-hidden data-line={i} className="tx-line" style={{ "--k": 3 } as CSSProperties}>
          <span className="tx-ink">{t}</span>
          {style === "sync" && [0, 1, 2].map((s) => (
            <span key={s} className="tx-strip" data-strip={s}>
              {t}
            </span>
          ))}
          {style === "draft" && <span className="tx-solid">{t}</span>}
        </span>
      ))}
      {style === "draft" && <Dimension />}
      {style === "survey" && <Contours />}
      {style === "pixel" && <Windows />}
    </h3>
  );
}

/** A real measurement: the width of the lettering on this screen, in pixels. */
function Dimension() {
  const root = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    const o = new ResizeObserver(() => (el.querySelector("b")!.textContent = `${Math.round(el.offsetWidth)}`));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <span ref={root} aria-hidden className="tx-dim">
      <i />
      <b />
      <i />
    </span>
  );
}

const LIT = [1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0];
/** A strip of windows, some of them lit. */
function Windows() {
  return (
    <span aria-hidden className="tx-windows">
      {LIT.map((l, i) => (
        <i key={i} data-lit={l} />
      ))}
    </span>
  );
}

const ring = (r: number, s: number) => {
  const n = 48;
  const p = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = r * (1 + 0.13 * Math.sin(a * 2 + s) + 0.07 * Math.sin(a * 3 - s * 1.7) + 0.03 * Math.cos(a * 5 + r * 0.02));
    return [300 + Math.cos(a) * k * 1.5, 200 + Math.sin(a) * k];
  });
  const mid = (a: number[], b: number[]) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  return `M${mid(p[n - 1], p[0])}${p.map((q, i) => `Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${mid(q, p[(i + 1) % n])}`).join("")}Z`;
};
const RINGS = Array.from({ length: 9 }, (_, i) => ring(22 + i * 21, 0.6 + i * 0.16));
function Contours() {
  return (
    <svg aria-hidden viewBox="0 0 600 400" className="tx-contours">
      {RINGS.map((d, i) => (
        <path key={i} d={d} data-major={i % 4 === 1 || undefined} />
      ))}
    </svg>
  );
}
