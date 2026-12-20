"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const PROMPTS = [
  "What's something that should exist, but doesn't?",
  "What everyday frustration would you love to solve?",
  "What would you build if there were no limitations?",
  "What two unrelated things would you combine?",
  "What's an idea you've never told anyone about?",
];
const GLYPHS = "▚▞▙▟#%&/\\<>*+=?01";

/**
 * A LITTLE INSPIRATION // 01 — one question at a time. "Another thought" picks a
 * different one and prints it in with a short left-to-right scramble.
 */
export function Inspiration() {
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(PROMPTS[0]);
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) cancelAnimationFrame(timer.current); }, []);

  const next = () => {
    let n = Math.floor(Math.random() * (PROMPTS.length - 1));
    if (n >= i) n++; // never the current one
    setI(n);
    const target = PROMPTS[n];
    if (timer.current) cancelAnimationFrame(timer.current);
    if (reduced) return setShown(target);
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 520);
      const cut = Math.floor(k * target.length);
      setShown(
        target.slice(0, cut) +
          target
            .slice(cut)
            .replace(/\S/g, () => GLYPHS[(Math.random() * GLYPHS.length) | 0]),
      );
      if (k < 1) timer.current = requestAnimationFrame(tick);
    };
    timer.current = requestAnimationFrame(tick);
  };

  return (
    <aside aria-label="A little inspiration" className="mt-7 border-t border-ink/30 pt-3 md:mt-9 md:max-lg:max-w-[22rem]">
      <div className="annotation flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-ash">
        <span>
          A little inspiration <span className="text-signal">{"//"}</span> 0{i + 1}
        </span>
        <span>{String(i + 1).padStart(2, "0")} / {String(PROMPTS.length).padStart(2, "0")}</span>
      </div>
      <p aria-live="polite" className="display mt-3 min-h-[2.7em] text-[clamp(1.5rem,6vw,2rem)] leading-[0.95] uppercase lg:min-h-[3.8em] lg:text-[min(2vw,3.6svh)]">
        <span className="sr-only">{PROMPTS[i]}</span>
        <span aria-hidden="true">{shown}</span>
      </p>
      <div className="mt-3 flex items-center justify-between border-t border-ink/15 pt-2">
        <button
          type="button"
          onClick={next}
          className="group annotation flex min-h-10 items-center gap-2 text-ink outline-none hover:text-signal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 transition-transform duration-300 group-hover:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M1 4h3.5c2 0 3 1 4 3.5S10.5 12 12.5 12H15M1 12h3.5c1.2 0 2-.4 2.7-1.2M9 5.2c.7-.8 1.5-1.2 3.5-1.2H15M13 2l2 2-2 2M13 10l2 2-2 2" />
          </svg>
          Another thought
        </button>
        <span aria-hidden="true" className="h-px w-8 bg-signal" />
      </div>
      <p className="annotation mt-3 text-ash max-md:hidden">No rules. No expectations. Just curiosity.</p>
    </aside>
  );
}
