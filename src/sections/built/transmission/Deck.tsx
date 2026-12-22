"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { PROJECTS } from "@/content/projects";
import { builtState } from "@/lib/builtState";
import { gsap } from "@/lib/gsap";

const N = PROJECTS.length;
/** Where a station lies on the dial, 0..1. */
const at = (i: number) => (i + 0.5) / N;
const two = (i: number) => String(i + 1).padStart(2, "0");

/** Ten fine marks to every station. */
const TICKS = Array.from({ length: N * 10 + 1 }, (_, i) => `${(i * 100) / (N * 10)}%`);

/** Arrow of the shrine: a slab with a cut head, drawn on a 4 px grid like the marks on the sets. */
function Arrow({ back }: { back?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 32 16" className="tx-arrow" style={back ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M0 6h18V0h4v2h3v3h3v2h4v2h-4v2h-3v3h-3v2h-4v-6H0z" />
    </svg>
  );
}
/** The pile of sets, and the way back to it. */
function Pile() {
  return (
    <svg aria-hidden viewBox="0 0 28 20" className="tx-pile">
      <path d="M9 0h10v6H9zM5 7h11v6H5zM17 7h8v6h-8zM0 14h13v6H0zM14 14h12v6H14z" />
    </svg>
  );
}

type Props = { index: number; /** The needle glides and the set loses signal while tuning. */ moving: boolean; onGo: (i: number) => void; onClose: () => void };

/**
 * The controls: a key back to the cairn, a tuning dial with the five projects
 * printed on it as stations, and a key either side of it. The dial can be
 * dragged; every station is also an ordinary button.
 */
export function Deck({ index, moving, onGo, onClose }: Props) {
  const dial = useRef<HTMLDivElement>(null);
  const needle = useRef<HTMLSpanElement>(null);
  const drag = useRef({ x: -1, on: false, to: -1 });
  const prev = (index + N - 1) % N;
  const next = (index + 1) % N;

  useEffect(() => {
    const left = `${at(index) * 100}%`;
    if (!moving) return void gsap.set(needle.current, { left });
    const t = gsap.to(needle.current, { left, duration: 0.75, ease: "back.out(1.5)", overwrite: true });
    return () => void t.kill();
  }, [index, moving]);
  useEffect(() => () => void (builtState.detune = 0), []);

  const down = (e: PointerEvent) => {
    if (e.button === 0) drag.current = { x: e.clientX, on: false, to: index };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (d.x < 0 || (!d.on && Math.abs(e.clientX - d.x) < 7)) return;
    if (!d.on) {
      d.on = true;
      dial.current!.setPointerCapture(e.pointerId);
      gsap.killTweensOf(needle.current);
    }
    const b = dial.current!.getBoundingClientRect();
    const u = gsap.utils.clamp(0.02, 0.98, (e.clientX - b.left) / b.width);
    d.to = gsap.utils.clamp(0, N - 1, Math.round(u * N - 0.5));
    needle.current!.style.left = `${u * 100}%`;
    if (moving) builtState.detune = Math.min(1, Math.abs(u - at(index)) * N * 0.9);
  };
  const up = () => {
    const d = drag.current;
    drag.current = { x: -1, on: false, to: -1 };
    if (!d.on) return;
    builtState.detune = 0;
    if (d.to !== index) return onGo(d.to);
    gsap.to(needle.current, { left: `${at(index) * 100}%`, duration: moving ? 0.5 : 0, ease: "back.out(2)" });
  };

  return (
    <div className="tx-deck" data-deck>
      <button type="button" className="tx-key tx-return" onClick={onClose}>
        <Pile />
        <span>Return to cairn</span>
        <kbd aria-hidden>Esc</kbd>
      </button>

      <button type="button" className="tx-key tx-prev" onClick={() => onGo(prev)} aria-label={`Previous channel: ${PROJECTS[prev].name}`}>
        <Arrow back />
      </button>
      <div ref={dial} className="tx-dial" role="group" aria-label="Channels" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span aria-hidden className="tx-ticks">
          {TICKS.map((left) => (
            <i key={left} style={{ left }} />
          ))}
        </span>
        <span ref={needle} aria-hidden className="tx-needle" style={{ left: `${at(index) * 100}%` }} />
        {PROJECTS.map((p, i) => (
          <button key={p.id} type="button" className="tx-station" aria-current={i === index || undefined} aria-label={`Channel ${i + 1}: ${p.name}`} onClick={() => i !== index && onGo(i)}>
            <b aria-hidden>{two(i)}</b>
            <span aria-hidden>{p.name}</span>
          </button>
        ))}
      </div>
      <span aria-hidden className="tx-count">
        {two(index)}/{two(N - 1)}
      </span>
      <button type="button" className="tx-key tx-next" onClick={() => onGo(next)} aria-label={`Next transmission: ${PROJECTS[next].name}`}>
        <span aria-hidden>
          Next<span className="tx-long"> transmission</span>
        </span>
        <Arrow />
      </button>
    </div>
  );
}
