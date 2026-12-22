import type { Transmission } from "@/content/projects";
import { builtDom, builtState } from "@/lib/builtState";
import { gsap, SplitText } from "@/lib/gsap";

type TL = gsap.core.Timeline;
type Style = Transmission["style"];

const HIDE_R = "inset(-20% 100% -20% -2%)"; // everything leaves the glass, on the left, and goes back into it
const SHOW = "inset(-20% -20% -20% -2%)";

/** Runs `cue` once the camera is this settled, or after `late` seconds whatever it does. Returns a cancel. */
export function onArrive(level: number, late: number, cue: () => void) {
  const t0 = performance.now();
  const tick = () => {
    if (builtState.arrive < level && performance.now() - t0 < late * 1000) return;
    gsap.ticker.remove(tick);
    cue();
  };
  gsap.ticker.add(tick);
  return () => gsap.ticker.remove(tick);
}

/** The name. Each style has its own way of coming into being. */
const TITLE: Record<Style, (tl: TL, q: gsap.utils.SelectorFunc) => void> = {
  // three strips of the same line run at different times, then fall into step
  sync(tl, q) {
    tl.fromTo(q(".tx-strip"), { xPercent: (i) => [-104, 104, -104][i] }, { xPercent: (i) => [-9, 6, -4][i], duration: 0.42, ease: "power3.out", stagger: 0.05 }, 0)
      .to(q(".tx-strip"), { xPercent: 0, duration: 0.2, ease: "steps(3)", stagger: 0.07 }, 0.44);
  },
  // the dot matrix is written column by column; the solid word stands up from the horizon
  pixel(tl, q) {
    tl.fromTo(q("[data-line='0'] .tx-ink"), { clipPath: HIDE_R }, { clipPath: SHOW, duration: 0.5, ease: "steps(15)" }, 0)
      .fromTo(q("[data-line]:not([data-line='0']) .tx-ink"), { yPercent: 104 }, { yPercent: 0, duration: 0.5, ease: "steps(9)" }, 0.12)
      .fromTo(q(".tx-windows i"), { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: { amount: 0.5, from: "random" } }, 0.25);
  },
  // outline first; then it is poured from the ground up
  draft(tl, q) {
    tl.fromTo(q(".tx-ink"), { clipPath: HIDE_R }, { clipPath: SHOW, duration: 0.5, ease: "power2.inOut", stagger: 0.08 }, 0)
      .fromTo(q(".tx-dim"), { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: "power2.inOut" }, 0.1)
      .fromTo(q(".tx-solid"), { clipPath: "inset(100% -2% 0% -2%)" }, { clipPath: (i) => (i ? "inset(-10% -2% 0% -2%)" : "inset(24% -2% 0% -2%)"), duration: 0.55, ease: "power3.inOut", stagger: -0.1 }, 0.38);
  },
  // two halves come in from opposite sides and overlap
  pair(tl, q) {
    tl.fromTo(q("[data-line='0']"), { xPercent: -46, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.85, ease: "expo.out" }, 0).fromTo(q("[data-line]:not([data-line='0'])"), { xPercent: 60, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.85, ease: "expo.out" }, 0);
  },
  // found by the sweep of a radar that turns around the glass
  survey(tl, q) {
    tl.fromTo(q(".tx-title"), { "--sweep": 0 }, { "--sweep": 100, duration: 0.95, ease: "power1.inOut" }, 0)
      .fromTo(q(".tx-contours path"), { scale: 0.72, transformOrigin: "50% 50%" }, { scale: 1, duration: 1.3, ease: "expo.out", stagger: 0.03 }, 0)
      .set(q(".tx-title"), { "--sweep": 101 });
  },
};

/** The parts list assembles in the manner of its style. */
const PARTS: Record<Style, (tl: TL, li: Element[], q: gsap.utils.SelectorFunc) => void> = {
  sync: (tl, li) => void tl.fromTo(li, { "--on": 0 }, { "--on": 1, duration: 0.3, ease: "power2.out", stagger: 0.035 }, 0).fromTo(li.map((l) => l.children), { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: 0.035 }, 0.12),
  pixel: (tl, li) => void tl.fromTo(li, { scaleY: 0 }, { scaleY: 1, duration: 0.24, ease: "steps(4)", stagger: 0.06 }, 0),
  draft: (tl, li) => void tl.fromTo(li, { clipPath: "inset(-3px 100% 100% -3px)" }, { clipPath: "inset(-3px -3px -3px -3px)", duration: 0.42, ease: "power2.inOut", stagger: 0.05 }, 0),
  pair: (tl, li) => void tl.fromTo(li, { xPercent: (i) => (i % 2 ? 40 : -40), opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.6, ease: "expo.out", stagger: { each: 0.08, grid: [Math.ceil(li.length / 2), 2], axis: "y" } }, 0),
  survey: (tl, li, q) => void tl.fromTo(q(".tx-route"), { clipPath: "inset(0% -5% 100% -5%)" }, { clipPath: "inset(0% -5% 0% -5%)", duration: 0.55, ease: "none" }, 0).fromTo(li, { opacity: 0 }, { opacity: 1, duration: 0.12, stagger: 0.55 / li.length }, 0.05),
};

