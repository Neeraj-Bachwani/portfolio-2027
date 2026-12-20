"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { HeroCanvas } from "@/components/canvas/SceneLoader";
import { useHeroCapabilities } from "@/hooks/useHeroCapabilities";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { heroState, HERO_INTRO_EVENT, HERO_READY_EVENT } from "@/lib/heroState";
import { restoreScramble, scrambleIn } from "@/lib/scramble";
import { gsap, useGSAP } from "@/lib/gsap";
import { HeroOverlay } from "./HeroOverlay";
import { createAsciiHeadline } from "./asciiHeadline";

/**
 * Hero section: a 300svh scroll track with a sticky full-screen stage.
 * Owns input (drag / hover / keyboard), the GSAP entrance and the
 * ScrollTrigger timeline. The 3D scene reads the results from heroState.
 */
export function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const caps = useHeroCapabilities();
  const reducedMotion = useReducedMotion();
  const [inView, setInView] = useState(true);
  const [grabbing, setGrabbing] = useState(false);
  const lastPos = useRef({ x: 0, y: 0 });

  // Pause rendering when the hero is off screen.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Mouse hover → look direction (window-wide, so overlay text doesn't block it).
  useEffect(() => {
    const onMove = (e: globalThis.PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      heroState.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      heroState.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      heroState.hasHover = true;
    };
    const onLeave = () => (heroState.hasHover = false);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  // Drag to rotate (mouse + touch). touch-action: pan-y keeps vertical page
  // scrolling on phones while horizontal swipes rotate the sculpture.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPos.current = { x: e.clientX, y: e.clientY };
    heroState.dragging = true;
    heroState.lastInput = heroState.glitchKick = performance.now();
    setGrabbing(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!heroState.dragging) return;
    heroState.drag.dx += e.clientX - lastPos.current.x;
    heroState.drag.dy += e.clientY - lastPos.current.y;
    lastPos.current = { x: e.clientX, y: e.clientY };
    heroState.lastInput = performance.now();
  };
  const endDrag = () => {
    heroState.dragging = false;
    heroState.lastInput = performance.now();
    setGrabbing(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 40;
    const map: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const d = map[e.key];
    if (!d) return;
    e.preventDefault();
    // Treat as a short drag impulse so it gets the same inertia and limits.
    heroState.dragging = true;
    heroState.drag.dx += d[0];
    heroState.drag.dy += d[1];
    heroState.lastInput = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(() => (heroState.dragging = false)));
  };

  useGSAP(
    () => {
      const q = gsap.utils.selector(section);
      heroState.intro = 0;
      heroState.scroll = 0;
      heroState.reducedMotion = reducedMotion;

      // ---- Entrance (starts once the model is on the GPU) ----
      gsap.set(q("[data-intro]"), { autoAlpha: 0 });

      const intro = gsap.timeline({ paused: true, defaults: { ease: "expo.out" } });
      intro
        .to(q("[data-loader]"), { autoAlpha: 0, duration: 0.5, ease: "power2.out" }, 0)
        .to(heroState, { intro: 1, duration: 3, ease: "power2.inOut" }, 0.1)
        .to(q('[data-intro="chrome"]'), { autoAlpha: 1, y: 0, duration: 1, stagger: 0.06, startAt: { y: 8 } }, 0.5)
        .to(q('[data-intro="rings"]'), { autoAlpha: 1, scale: 1, rotate: 0, duration: 2, startAt: { scale: 0.7, rotate: -40 } }, 1.2)
        .to(q('[data-intro="marker"]'), { autoAlpha: 1, duration: 0.3, stagger: 0.12 }, 1.9)
        .to(q('[data-intro="line"]'), { autoAlpha: 1, duration: 0.6, stagger: 0.12 }, 2.0)
        .to(q('[data-intro="label"]'), { autoAlpha: 1, x: 0, duration: 1, stagger: 0.12, startAt: { x: 12 } }, 2.1);

      // Headline: built from ASCII glyphs, then resolved into the solid type.
      const h1 = q("h1")[0] as HTMLElement | undefined;
      const ascii = !reducedMotion && h1 ? createAsciiHeadline(h1) : null;
      if (ascii) {
        intro
          .to(ascii.state, { build: 1, duration: 1.8, ease: "power2.out", onUpdate: ascii.render }, 0.5)
          .to(ascii.state, { resolve: 1, duration: 2.0, ease: "power1.inOut", onUpdate: ascii.render, onComplete: ascii.finish }, 2.4);
      }

      // ASCII scramble on the small technical text, riding the fades above.
      if (!reducedMotion) {
        q("[data-scramble]:not([data-scramble=label])").forEach((el, i) => intro.add(scrambleIn(el), 0.5 + i * 0.07));
        q("[data-scramble=label]").forEach((el, i) => intro.add(scrambleIn(el), 2.15 + i * 0.1));
      }

      const start = () => {
        heroState.introStarted = true;
        window.dispatchEvent(new Event(HERO_INTRO_EVENT));
        if (reducedMotion) intro.progress(1);
        else intro.play();
      };
      if (caps.webgl === false) start();
      window.addEventListener(HERO_READY_EVENT, start, { once: true });

      // ---- Scroll: exit sequence (DE_CONSTRUCT) ----
      // Timeline length is 1, so positions below are hero scroll progress and
      // line up with HERO.exit (heroConfig), which the 3D scene reads.
      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: section.current,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.8,
            onUpdate: (self) => (heroState.scroll = self.progress),
          },
        })
        .to(q('[data-scroll="headline"]'), { yPercent: -40, autoAlpha: 0, duration: 0.16 }, 0)
        .to(q('[data-scroll="annotations"]'), { autoAlpha: 0, duration: 0.1 }, 0.02)
        .to(q('[data-scroll="chrome"]'), { autoAlpha: 0, duration: 0.12 }, 0.04)
        .to(q('[data-scroll="rings"]'), { scale: 1.6, autoAlpha: 0, duration: 0.3 }, 0)
        .set({}, {}, 1);

      return () => {
        window.removeEventListener(HERO_READY_EVENT, start);
        ascii?.destroy();
        if (section.current) restoreScramble(section.current);
      };
    },
    { scope: section, dependencies: [caps.webgl, reducedMotion] },
  );

  return (
    <section ref={section} aria-label="Introduction" className="relative h-[300svh]">
      <div
        ref={stage}
        role="img"
        aria-label="Interactive chrome sculpture of a classical marble portrait with a glowing red band across the eyes. Drag or use arrow keys to rotate."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        className={`sticky top-0 h-svh overflow-hidden bg-void outline-none focus-visible:ring-1 focus-visible:ring-signal/60 focus-visible:ring-inset ${
          grabbing ? "cursor-grabbing" : "cursor-grab"
        }`}
        style={{ touchAction: "pan-y" }}
      >
        {caps.webgl && (
          <div className="absolute inset-0">
            <HeroCanvas quality={caps.quality} active={inView} />
          </div>
        )}
        {caps.webgl === false && <HeroFallback />}
        <HeroOverlay touch={caps.touch} />
      </div>
    </section>
  );
}

/** Shown when WebGL is unavailable: a still of the sculpture. */
function HeroFallback() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 bg-cover bg-[position:68%_50%] opacity-90"
      style={{ backgroundImage: "url(/images/hero-fallback.jpg)" }}
    />
  );
}
