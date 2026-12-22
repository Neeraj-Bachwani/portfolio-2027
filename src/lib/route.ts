"use client";

import { gsap } from "./gsap";
import { smooth } from "./jump";
import { KIT, PARTS, type Part } from "./scenery";

/**
 * Where the visitor is on the page, how fast they are going, and where that
 * brings them. Whatever is fetched or prepared ahead asks here what comes first
 * (lib/depot). Nothing in here ever changes how the page scrolls.
 */
type Axis = (w: number) => number;
type Name = (typeof KIT)[Part]["axis"];
const axes: Partial<Record<Name, Axis>> = {};
const listeners = new Set<() => void>();

/** Seconds of the present speed that are looked ahead. */
const AHEAD = 0.6;
const HINT = 2500;

let y = 0;
let v = 0;
let aim = 0;
let told = Infinity;
let hint = 0;
let hintUntil = 0;

function tick(_: number, ms: number) {
  const now = window.scrollY;
  const vh = window.innerHeight;
  const dt = Math.max(ms, 1) / 1000;
  const d = now - y;
  y = now;
  // A page that jumps says where the visitor is, not how fast they are.
  if (Math.abs(d) > vh * 1.2) v = 0;
  else v += (d / dt - v) * (1 - Math.exp(-dt * 9));
  const goal = smooth.lenis?.isScrolling ? smooth.lenis.targetScroll : y;
  aim = performance.now() < hintUntil ? hint : goal + v * AHEAD;
  if (Math.abs(aim - told) < vh * 0.3) return;
  told = aim;
  listeners.forEach((l) => l());
}

/** About to press a link to another chapter: that is where they are going. */
function onIntent(e: Event) {
  const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
  const id = a?.getAttribute("href")?.slice(1);
  const to = id && document.getElementById(id);
  if (to) route.toward(to.getBoundingClientRect().top + window.scrollY);
}

let running = false;
function run() {
  if (running) return;
  running = true;
  y = aim = window.scrollY;
  gsap.ticker.add(tick);
  for (const type of ["pointerover", "focusin", "touchstart"]) document.addEventListener(type, onIntent, { passive: true });
}

export const route = {
  /** A section says where on the page each point of it is. Returns a way to take that back. */
  axis(name: Name, at: Axis) {
    run();
    axes[name] = at;
    told = Infinity;
    return () => {
      if (axes[name] === at) delete axes[name];
    };
  },
  /** Called whenever the visitor is heading somewhere else than before. */
  on(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  /** They are about to press something that leads there. */
  toward(to: number) {
    hint = to;
    hintUntil = performance.now() + HINT;
  },
  /** Screens scrolled so far. */
  gone: () => (running ? y : window.scrollY) / window.innerHeight,
  /** Screens per second, up or down. */
  speed: () => Math.abs(v) / window.innerHeight,
  /** Screens between where they are heading and a point of a section. */
  away: (name: Name, w: number) => {
    const at = axes[name];
    return at ? Math.abs(at(w) - (running ? aim : window.scrollY)) / window.innerHeight : 50 + w;
  },
};

/**
 * How soon a part will be needed, in screens of scrolling: 0 where the visitor
 * is, or is about to be. What lies behind them counts for more than what lies ahead.
 */
export function rank(part: Part) {
  const { axis, from, to } = KIT[part];
  const order = PARTS.indexOf(part) * 0.01; // the same distance: in walking order
  const at = axes[axis];
  if (!at) return 50 + order;
  const vh = window.innerHeight;
  const a = at(from) - (from === 0 ? vh : 0); // it slides in from below
  const b = at(to) + (to >= 1 ? vh : 0);
  const d = aim < a ? a - aim : aim > b ? aim - b : 0;
  const behind = d > 0 && (aim > b ? v >= 0 : v < 0);
  return (d / vh) * (behind ? 1.7 : 1) + order;
}
export const soonest = (parts: readonly Part[]) => Math.min(...parts.map(rank));
