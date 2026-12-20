"use client";

import { useLayoutEffect, useRef } from "react";
import { useProgress } from "@react-three/drei";
import { heroDom } from "@/lib/heroState";
import { TargetingRings } from "./TargetingRings";

type Annotation = {
  id: "band" | "fracture" | "liquid";
  fig: string;
  title: string;
  meta: string;
  /** Label position on screen, and which edge the leader line leaves from. */
  className: string;
  side: "left" | "right";
  mobile?: boolean;
};

const ANNOTATIONS: Annotation[] = [
  {
    id: "band",
    fig: "FIG.01",
    title: "Ocular band",
    meta: "WL 620nm // 0xFF1F2D",
    className: "top-[11%] right-[5vw] md:top-[20%]",
    side: "left",
    mobile: true,
  },
  {
    id: "fracture",
    fig: "FIG.02",
    title: "Fracture field",
    meta: "Voronoi // depth 0.04",
    className: "top-[34%] left-[38vw]",
    side: "right",
  },
  {
    // Artistic reference to the chrome itself (desktop only).
    id: "liquid",
    fig: "FIG.03",
    title: "Liquid metal",
    meta: "Viscosity 0.98 // Ag-Cr",
    className: "bottom-[22%] right-[6vw]",
    side: "left",
  },
];

const mono = "font-mono text-micro uppercase tracking-[var(--tracking-mono)]";