/** Everything that waits is hidden from the first frame. */
export function prepare(q: gsap.utils.SelectorFunc, first: boolean) {
  gsap.set(q(".tx-title, .tx-copy, .tx-parts, .tx-links, .tx-id"), { autoAlpha: 0 });
  gsap.set(q(".tx-beam i"), { scaleX: 0 });
  gsap.set(q(".tx-numeral"), { autoAlpha: 0 });
  if (first) gsap.set(q("[data-deck]"), { yPercent: 110 });
}

/** At once, while the camera is still travelling: channel number, line, controls. */
export function approach(q: gsap.utils.SelectorFunc, first: boolean, n: number) {
  const tl = gsap.timeline();
  // the number flies out of the glass of the chosen set, wherever that is right now
  const num = q(".tx-numeral")[0];
  const to = num.getBoundingClientRect();
  const set = builtDom.screens[n - 1]?.getBoundingClientRect() ?? to;
  const from = { x: set.x + set.width / 2 - to.x - to.width / 2, y: set.y + set.height / 2 - to.y - to.height / 2, scale: Math.min(1, set.height / to.height) };
  const c = { v: first ? 0 : Math.max(0, n - 1) };
  const digits = q(".tx-id b")[0];
  tl.fromTo(num, { autoAlpha: 1, ...from }, { x: 0, y: 0, scale: 1, duration: 0.8, ease: "power4.out" }, 0)
    .fromTo(q(".tx-numeral .tx-full"), { opacity: 1 }, { opacity: 0, duration: 0.4, ease: "power1.inOut" }, 0.34)
    .set(q(".tx-id"), { autoAlpha: 1 }, 0.12)
    .to(c, { v: n, duration: 0.36, ease: "none", onUpdate: () => void (digits.textContent = (c.v < n ? (c.v * 7.3 + n * 3.1).toFixed(1) : `${n}.0`).padStart(4, "0")), onComplete: () => void (digits.textContent = String(n).padStart(2, "0")) }, 0.12);
  if (first) tl.to(q("[data-deck]"), { yPercent: 0, duration: 0.6, ease: "expo.out" }, 0.2);
  return tl;
}

/** Once the view has settled: line, name, sentence, parts. */
export function decode(q: gsap.utils.SelectorFunc, style: Style) {
  const tl = gsap.timeline();
  const title = gsap.timeline();
  TITLE[style](title, q);
  tl.to(q(".tx-beam i"), { scaleX: 1, duration: 0.6, ease: "expo.inOut" }, 0).set(q(".tx-title"), { autoAlpha: 1 }, 0.06).add(title, 0.06);

  // the sentence, line by line; afterwards it is ordinary text again and can re-wrap
  const copy = q(".tx-copy")[0];
  const split = SplitText.create(q(".tx-lead, .tx-body"), { type: "lines", mask: "lines", aria: "none" });
  tl.set(copy, { autoAlpha: 1 }, 0.4).fromTo(split.lines, { yPercent: 105 }, { yPercent: 0, duration: 0.6, ease: "expo.out", stagger: 0.055, onComplete: () => split.revert() }, 0.4);

  const parts = gsap.timeline();
  PARTS[style](parts, q("[data-part]"), q);
  tl.set(q(".tx-parts"), { autoAlpha: 1 }, 0.62).fromTo(q(".tx-label"), { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0.62).add(parts, 0.66).to(q(".tx-links"), { autoAlpha: 1, duration: 0.3 }, 0.8);
  return tl;
}

/** Back into the glass. Between two channels the controls and the line's socket stay. */
export function disconnect(q: gsap.utils.SelectorFunc, leaving: boolean) {
  const tl = gsap.timeline({ defaults: { duration: 0.17, ease: "power1.in" } });
  tl.to(q(".tx-parts, .tx-links"), { clipPath: HIDE_R, startAt: { clipPath: SHOW } }, 0)
    .to(q(".tx-copy"), { clipPath: HIDE_R, startAt: { clipPath: SHOW } }, 0.02)
    .to(q(".tx-title"), { clipPath: HIDE_R, startAt: { clipPath: SHOW } }, 0.05)
    .to(q(".tx-id"), { autoAlpha: 0, duration: 0.05 }, 0.1)
    .to(q(".tx-numeral"), { xPercent: -60, scale: 0.5, autoAlpha: 0, duration: 0.22 }, 0)
    .to(q(".tx-beam i"), { scaleX: 0, duration: 0.18, ease: "power3.in" }, 0.1);
  if (leaving) tl.to(q("[data-deck]"), { yPercent: 110, duration: 0.26, ease: "power2.in" }, 0).to(q(".tx-shade"), { opacity: 0, duration: 0.3, ease: "none" }, 0.1);
  return tl;
}
