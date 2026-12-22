"use client";

import { useEffect, useRef, useState } from "react";
import { builtState } from "@/lib/builtState";
import { onBootDone } from "@/lib/boot";
import { endState } from "@/lib/endState";
import { useExperience } from "@/lib/experience";
import { gsap } from "@/lib/gsap";
import { heroState } from "@/lib/heroState";
import { ring } from "@/lib/ring";

type Say = {
  /** What is printed once the visitor has been still for a while; empty: only the line. */
  text: string;
  /** How far through this chapter, 0 → 1. */
  at: number;
  /** Dark ink, for a light place. */
  dark?: boolean;
  /** The middle is taken by words: it stands to the left of them. */
  side?: boolean;
  /** Something busy lies behind it: it brings its own ground. */
  plate?: boolean;
  /** Seconds of stillness before it speaks. */
  after?: number;
  /** Something has to be done here, so nothing points downwards. */
  act?: boolean;
};

const rect = (id: string) => document.getElementById(id)?.getBoundingClientRect();
const through = (r: DOMRect, vh: number) => Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));

/** What the page has to say about going on, wherever the visitor is; null where that is obvious, or where there is something to use. */
function guide(): Say | null {
  const vh = window.innerHeight;
  const a = document.activeElement;
  if (a instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.getClientRects().length) return null;

  const end = rect("the-other-end");
  if (end && end.top < vh * 0.45) {
    const foot = document.querySelector("#the-other-end [data-end=end]")!.getBoundingClientRect();
    if (foot.top <= vh * 0.35) {
      const u = through(foot, vh);
      return foot.height > vh * 1.5 && foot.bottom > vh * 1.6 ? { text: "a little further.", at: u, after: 2 } : null; // the last line is up: this is the end
    }
    if ((rect("order")?.top ?? vh) < vh * 0.8) return null;
    const contact = rect("contact")!;
    if (contact.top < vh * 0.75) return contact.top < vh * 0.1 && contact.bottom > vh * 0.9 ? { text: "the order slip is below.", at: 0.9, after: 3.5, side: true } : null;
    const live = document.getElementById("the-other-end")!.dataset.live === "true";
    if (!live) return end.top > -vh * 2 ? { text: "the experience continues.", at: Math.max(0, -end.top / vh / 4), dark: end.top > -vh * 1.6 } : null;
    const w = endState.shown;
    if (endState.riding) return null;
    if (w < 0.128) return { text: "keep scrolling.", at: w, dark: true };
    if (w < 0.228) return ring.on ? { text: "answer to continue.", at: w, dark: true, act: true, after: 4 } : null;
    if (w < 0.735) return { text: "keep scrolling.", at: w, dark: w < 0.312, after: 1.4 };
    return { text: "there's more below.", at: w, after: 1.2 };
  }

  const work = rect("work");
  if (work && work.top < vh * 0.45) {
    if (builtState.focus >= 0) return null; // watching: the deck has its own way out
    const u = through(work, vh);
    const w = document.querySelector("[data-room]") ? u : builtState.shown;
    if (w > 0.615 && w < 0.8) return { text: "there's more below.", at: u, after: 4 }; // the screens come first
    return { text: w < 0.2 ? "keep scrolling." : w < 0.615 ? "the passage goes on." : "the experience continues.", at: u, plate: w > 0.84 && w < 0.985, dark: w >= 0.985 };
  }

  // The magazine reads like any page. Its title sequence doesn't.
  const hinge = rect("about");
  if (hinge && hinge.top < vh * 0.4) {
    if (hinge.bottom < vh * 1.05) return null;
    const u = through(hinge, vh);
    return { text: "keep scrolling.", at: u, dark: u > 0.72 };
  }
  return heroState.introStarted && document.documentElement.dataset.invite !== "out" ? { text: heroState.scroll < 0.3 ? "scroll to dissect." : "keep scrolling.", at: heroState.scroll, after: heroState.scroll < 0.05 ? 2.6 : 1.8 } : null;
}

/**
 * One quiet line at the foot of the screen that says there is more. While the
 * visitor scrolls it only shows, by its crimson mark, how far through the
 * chapter they are. When they stop, it says so in words, and the mark sinks.
 */
export function ScrollGuide() {
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const calm = useExperience() !== "cinematic";
  useEffect(() => {
    const el = root.current!;
    let ready = false;
    const off = onBootDone(() => (ready = true));
    let still = performance.now();
    let y = window.scrollY;
    let next = 0;
    const put = (k: string, v: string) => el.dataset[k] !== v && (el.dataset[k] = v);
    const tick = () => {
      const now = performance.now();
      if (Math.abs(window.scrollY - y) > 1) {
        y = window.scrollY;
        still = now;
        put("still", "false");
      }
      if (now < next) return;
      next = now + 110;
      const g = ready ? guide() : null;
      put("show", String(!!g));
      if (!g) return;
      put("ink", g.dark ? "dark" : "light");
      put("act", String(!!g.act));
      put("plate", String(!!g.plate));
      put("side", String(!!g.side));
      put("still", String(now - still > (g.after ?? 2.4) * 1000));
      el.style.setProperty("--at", Math.min(1, Math.max(0, g.at)).toFixed(3));
      setText(g.text);
    };
    gsap.ticker.add(tick);
    return () => {
      off();
      gsap.ticker.remove(tick);
    };
  }, []);
  return (
    <div ref={root} aria-hidden data-show="false" data-still="false" data-calm={calm} className="guide">
      <span className="guide-say">{text}</span>
      <span className="guide-line">
        <i />
      </span>
    </div>
  );
}
