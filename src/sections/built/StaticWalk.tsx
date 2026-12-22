"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { PROJECTS } from "@/content/projects";
import { GLASS, ROOMS } from "./rooms";
import { ScreenStill } from "./ScreenStill";
import { Still } from "./Still";
import { Transmission } from "./Transmission";

const FADE = "14%";
const mask = (top: boolean, bottom: boolean): CSSProperties => {
  const m = `linear-gradient(${top ? "transparent" : "#000"}, #000 ${FADE}, #000 calc(100% - ${FADE}), ${bottom ? "transparent" : "#000"})`;
  return { maskImage: m, WebkitMaskImage: m };
};
const glass = ([l, t, w, h, down, across]: readonly number[], k: string) => ({ [`--${k}l`]: `${l}%`, [`--${k}t`]: `${t}%`, [`--${k}w`]: `${w}%`, [`--${k}h`]: `${h}%`, [`--${k}m`]: `matrix(1, ${down}, ${across}, 1, 0, 0)` });

/**
 * The walk as one long photograph. Four rooms dissolve into each other in the
 * dark, and the projects are chosen where they are in the live version: on the
 * televisions themselves. Shown by choice, and wherever 3D can't run.
 */
export function StaticWalk({ onProject }: { onProject: (open: boolean) => void }) {
  const [open, setOpen] = useState(-1);
  const cairn = useRef<HTMLDivElement>(null);
  const screens = useRef<(HTMLButtonElement | null)[]>([]);
  const last = useRef(-1);

  const go = useCallback((i: number) => {
    cairn.current?.scrollIntoView({ block: "start", behavior: "instant" });
    last.current = i;
    setOpen(i);
  }, []);
  const close = useCallback(() => setOpen(-1), []);
  // back to the set it was opened from, once the list is no longer inert
  useEffect(() => {
    if (open < 0) screens.current[last.current]?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    onProject(open >= 0);
    if (open < 0) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, onProject]);
  useEffect(() => () => onProject(false), [onProject]);

  return (
    <section id="work" aria-labelledby="built-title" className="relative overflow-hidden bg-void">
      {ROOMS.map((room, i) => {
        const here = room.id === "cairn";
        return (
          <div key={room.id} ref={here ? cairn : undefined} data-room={i} className={`pointer-events-none relative h-svh ${i ? "-mt-[14svh]" : ""} ${here && open >= 0 ? "z-10" : ""}`}>
            <div className="absolute inset-0 overflow-hidden" style={mask(i > 0, i < ROOMS.length - 1)}>
              {/* The plate keeps the photograph's own proportions, so the screens stay under their buttons at any size. */}
              <div className="absolute top-1/2 left-1/2 aspect-video w-[max(100vw,177.78svh)] -translate-1/2 portrait:aspect-[1080/2340] portrait:w-[max(100vw,46.16svh)]">
                <Still room={room} alt={room.alt} />
                {here && (
                  <ul aria-label="Projects" className="absolute inset-0" inert={open >= 0}>
                    {PROJECTS.map((p, k) => (
                      <li key={p.id}>
                        <button
                          ref={(el) => {
                            screens.current[k] = el;
                          }}
                          type="button"
                          aria-label={p.name}
                          onClick={() => go(k)}
                          style={{ ...glass(GLASS[k].wide, "w"), ...glass(GLASS[k].tall, "t") } as CSSProperties}
                          className="built-screen built-hotspot pointer-events-auto absolute outline-none"
                        >
                          <ScreenStill project={p} sizes="(orientation: portrait) 30vw, 14vw" className="built-glass" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {i === 0 && (
              <div className="absolute inset-x-0 bottom-[14svh] p-(--grid-gutter)">
                <h2 id="built-title" className="display text-giant leading-[0.85] text-bone">
                  The Built
                </h2>
                <p className="mt-4 max-w-[34ch] font-sans text-base leading-snug text-bone/75">Five projects, kept on television at the end of a long passage.</p>
                <button type="button" onClick={() => cairn.current?.scrollIntoView({ block: "start", behavior: "instant" })} className="pointer-events-auto mt-3 py-2 font-sans text-base text-bone underline decoration-signal decoration-2 underline-offset-[0.35em] outline-none hover:text-signal focus-visible:text-signal">
                  Go straight to the projects
                </button>
              </div>
            )}

            {here && open < 0 && <p aria-hidden className="absolute bottom-[14svh] left-0 px-(--grid-gutter) font-sans text-base text-bone/80">Choose a screen</p>}

            {here && open >= 0 && (
              <div className="pointer-events-auto absolute inset-0 bg-void/92">
                {/* The same television, seen from close by */}
                <div aria-hidden className="tx-glass absolute overflow-hidden rounded-[7%/9%] bg-ink" style={{ boxShadow: "0 0 0 1px rgb(255 31 45 / .35), 0 0 90px rgb(255 31 45 / .13)" }}>
                  <ScreenStill key={open} project={PROJECTS[open]} sizes="(min-width: 768px) 54vw, 100vw" />
                  <div className="absolute inset-0" style={{ background: "radial-gradient(closest-side, transparent 62%, rgb(5 5 5 / .55) 130%), repeating-linear-gradient(rgb(5 5 5 / .22) 0 1px, transparent 1px 3px)" }} />
                </div>
                <Transmission index={open} mode="static" onClose={close} onGo={go} />
              </div>
            )}

            {/* Out through the gate, into the white of the contact page */}
            {room.id === "gate" && <div aria-hidden className="absolute inset-x-0 bottom-0 h-[38%] bg-linear-to-b from-bone/0 to-bone" />}
          </div>
        );
      })}
    </section>
  );
}
