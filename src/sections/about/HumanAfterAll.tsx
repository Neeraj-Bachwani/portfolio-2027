"use client";

import { useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { createAsciiHeadline } from "@/sections/hero/asciiHeadline";

// Sized by width and height, so all three lines always fit the screen.
const SIZE = "text-[min(24vw,24svh)] md:text-[min(17.5vw,26svh)]";

/** The three lines. `copy` is the duplicate printed on the paper layer. */
function Lines({ copy = false }: { copy?: boolean }) {
  const h = copy ? {} : { "data-headline": "" };
  return (
    <>
      <span {...h} data-line="0" className="block origin-center">
        Human
      </span>
      <span {...h} data-line="1" className="block origin-left pl-[16vw] md:pl-[14vw]">
        After
      </span>
      <span {...h} data-line="2" className="block origin-bottom pl-[5vw]">
        All
        <span
          data-period={copy ? undefined : ""}
          className="ml-[0.03em] inline-block h-[0.13em] w-[0.13em] bg-signal align-baseline"
        />
      </span>
    </>
  );
}

/** Same box as the live headline, so the paper copy lands in exact register. */
function Block({ copy = false }: { copy?: boolean }) {
  return (
    <div className="relative">
      <p data-hal-meta={copy ? undefined : ""} className={`annotation mb-4 md:mb-6 ${copy ? "invisible" : ""}`}>
        <span className="text-signal">[END_OF_SPECIMEN]</span> {"//"} Chrome_00 → Human_01
      </p>
      <div className="relative">
        {!copy && (
          <p
            data-hal-plate
            aria-hidden="true"
            className={`display pointer-events-none absolute inset-0 ${SIZE} leading-[0.8] text-signal mix-blend-screen select-none`}
          >
            <Lines copy />
          </p>
        )}
        {copy ? (
          <div data-ink className={`display relative ${SIZE} leading-[0.8] text-ink`}>
            <Lines copy />
          </div>
        ) : (
          <h2 data-hal-title className={`display relative ${SIZE} leading-[0.8] text-bone`}>
            <Lines />
          </h2>
        )}
      </div>
      <div data-hal-rule={copy ? undefined : ""} className={`mt-6 h-px w-[38vw] origin-left bg-signal ${copy ? "invisible" : ""}`} />
    </div>
  );
}

/**
 * HUMAN AFTER ALL: the hinge between the digital specimen and the printed
 * magazine. One short pin (200svh of scroll), scrubbed and fully reversible:
 *
 *   darkness → residual glyphs drift together into the three lines →
 *   each line burns out of ASCII with its own kinetic entrance (HUMAN
 *   stretched tall, AFTER compressed from the side, ALL rising off the
 *   baseline) → the phrase breathes while the crimson plate settles into
 *   register → a halftone ink flood spreads from the crimson full stop and
 *   turns the screen into paper (the type prints in ink) → the printed lines
 *   lift off as the magazine slides in over them.
 */
export function HumanAfterAll() {
  const section = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();

  useGSAP(
    () => {
      const root = section.current!;
      const q = gsap.utils.selector(root);
      const h2 = root.querySelector<HTMLElement>("[data-hal-title]")!;
      const period = root.querySelector<HTMLElement>("[data-period]")!;
      const paper = root.querySelector<HTMLElement>("[data-paper]")!;
      const fringe = root.querySelector<HTMLCanvasElement>("[data-fringe]")!;
      const ascii = createAsciiHeadline(h2, { perLine: true });
      const tick = () => ascii.render();
      const live = (on: boolean) => (on && !reducedMotion ? gsap.ticker.add(tick) : gsap.ticker.remove(tick));
      const lines = q("[data-hal-title] [data-line]");
      const ink = q("[data-ink] [data-line]");

      // ---- Halftone ink flood, spreading from the full stop ----
      const flood = { p: 0 };
      const ctx = fringe.getContext("2d")!;
      const PAPER = getComputedStyle(document.documentElement).getPropertyValue("--color-paper").trim() || "#e6e3dc";
      let ox = 0, oy = 0, R = 1, W = 1;
      const drawFlood = () => {
        const r = flood.p * (R + W) - W * 0.4; // the dot fringe leads the solid edge
        paper.style.clipPath = r > 0 ? `circle(${r.toFixed(1)}px at ${ox}px ${oy}px)` : "circle(0px at 50% 50%)";
        ctx.clearRect(0, 0, fringe.width, fringe.height);
        if (flood.p <= 0 || flood.p >= 1) return;
        ctx.fillStyle = PAPER;
        const cell = 13;
        // One path, one fill: same opaque colour, so the union of the dots is
        // pixel-for-pixel what thousands of separate fills drew.
        ctx.beginPath();
        for (let y = cell / 2; y < fringe.height; y += cell) {
          for (let x = cell / 2; x < fringe.width; x += cell) {
            const dx = x - ox, dy = y - oy;
            const a = Math.atan2(dy, dx);
            // Ragged, ink-like edge rather than a perfect circle.
            const d = Math.hypot(dx, dy) - W * 0.18 * (Math.sin(a * 5 + 1.3) * 0.5 + Math.sin(a * 11 - 0.4) * 0.35);
            const t = (d - r) / W;
            if (t < 0 || t > 1) continue;
            const rad = cell * 0.74 * Math.pow(1 - t, 1.4);
            if (rad < 0.5) continue;
            ctx.moveTo(x + rad, y);
            ctx.arc(x, y, rad, 0, Math.PI * 2);
          }
        }
        ctx.fill();
      };
      const measure = () => {
        const s = paper.getBoundingClientRect();
        // Untransformed position of the full stop (its line may be mid-animation).
        let x = period.offsetWidth / 2, y = period.offsetHeight / 2;
        let n: HTMLElement | null = period;
        while (n && n !== paper.parentElement) {
          x += n.offsetLeft;
          y += n.offsetTop;
          n = n.offsetParent as HTMLElement | null;
        }
        ox = x;
        oy = y;
        R = Math.hypot(Math.max(ox, s.width - ox), Math.max(oy, s.height - oy));
        W = Math.max(s.width, s.height) * 0.28;
        fringe.width = s.width;
        fringe.height = s.height;
        drawFlood();
      };

      gsap.set(q("[data-hal-plate]"), { x: 18, y: -10, autoAlpha: 0 });
      gsap.set(q("[data-hal-rule]"), { scaleX: 0 });
      gsap.set(q("[data-hal-meta], [data-hal-grain]"), { autoAlpha: 0 });
      gsap.set(lines[0], { scaleY: 1.9, clipPath: "inset(46% 0% 46% 0%)" });
      gsap.set(lines[1], { scaleX: 0.55, xPercent: 18, clipPath: "inset(0% 0% 0% 100%)" });
      gsap.set(lines[2], { scaleY: 0.2, clipPath: "inset(100% 0% 0% 0%)" });
      const open = "inset(-12% -4% -12% -4%)";

      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: root,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.6,
            onToggle: (self) => live(self.isActive),
            onRefresh: measure,
          },
        })
        // Darkness; residual glyphs drift together.
        .to(q("[data-hal-grain]"), { autoAlpha: 1, duration: 8 }, 0)
        .to(ascii.state, { build: 1, duration: 50, ease: "power1.out", onUpdate: ascii.render }, 4)
        .to(q("[data-hal-meta]"), { autoAlpha: 1, duration: 10 }, 22)
        // HUMAN: stretched tall, snapping down to size.
        .to(ascii.state.lines, { 0: 1, duration: 18, onUpdate: ascii.render }, 36)
        .to(lines[0], { scaleY: 1, clipPath: open, duration: 20, ease: "expo.out" }, 38)
        // AFTER: compressed, opening from the right.
        .to(ascii.state.lines, { 1: 1, duration: 18, onUpdate: ascii.render }, 48)
        .to(lines[1], { scaleX: 1, xPercent: 0, clipPath: open, duration: 22, ease: "expo.out" }, 50)
        // ALL.: rising off the baseline.
        .to(ascii.state.lines, { 2: 1, duration: 18, onUpdate: ascii.render }, 60)
        .to(lines[2], { scaleY: 1, clipPath: open, duration: 20, ease: "expo.out" }, 62)
        // Breathe: the crimson plate slides into register, the rule draws.
        .to(q("[data-hal-plate]"), { autoAlpha: 0.85, duration: 6 }, 78)
        .to(q("[data-hal-plate]"), { x: 3, y: -2, autoAlpha: 0.3, duration: 26, ease: "power2.out" }, 84)
        .to(q("[data-hal-rule]"), { scaleX: 1, duration: 22, ease: "power2.inOut" }, 82)
        .to(period, { scale: 1.7, duration: 7, ease: "power2.out", yoyo: true, repeat: 1 }, 102)
        .to(q("[data-hal-plate], [data-hal-rule], [data-hal-meta]"), { autoAlpha: 0, duration: 10 }, 108)
        // Digital becomes print.
        .to(flood, { p: 1, duration: 46, ease: "power2.in", onUpdate: drawFlood }, 112)
        // The printed lines lift off as the magazine slides in.
        .fromTo(ink[0], { yPercent: 0, scaleY: 1 }, { immediateRender: false, yPercent: -60, scaleY: 0, transformOrigin: "50% 0%", duration: 26, ease: "power3.in" }, 158)
        .fromTo(ink[1], { clipPath: "inset(0% 0% 0% 0%)", xPercent: 0 }, { immediateRender: false, clipPath: "inset(0% 100% 0% 0%)", xPercent: -12, duration: 26, ease: "power3.in" }, 164)
        .fromTo(ink[2], { yPercent: 0, scaleY: 1 }, { immediateRender: false, yPercent: 50, scaleY: 0, transformOrigin: "50% 100%", duration: 24, ease: "power3.in" }, 170)
        .set({}, {}, 200);

      // The nav switches to dark ink while it sits over paper.
      const nav = document.querySelector<HTMLElement>("[data-site-nav]");
      ScrollTrigger.create({
        trigger: root,
        start: () => `top top-=${window.innerHeight * 1.58}`,
        endTrigger: document.getElementById("about-magazine"), // an element: selector text would be scoped to this section
        end: "bottom top",
        onToggle: (self) => nav?.toggleAttribute("data-on-paper", self.isActive),
      });

      document.fonts.ready.then(() => ScrollTrigger.refresh());
      measure();

      return () => {
        live(false);
        ascii.destroy();
        nav?.removeAttribute("data-on-paper");
      };
    },
    { scope: section, dependencies: [reducedMotion], revertOnUpdate: true },
  );

  return (
    <section ref={section} id="about" aria-label="Human after all" className="pointer-events-none relative -mt-[100svh] h-[300svh]">
      <div className="sticky top-0 h-svh overflow-hidden">
        {/* Transparent until the act begins (it overlaps the hero's dark tail). */}
        <div data-hal-grain aria-hidden="true" className="grain absolute inset-0 overflow-hidden bg-void" />

        <div className="absolute inset-0 flex items-center px-(--grid-gutter)">
          <Block />
        </div>

        {/* Halftone dots leading the ink flood. */}
        <canvas data-fringe aria-hidden="true" className="absolute inset-0 h-full w-full" />

        {/* The printed page: paper with the headline in ink, revealed by the flood. */}
        <div
          data-paper
          aria-hidden="true"
          className="grain absolute inset-0 flex items-center overflow-hidden bg-paper px-(--grid-gutter)"
          style={{ clipPath: "circle(0px at 50% 50%)" }}
        >
          <Block copy />
        </div>
      </div>
    </section>
  );
}
