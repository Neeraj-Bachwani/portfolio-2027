"use client";

import { Component, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useHeroCapabilities } from "@/hooks/useHeroCapabilities";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { audio } from "@/lib/audio/engine";
import { hero } from "@/lib/audio/hero";
import { heroState, HERO_INTRO_EVENT } from "@/lib/heroState";
import { boot, onBootDone, type BootTask } from "@/lib/boot";
import { asset } from "@/lib/asset";
import { device } from "@/lib/device";
import { loadBustBuffer } from "@/lib/heroAssets";
import { loadHeroRuntime, type HeroRuntime } from "@/lib/heroRuntime";
import { persist } from "@/lib/persist";
import { restoreScramble, scrambleIn } from "@/lib/scramble";
import { gsap, useGSAP } from "@/lib/gsap";
import { HeroOverlay } from "./HeroOverlay";
import { createAsciiHeadline } from "./asciiHeadline";

// The scene's code starts downloading as soon as this file runs, while React is still going over the page.
if (typeof window !== "undefined" && device().webgl) loadHeroRuntime().catch(() => {}); // reported below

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
  // Mounted by hand once its code is here: a lazy component would be held back by React's fallback throttle (300 ms).
  const [HeroCanvas, setHeroCanvas] = useState<HeroRuntime["default"] | null>(null);
  /** The scene is drawing: true from just before the boot screen leaves, unless something went wrong or the visitor didn't wait. */
  const [live, setLive] = useState(false);
  const revealed = useSyncExternalStore(boot.subscribe, () => boot.get().done, () => false);
  const slow = useSyncExternalStore(boot.subscribe, () => boot.get().slow, () => false);
  const failed = useSyncExternalStore(
    boot.subscribe,
    () => (["runtime", "model"] as const).some((t) => boot.get().tasks[t].status === "fail"),
    () => false,
  );
  // The still stands in for a scene that can't be drawn, isn't ready yet (fetched
  // while a slow boot is still going on) or was taken away by the browser.
  const still = caps.webgl === false || slow || (revealed && !live);

  // Without a model or runtime there's no scene to wait for: the still is ready now.
  useEffect(() => {
    if (failed) boot.ok("scene", "STILL IMAGE");
  }, [failed]);

  // Tell the boot screen what this visit waits for.
  useEffect(() => {
    if (caps.webgl === null) return;
    const tasks: BootTask[] = ["fonts"];
    if (caps.webgl) tasks.push("runtime", "model", "scene");
    boot.plan(tasks);
    if (!caps.webgl) return;
    loadBustBuffer().catch(() => {}); // reported to the boot screen
    return persist(
      loadHeroRuntime,
      (m) => {
        boot.ok("runtime");
        setHeroCanvas(() => m.default);
      },
      () => boot.fail("runtime", "UNAVAILABLE"),
    );
  }, [caps.webgl]);

  // Pause rendering when the hero is off screen.
  const near = useRef(true);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const seen = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: "100px" });
    const heard = new IntersectionObserver(([e]) => (near.current = e.isIntersecting), { rootMargin: "100% 0px" });
    seen.observe(el);
    heard.observe(el);
    // The observer answers a frame late. Jumping back up from far away that frame would
    // still hold the end of the scene, all but dark, so the scroll itself wakes it as well.
    const scrolled = () => {
      if (el.getBoundingClientRect().bottom > -100) flushSync(() => setInView(true));
    };
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      window.removeEventListener("scroll", scrolled);
      seen.disconnect();
      heard.disconnect();
    };
  }, []);

  useEffect(() => {
    const seat = audio.join(hero);
    const tick = (_: number, ms: number) => {
      seat.tick(ms / 1000, heroState.introStarted && heroState.scroll < 0.9 && near.current, near.current);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      seat.leave();
    };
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

      // ---- Entrance (starts as the boot screen hands over) ----
      gsap.set(q("[data-intro]"), { autoAlpha: 0 });

      const intro = gsap.timeline({ paused: true, defaults: { ease: "expo.out" } });
      intro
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
      const stopWaiting = onBootDone(start);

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
        .to(q('[data-scroll="still"]'), { autoAlpha: 0, duration: 0.4 }, 0.5)
        .set({}, {}, 1);

      return () => {
        stopWaiting();
        ascii?.destroy();
        if (section.current) restoreScramble(section.current);
      };
    },
    { scope: section, dependencies: [reducedMotion] },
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
        <div data-scroll="still" aria-hidden className="absolute inset-0">
          {still && <HeroStill />}
        </div>
        {HeroCanvas && (
          <div className={`absolute inset-0 transition-opacity duration-1000 ${live || !revealed ? "" : "opacity-0"}`}>
            <CanvasBoundary onError={() => boot.ok("scene", "STILL IMAGE")}>
              {/* Keeps rendering until the reveal, so shaders are warm even if the page loads scrolled. */}
              <HeroCanvas quality={caps.quality} active={inView || !revealed} onLive={setLive} />
            </CanvasBoundary>
          </div>
        )}
        <HeroOverlay touch={caps.touch} />
      </div>
    </section>
  );
}

/** A failed WebGL context or runtime chunk becomes the still, not a broken page. */
class CanvasBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The sculpture as a still, in the exact place of the live one (.hero-still in globals.css). */
function HeroStill() {
  return (
    <picture>
      <source media="(min-aspect-ratio: 115/100)" srcSet={asset("/stills/hero-wide.webp")} />
      <img src={asset("/stills/hero-tall.webp")} alt="" fetchPriority="high" className="hero-still" />
    </picture>
  );
}
