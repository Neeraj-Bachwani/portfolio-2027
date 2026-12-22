"use client";

import { useEffect, useRef, useState } from "react";
import { PROJECTS } from "@/content/projects";
import { builtState, SETTLED } from "@/lib/builtState";
import type { Experience } from "@/lib/experience";
import { gsap, useGSAP } from "@/lib/gsap";
import { Deck } from "./transmission/Deck";
import { Parts } from "./transmission/Parts";
import { approach, decode, disconnect, onArrive, prepare } from "./transmission/score";
import { Title } from "./transmission/Title";
import "./transmission/transmission.css";

/** Keeps hyphenated words in one piece, so the lines are the same during and after the reveal. */
const whole = (t: string) =>
  t.split(/(\S+-\S+)/).map((w, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {w}
      </span>
    ) : (
      w
    ),
  );

type Props = {
  /** The channel being watched, or -1. */
  index: number;
  mode: Experience;
  onClose: () => void;
  onGo: (i: number) => void;
};

/**
 * THE TRANSMISSION. What is said about a project while its television is
 * watched from close by. It is typeset around the set and tied to it: the
 * line it hangs from starts at the glass and follows it, everything comes out
 * of the glass and goes back into it, and the timing waits for the camera
 * (builtState.arrive), not for a clock.
 */
export function Transmission({ index, mode, onClose, onGo }: Props) {
  // What is on screen. It trails `index` while the previous channel signs off.
  const [view, setView] = useState({ i: index, n: 0 });
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const cinematic = mode === "cinematic";

  // nothing on screen yet, or nothing may move: change at once
  if (index !== view.i && (view.i < 0 || !cinematic)) setView({ i: index, n: view.n + 1 });

  useEffect(() => {
    if (view.i < 0 || index === view.i) return;
    const tl = disconnect(gsap.utils.selector(root), index < 0);
    tl.eventCallback("onComplete", () => setView((v) => ({ i: index, n: v.n + 1 })));
    return () => {
      // chosen again half way out: start this channel afresh
      if (tl.progress() < 1) {
        tl.revert();
        setView((v) => ({ i: v.i, n: v.n + 1 }));
      }
    };
  }, [index, view.i]);

  const open = view.i >= 0;
  useGSAP(
    () => {
      if (!open) return void (first.current = true);
      const q = gsap.utils.selector(root);
      const opening = first.current;
      first.current = false;
      if (mode === "static") return;
      if (mode === "calm") {
        // the picture has just cut to the set: the page fades up with it, nothing travels
        gsap.fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.4, delay: 0.25, ease: "none" });
        return;
      }
      prepare(q, opening);
      approach(q, opening, view.i + 1);
      const ctx = gsap.context(() => {}, root);
      const cancel = onArrive(SETTLED, 1.1, () => ctx.add(() => decode(q, PROJECTS[view.i].transmission.style)));
      return () => {
        cancel();
        ctx.revert();
      };
    },
    { scope: root, dependencies: [view, mode], revertOnUpdate: true },
  );

  // Tied to the set: the line starts at its glass, and the planes shift with the visitor's head.
  useEffect(() => {
    if (!open || mode === "static") return;
    const el = root.current!;
    const p = { x: 0, y: 0 };
    const tick = (_: number, ms: number) => {
      const g = builtState.glass;
      el.style.setProperty("--edge", `${(g.x + g.w).toFixed(1)}px`);
      if (!cinematic) return;
      const k = 1 - Math.exp(-ms * 0.0024);
      p.x += (builtState.pointer.x - p.x) * k;
      p.y += (builtState.pointer.y - p.y) * k;
      el.style.setProperty("--px", p.x.toFixed(4));
      el.style.setProperty("--py", p.y.toFixed(4));
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [open, mode, cinematic]);

  // Focus: the group, which carries the project's name, when a set is first chosen (the name itself is
  // still hidden then, and can't take it). After that it stays on the control being used.
  useEffect(() => {
    if (open) root.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (index < 0) return;
    const onKey = (e: KeyboardEvent) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest?.("[data-experience-setting], input, textarea, select")) return;
      e.preventDefault();
      onGo((index + step + PROJECTS.length) % PROJECTS.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onGo]);

  if (!open) return null;
  const p = PROJECTS[view.i];
  const n = String(view.i + 1).padStart(2, "0");

  return (
    <div ref={root} role="group" tabIndex={-1} aria-labelledby="built-project" data-style={p.transmission.style} data-mode={mode} inert={index < 0} className="tx">
      <div aria-hidden className="tx-shade" />
      <div aria-hidden className="tx-numeral">
        <span>{n}</span>
        <span className="tx-full">{n}</span>
      </div>
      <div aria-hidden className="tx-beam">
        <i />
      </div>
      <div key={`${view.i}.${view.n}`} className="tx-sheet">
        <div className="tx-head">
          <p aria-hidden className="tx-id">
            <span>
              Ch.<b>{n}</b>
            </span>
            <span lang="ja">受信</span>
          </p>
          <Title project={p} />
        </div>
        <div className="tx-text">
          <div className="tx-cols">
          <p className="tx-copy">
            <span className="tx-lead">{whole(p.lead)} </span>
            <span className="tx-body">{whole(p.description)}</span>
          </p>
          <Parts project={p} />
          </div>
          {p.links.length > 0 && (
            <p className="tx-links">
              {p.links.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
                  {l.label}
                </a>
              ))}
            </p>
          )}
        </div>
      </div>
      <Deck index={index < 0 ? view.i : index} moving={cinematic} onGo={onGo} onClose={onClose} />
      <p aria-live="polite" className="sr-only">
        {index >= 0 ? `Channel ${index + 1} of ${PROJECTS.length}: ${PROJECTS[index].name}` : ""}
      </p>
    </div>
  );
}
