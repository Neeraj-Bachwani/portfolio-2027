"use client";

import { Component, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode, type RefObject } from "react";
import type { ShowProps } from "@/components/canvas/Show";
import { builtState } from "@/lib/builtState";
import { depot } from "@/lib/depot";
import { device, type Tier } from "@/lib/device";
import { aim, endState } from "@/lib/endState";
import { hear, Roll } from "@/lib/frames";
import { gsap } from "@/lib/gsap";
import { persist } from "@/lib/persist";
import { filesOf, FINALE, SHRINE } from "@/lib/scenery";

const PLACES = {
  work: { parts: SHRINE, load: () => import("@/components/canvas/built/BuiltCanvas"), state: builtState, goal: () => builtState.scroll },
  end: { parts: FINALE, load: () => import("@/components/canvas/end/EndCanvas"), state: endState, goal: aim },
};

/** If the graphics context or the runtime fails, the section shows its photographs instead. */
class Fallback extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Props = {
  name: keyof typeof PLACES;
  /** Null until it is known what this device should be given. */
  tier: Tier | null;
  section: RefObject<HTMLElement | null>;
  onFail: () => void;
  onSlow: () => void;
  /** A photograph has been standing in for a while now, or no longer is. */
  onWait?: (waiting: boolean) => void;
};

/** Seconds in which a photograph comes up, and in which it makes way for the live picture. */
const UP = 0.2;
const DOWN = 0.5;
const PATIENCE = 1.2;

/**
 * The picture behind a section: its live world, and over it a photograph of
 * the same place for as long as the world can't draw that yet (lib/live).
 *
 * Everything the world needs is asked for as soon as the page is there, and
 * comes when it is its turn (lib/depot); the canvas exists long before anybody
 * gets here, and is only drawn to while they are.
 */
export function Place({ name, tier, section, onFail, onSlow, onWait }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [Scene, setScene] = useState<ComponentType<ShowProps> | null>(null);
  const [near, setNear] = useState(false);
  const [active, setActive] = useState(false);
  const [life, setLife] = useState(0);
  const here = useRef({ active: false, seen: false });

  useEffect(() => {
    if (!tier) return;
    const { parts, load } = PLACES[name];
    for (const p of parts) for (const file of filesOf(p, tier)) depot.stock(file, [p]);
    return persist(
      () => depot.fetch(parts, load),
      (m) => void depot.make(parts, () => setScene(() => m.default)),
    );
  }, [name, tier]);

  useEffect(() => {
    const el = section.current!;
    const watch = (margin: string, on: (inside: boolean) => void) => {
      const io = new IntersectionObserver((e) => on(e[e.length - 1].isIntersecting), { rootMargin: margin });
      io.observe(el);
      return io;
    };
    const all = [
      watch("35% 0px", (on) => setActive((here.current.active = on))),
      watch("0px", (on) => void (here.current.seen = on)),
      // Little memory: only the place they are in, or just about to be.
      watch(device().tight ? "200% 0px" : "100000% 0px", setNear),
    ];
    return () => all.forEach((io) => io.disconnect());
  }, [section]);

  useEffect(() => {
    const { state, goal } = PLACES[name];
    const { live } = state;
    const { style } = box.current!;
    const roll = new Roll(box.current!, name);
    let since = 0;
    let told = false;
    let was = -1;
    const tick = (_: number, ms: number) => {
      const { active, seen } = here.current;
      const want = goal();
      // Covered, it gets two pictures to settle before anybody sees it.
      const able = active && !!live.can?.(want) && (live.over < 1 || live.drawn > 1);
      const step = Math.min(ms, 100) / 1000 / (able ? -DOWN : UP);
      const before = live.over;
      live.over = seen ? Math.min(1, Math.max(0, live.over + step)) : able ? 0 : 1;
      if (live.over >= 1) {
        if (before < 1 || !active) live.drawn = 0;
        // This is what they see now, so this is where they are: for the words, the telephone and the ears.
        state.shown = want;
        hear(state.ear, name, want);
      }
      if (live.over > 0) roll.show(able ? state.shown : want);
      if (live.over !== was) {
        was = live.over;
        style.visibility = was > 0 ? "visible" : "hidden";
        style.opacity = String(was * was * (3 - 2 * was));
      }
      since = seen && live.over >= 1 ? since + ms / 1000 : 0;
      if (since > PATIENCE !== told) onWait?.((told = since > PATIENCE));
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      roll.dispose();
    };
  }, [name, onWait]);

  // Phones take the graphics card away under memory pressure or in the background. Start again, unless it keeps happening.
  const losses = useRef<number[]>([]);
  const lost = useCallback(() => {
    const now = performance.now();
    losses.current = [...losses.current.filter((t) => now - t < 90_000), now];
    if (losses.current.length > 2) onFail();
    else setLife((n) => n + 1);
  }, [onFail]);

  return (
    <>
      {Scene && near && tier && (
        <Fallback key={life} onFail={onFail}>
          <div className="absolute inset-0">
            <Scene tier={tier} active={active} onLost={lost} onFail={onFail} onSlow={onSlow} />
          </div>
        </Fallback>
      )}
      <div ref={box} aria-hidden className="stand-in" />
    </>
  );
}
