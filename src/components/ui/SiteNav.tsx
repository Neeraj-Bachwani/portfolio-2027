"use client";

import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { heroState, HERO_INTRO_EVENT } from "@/lib/heroState";
import { restoreScramble, scrambleIn } from "@/lib/scramble";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { SoundNote, SoundToggle } from "./SoundToggle";

// Section anchors; the sections themselves arrive in later phases.
const LINKS = [
  { n: "01", label: "About", href: "#about" },
  { n: "02", label: "Work", href: "#work" },
  { n: "03", label: "Contact", href: "#contact" },
];

const mono = "font-mono text-micro uppercase tracking-[var(--tracking-mono)]";

/**
 * Minimal site navigation in the specimen-lab language: a mark on the left,
 * indexed links on the right (desktop), a full-screen index on mobile.
 * Joins the hero entrance (fades + ASCII scramble), and links re-scramble on hover.
 */
export function SiteNav() {
  const root = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const reducedMotion = useReducedMotion();

  useGSAP(
    () => {
      const el = root.current!;
      const items = el.querySelectorAll("[data-nav]");
      if (reducedMotion) return;
      gsap.set(items, { autoAlpha: 0, y: 8 });
      const run = () => {
        gsap.to(items, { autoAlpha: 1, y: 0, duration: 1, stagger: 0.06, ease: "expo.out", delay: 0.45 });
        el.querySelectorAll<HTMLElement>("[data-scramble]").forEach((s, i) => scrambleIn(s, { delay: 0.5 + i * 0.07 }));
      };
      if (heroState.introStarted) run();
      else window.addEventListener(HERO_INTRO_EVENT, run, { once: true });
      return () => {
        window.removeEventListener(HERO_INTRO_EVENT, run);
        restoreScramble(el);
      };
    },
    { scope: root, dependencies: [reducedMotion] },
  );

  // Escape closes the mobile index.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const hover = (e: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const label = e.currentTarget.querySelector<HTMLElement>("[data-label]");
    if (label && !gsap.isTweening(label)) scrambleIn(label, { duration: 0.35 });
  };

  const link = "pointer-events-auto outline-none transition-colors focus-visible:text-bone focus-visible:underline";

  return (
    <header ref={root} data-site-nav className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-start justify-between p-(--grid-gutter)">
      <a href="#" data-nav className={`${mono} ${link} text-bone/85 hover:text-bone`} onPointerEnter={hover}>
        <span data-scramble>
          N.B. <span className="text-smoke">{"//"}</span> <span data-label>Specimen_00</span>
        </span>
      </a>

      {/* Desktop: indexed links */}
      <nav aria-label="Primary" className="hidden md:block">
        <ul className={`${mono} flex items-start gap-8`}>
          {LINKS.map((l) => (
            <li key={l.href} data-nav>
              <a href={l.href} className={`${mono} ${link} group text-fog hover:text-bone`} onPointerEnter={hover} onFocus={hover}>
                <span data-scramble>
                  <span className="text-signal">[{l.n}]</span> <span data-label>{l.label}</span>
                </span>
              </a>
            </li>
          ))}
          <li data-nav className="relative">
            <SoundToggle className={mono}>
              <SoundNote />
            </SoundToggle>
          </li>
          <li data-nav aria-hidden className={`${mono} text-smoke`}>
            <span className="text-signal">[•]</span> 2027
          </li>
        </ul>
      </nav>

      {/* Mobile: sound, toggle + full-screen index */}
      <div className="relative flex items-start gap-5 md:hidden">
      <div data-nav className="relative">
        <SoundToggle label={false}>
          <SoundNote />
        </SoundToggle>
      </div>
      <button
        type="button"
        data-nav
        aria-expanded={open}
        aria-controls="site-index"
        onClick={() => setOpen((o) => !o)}
        className={`${mono} ${link} relative z-10 text-bone/85`}
      >
        {open ? "Close" : "Menu"} <span className="text-signal">{open ? "[×]" : "[+]"}</span>
      </button>
      </div>

      <div
        id="site-index"
        hidden={!open}
        className="pointer-events-auto fixed inset-0 overscroll-contain bg-void/96 backdrop-blur-sm md:hidden"
        style={{ touchAction: "none" }}
      >
        <nav aria-label="Primary" className="flex h-full flex-col justify-center gap-6 px-(--grid-gutter)">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="group flex items-baseline gap-4 outline-none">
              <span className={`${mono} text-signal`}>[{l.n}]</span>
              <span className="display text-giant leading-none text-bone group-focus-visible:underline">{l.label}</span>
            </a>
          ))}
          <p className={`${mono} mt-8 text-smoke`}>45.019° N — 0x00_CORE</p>
        </nav>
      </div>
    </header>
  );
}