/** HTML layer of the hero: typography, specimen labels, reticle, readouts. */
export function HeroOverlay({ touch }: { touch: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const { progress, active } = useProgress();

  // Leader lines start at the label's inner edge. Use offset metrics, which
  // ignore GSAP transforms, and recompute on resize.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      el.querySelectorAll<HTMLElement>("[data-label]").forEach((label) => {
        const id = label.dataset.label!;
        const side = label.dataset.side;
        const x = side === "left" ? label.offsetLeft - 8 : label.offsetLeft + label.offsetWidth + 8;
        heroDom.labelPoints.set(id, { x, y: label.offsetTop + 9 });
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={stage} className="pointer-events-none absolute inset-0 select-none">
      {/* Faint technical grid, masked toward the centre */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-60 mix-blend-screen"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgb(255 255 255 / 0.035) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.035) 1px, transparent 1px)",
          backgroundSize: "88px 88px",
          maskImage: "radial-gradient(ellipse at 60% 50%, black 20%, transparent 75%)",
        }}
      />

      <TargetingRings />

      {/* Leader lines (positions written by the 3D scene each frame) */}
      <svg aria-hidden data-scroll="annotations" className="absolute inset-0 h-full w-full overflow-visible">
        {ANNOTATIONS.map((a) => (
          <line
            key={a.id}
            ref={(el) => {
              if (el) heroDom.lines.set(a.id, el);
              return () => void heroDom.lines.delete(a.id);
            }}
            data-intro="line"
            className={a.mobile ? "" : "max-md:hidden"}
            stroke="var(--color-fog)"
            strokeWidth="0.6"
            strokeDasharray="3 3"
          />
        ))}
      </svg>

      {/* Anchor markers that ride on the sculpture */}
      <div data-scroll="annotations" className="absolute inset-0">
      {ANNOTATIONS.map((a) => (
        <div
          key={a.id}
          ref={(el) => {
            if (el) heroDom.anchors.set(a.id, el);
            return () => void heroDom.anchors.delete(a.id);
          }}
          aria-hidden
          className={`absolute top-0 left-0 will-change-transform ${a.mobile ? "" : "max-md:hidden"}`}
          style={{ opacity: "var(--facing, 1)" }}
        >
          <span data-intro="marker" className="block -translate-x-1/2 -translate-y-1/2">
            <svg viewBox="-8 -8 16 16" className="h-4 w-4 text-signal" fill="none" stroke="currentColor" strokeWidth="1">
              <circle r="2" fill="currentColor" stroke="none" />
              <path d="M -7 -3 V -7 H -3 M 3 -7 H 7 V -3 M 7 3 V 7 H 3 M -3 7 H -7 V 3" />
            </svg>
          </span>
        </div>
      ))}
      </div>

      {/* Specimen labels */}
      <div data-scroll="annotations" className="absolute inset-0">
        {ANNOTATIONS.map((a) => (
          <div
            key={a.id}
            data-label={a.id}
            data-side={a.side}
            data-intro="label"
            className={`absolute ${a.className} ${a.mobile ? "" : "max-md:hidden"} ${a.side === "left" ? "text-left" : "text-right"} [text-shadow:0_0_10px_rgb(5_5_5/0.95)]`}
          >
            <p data-scramble="label" className={`${mono} text-signal`}>{a.fig}</p>
            <p className="display mt-1 text-xl leading-none text-bone md:text-2xl">{a.title}</p>
            <p data-scramble="label" className={`${mono} mt-1.5 text-fog`}>{a.meta}</p>
          </div>
        ))}
      </div>

      {/* Centre coordinates (the site nav owns the top corners) */}
      <div data-scroll="chrome" className="absolute top-(--grid-gutter) left-1/2 hidden -translate-x-1/2 lg:block">
        <p data-intro="chrome" data-scramble className={`${mono} text-fog`}>
          45.019° N <span className="text-ash">—</span> 0x00_CORE
        </p>
      </div>

      {/* Headline */}
      <div data-scroll="headline" className="absolute bottom-[17%] left-(--grid-gutter) max-md:right-(--grid-gutter) md:bottom-[27%]">
        <p data-intro="chrome" data-scramble className={`${mono} mb-4 text-fog`}>
          <span className="text-signal">[00]</span> Index — Introduction
        </p>
        <h1 className="display relative text-giant text-bone">
          <span className="block overflow-hidden pb-[0.04em]">
            <span data-headline className="block">
              Neeraj
            </span>
          </span>
          <span className="block overflow-hidden pb-[0.04em]">
            <span data-headline className="block">
              Bachwani<span className="text-signal">_</span>
            </span>
          </span>
        </h1>
        <p data-intro="chrome" data-scramble className={`${mono} mt-5 max-w-xl leading-relaxed text-bone/85`}>
          Creative developer <span className="text-ash">/</span> interactive systems{" "}
          <span className="text-ash">/</span> WebGL
        </p>
      </div>

      {/* Bottom bar */}
      <footer data-scroll="chrome" className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 p-(--grid-gutter)">
        <div data-intro="chrome" className="flex items-center gap-3 whitespace-nowrap">
          <span className="relative block h-8 w-px overflow-hidden bg-ash">
            <span className="absolute inset-x-0 top-0 h-1/2 animate-[scrollcue_2.4s_var(--ease-expo)_infinite] bg-signal" />
          </span>
          <span data-scramble className={`${mono} text-fog`}>Scroll to dissect</span>
        </div>
        <div data-intro="chrome" className="text-right whitespace-nowrap">
          <p data-scramble className={`${mono} text-fog`}>{touch ? (
              "Swipe to rotate"
            ) : (
              <>
                Drag to rotate<span className="hidden md:inline"> — move to look</span>
              </>
            )}</p>
          <p
            ref={(el) => {
              heroDom.readout = el;
            }}
            className={`${mono} mt-1 hidden text-bone/85 tabular-nums md:block`}
          >
            ROT.Y +00.0° ROT.X +00.0°
          </p>
          <p className={`${mono} mt-3 hidden text-smoke md:block`}>
            Specimen: Portrait of a Man, c.150 BC — scan{" "}
            <a href="https://threedscans.com" target="_blank" rel="noreferrer" className="pointer-events-auto underline-offset-2 hover:text-bone hover:underline">
              Three D Scans
            </a>
          </p>
        </div>
      </footer>

      {/* Scroll-driven scan line */}
      <div data-scroll="scanline" className="absolute inset-x-0 top-0 h-px bg-signal opacity-0 shadow-[0_0_12px_2px_rgb(255_31_45/0.45)]" />
      <p data-scroll="next" className={`${mono} absolute bottom-[12%] left-1/2 -translate-x-1/2 text-fog opacity-0`}>
        <span className="text-signal">[01]</span> About
      </p>

      {/* Loader */}
      <div data-loader className="absolute inset-0 grid place-items-center">
        <p className={`${mono} text-fog`}>
          Loading specimen_00 <span className="text-signal tabular-nums">{Math.round(active ? progress : 100)}%</span>
        </p>
      </div>
    </div>
  );
}
