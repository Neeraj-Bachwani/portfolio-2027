"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/gsap";
import { audio, useSound } from "@/lib/audio/engine";
import { onBootDone } from "@/lib/boot";
import { useExperience } from "@/lib/experience";
import { CtlGlyph } from "./Ctl";

/** Where the mark lives the rest of the time: the sound control in the menu that is showing. */
const home = () => [...document.querySelectorAll<HTMLElement>("[data-site-nav] .sound-toggle")].find((b) => b.getClientRects().length);

/**
 * Asked once on arrival, of whoever has the sound off: the menu's own sound
 * mark, large, in the middle of a dimmed page. Pressing it turns the sound on.
 * A click beside it, a scroll or a key lets it go. Either way it travels back
 * to the menu, where it can be pressed at any time.
 *
 * `data-invite` on <html> says where the mark is: "out" (here), "home" (just
 * landed), or absent.
 */
export function SoundInvite() {
  const [open, setOpen] = useState(false);
  const [pressed, setPressed] = useState(false);
  const sound = useSound();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);
  const cinematic = useExperience() === "cinematic";

  useEffect(
    () =>
      onBootDone(() => {
        if (audio.wanted()) return; // asked and answered on an earlier visit: the menu's mark waits for the first tap
        document.documentElement.dataset.invite = "out";
        setOpen(true);
      }),
    [],
  );

  const leave = () => {
    const el = root.current;
    if (!el || leaving.current) return;
    leaving.current = true;
    const mark = el.querySelector(".ctl-glyph")!;
    const to = home();
    const target = to?.querySelector(".ctl-glyph")?.getBoundingClientRect();
    if (document.activeElement === button.current) to?.focus({ preventScroll: true });
    const html = document.documentElement;
    const tl = gsap.timeline({
      delay: audio.wanted() ? 0.4 : 0, // long enough to see the bars rise
      onComplete: () => {
        html.dataset.invite = "home";
        window.setTimeout(() => delete html.dataset.invite, 900);
        setOpen(false);
      },
    });
    el.dataset.leaving = "";
    tl.to(el.querySelector(".invite-words"), { autoAlpha: 0, duration: 0.28, ease: "power2.out" }, 0);
    if (cinematic && target?.width) {
      const from = mark.getBoundingClientRect();
      tl.to(el.querySelector(".invite-dark"), { autoAlpha: 0, duration: 0.95, ease: "power2.inOut" }, 0.05);
      // across first, then up: a curve, not a straight line
      tl.to(mark, { x: target.x + target.width / 2 - from.x - from.width / 2, duration: 0.95, ease: "power3.inOut" }, 0.08);
      tl.to(mark, { y: target.y + target.height / 2 - from.y - from.height / 2, scale: target.width / from.width, duration: 0.95, ease: "power4.inOut" }, 0.08);
    } else tl.to(el, { autoAlpha: 0, duration: 0.35, ease: "none" }, 0);
  };
  const go = useRef(leave);
  useEffect(() => {
    go.current = leave;
  });

  // Nothing here holds anyone up: going on in any way is an answer.
  useEffect(() => {
    if (!open) return;
    const away = () => go.current();
    const from = window.scrollY;
    const scrolled = () => Math.abs(window.scrollY - from) > window.innerHeight * 0.08 && away();
    const key = (e: KeyboardEvent) => {
      if (/^(Tab|Shift|Control|Alt|Meta)$/.test(e.key)) return;
      if (document.activeElement === button.current && (e.key === "Enter" || e.key === " ")) return;
      away();
    };
    const quiet = { passive: true } as const;
    window.addEventListener("wheel", away, quiet);
    window.addEventListener("touchmove", away, quiet);
    window.addEventListener("scroll", scrolled, quiet);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("wheel", away);
      window.removeEventListener("touchmove", away);
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div ref={root} role="region" aria-label="Sound" className="invite" data-cinematic={cinematic} onClick={leave}>
      <div className="invite-dark" />
      <button
        ref={button}
        type="button"
        data-sound={sound}
        data-lit={sound === "on"}
        data-pressed={pressed || undefined}
        className="invite-button"
        onClick={() => {
          if (leaving.current) return;
          audio.press();
          setPressed(true);
        }}
      >
        <CtlGlyph glyph="sound" />
        <span className="invite-words">
          <span className="invite-say">this website is best with sound.</span>{" "}
          <span className="invite-how">
            <span className="by-key">click here to turn it on.</span>
            <span className="by-touch">tap here to turn it on.</span>
          </span>
        </span>
      </button>
    </div>
  );
}
