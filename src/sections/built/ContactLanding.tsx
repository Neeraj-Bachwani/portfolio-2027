"use client";

import { useRef } from "react";
import { ScrollTrigger, useGSAP } from "@/lib/gsap";

/**
 * Where the receiver gate leads: out of the dark, into paper white. Temporary
 * landing so the gate has somewhere to arrive; the contact section replaces it.
 */
export function ContactLanding() {
  const section = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const nav = document.querySelector("[data-site-nav]");
      ScrollTrigger.create({
        trigger: section.current,
        start: "top bottom+=16%",
        end: "bottom top",
        onToggle: (self) => nav?.toggleAttribute("data-on-paper", self.isActive),
      });
      return () => nav?.removeAttribute("data-on-paper");
    },
    { scope: section },
  );
  return (
    <section ref={section} id="contact" aria-labelledby="contact-title" className="relative flex min-h-svh flex-col justify-end bg-bone p-(--grid-gutter)">
      <h2 id="contact-title" className="display text-mega leading-[0.82] text-ink">
        Contact
      </h2>
      <p className="mt-6 max-w-[34ch] font-sans text-lg leading-snug text-ink/80">You are through the gate. This room is still being built.</p>
    </section>
  );
}
