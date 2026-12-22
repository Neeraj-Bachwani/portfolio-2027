"use client";

import { useRef } from "react";
import { Ctl } from "@/components/ui/Ctl";
import { gsap, useGSAP } from "@/lib/gsap";
import { CONTACT } from "@/content/contact";

/** The lanterns are out. What the bust said at the beginning, once more, and the way back to it. */
export function Credits({ live }: { live: boolean }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      if (!live) return;
      gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: root.current, start: "top top", end: "bottom bottom", scrub: true } })
        .fromTo("[data-credit=line]", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.18 }, 0.58) // as the last lantern goes
        .fromTo("[data-credit=meta]", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.12 }, 0.82)
        .set({}, {}, 1);
    },
    { scope: root, dependencies: [live], revertOnUpdate: true },
  );
  return (
    <footer ref={root} data-end="end" className={`relative z-10 ${live ? "h-[230svh]" : "bg-void"}`}>
      <div className={`flex h-svh flex-col items-center justify-center px-(--grid-gutter) text-center ${live ? "sticky top-0" : ""}`}>
        <p data-credit="line" className="display end-after text-bone">
          Human after all.
        </p>
        <div data-credit="meta" className="absolute inset-x-0 bottom-0 grid gap-x-8 gap-y-1 p-(--grid-gutter) pb-20 text-center lg:grid-cols-3 lg:pb-(--grid-gutter) lg:text-left">
          <p className="annotation">Designed &amp; developed by {CONTACT.name}</p>
          <p className="annotation lg:text-center">Specimen. End of transmission.</p>
          <p className="lg:pr-44 lg:text-right">
            <Ctl glyph="again" href="#" className="text-bone">
              hang up, and begin again
            </Ctl>
          </p>
        </div>
      </div>
    </footer>
  );
}
