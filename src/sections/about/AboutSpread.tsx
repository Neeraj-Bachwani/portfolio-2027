"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import Image from "next/image";
import { gsap, useGSAP } from "@/lib/gsap";
import { afterOpening, sparing } from "@/lib/depot";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { createAsciiHeadline } from "@/sections/hero/asciiHeadline";
import { BAKED_ARTWORK, PORTRAIT, type Artwork } from "./artworkAssets";
import { Notebook } from "./Notebook";

const mono = "annotation";

const QUOTE = ["Always looking", "for something new", "to learn or build."];

const INDENT = ["", "md:pl-[8vw]", "md:pl-[3vw]"];

const FACTS: [string, string][] = [
  ["Based_in", "Alberta, Canada"],
  ["Education", "Software Development / SAIT"],
  ["Focus", "Full-Stack Development"],
  ["Core_tools", "Python / TypeScript / C#"],
  ["Exploring", "Creative Development / WebGL"],
  ["Status", "Open to opportunities"],
];

/** Printer's registration mark. */
function Reg({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={`pointer-events-none absolute size-4 text-ink ${className}`}>
      <circle cx="10" cy="10" r="5" fill="none" stroke="currentColor" strokeWidth="0.8" />
      <path d="M10 0v20M0 10h20" stroke="currentColor" strokeWidth="0.8" />
    </svg>
  );
}

/** A decorative barcode: fixed widths, so it renders the same everywhere. */
const BARS = [2, 1, 1, 3, 1, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 2, 2, 1, 1, 3, 1, 1, 2, 1, 2, 3, 1, 1, 2, 1, 1, 3, 2, 1, 1, 2, 1];
const BAR_X = BARS.map((_, i) => BARS.slice(0, i).reduce((a, b) => a + b, 0));
const BAR_W = BARS.reduce((a, b) => a + b, 0);
function Barcode({ className = "" }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${BAR_W} 40`} preserveAspectRatio="none" className={`fill-ink ${className}`}>
      {BARS.map((w, i) => (i % 2 === 0 ? <rect key={i} x={BAR_X[i]} y="0" width={w} height="40" /> : null))}
    </svg>
  );
}

/** A thin editorial rule with folio annotations. */
function Folio({ items, className = "" }: { items: string[]; className?: string }) {
  return (
    <div className={`relative col-span-full ${className}`}>
      <div data-rule className="h-px origin-left bg-ink" />
      <div className={`${mono} mt-2 flex justify-between gap-4 text-ash`}>
        {items.map((t, i) => (
          <span key={t} className={i === 1 ? "max-md:hidden" : ""}>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The magazine: HUMAN_INTERFACE // 01. Printed on the paper the previous act
 * turned the screen into (it slides in over that act's last half screen).
 *
 * Two spreads on a 12-column editorial grid, then a chapter end. Motion is
 * scroll-scrubbed and reversible, with a different behaviour per moment:
 * rules draw, the masthead assembles from ASCII, the portrait develops from
 * halftone dots and stays a halftone print (the photograph shows through a
 * loupe under the cursor, or opens on the face while scrolling on touch
 * screens). THE_UNBUILT // 02 then turns from reading to taking part: the
 * headline slides across the rings line by line (an idea without its final
 * form, developing from ASCII into print and turning with the page), and the
 * notebook below invites visitors to write or sketch an idea and archive it.
 */
export function AboutSpread() {
  const root = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  // The halftone plates are baked to static files (see artwork.ts); in
  // development, /?bake-artwork regenerates them live so they can be re-saved.
  const [art, setArt] = useState<Artwork>(BAKED_ARTWORK);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !location.search.includes("bake-artwork")) return;
    let alive = true;
    import("./artwork").then(({ getArtwork }) => getArtwork(PORTRAIT)).then((a) => alive && setArt(a));
    return () => {
      alive = false;
    };
  }, []);

  // Its pictures come while the opening is still being looked at, behind everything that is more urgent.
  useEffect(() => {
    let here = true;
    void afterOpening().then(() => {
      if (!here || sparing()) return;
      root.current?.querySelectorAll("img").forEach((img) => {
        img.fetchPriority = "low";
        img.loading = "eager";
      });
    });
    return () => void (here = false);
  }, []);

  useGSAP(
    () => {
      const el = root.current!;
      const q = gsap.utils.selector(el);
      const settled = () => {
        gsap.set(q("[data-develop]"), { "--dot": 8, "--front": 130 });
        gsap.set(q("[data-dots]"), { clipPath: "none" });
      };
      if (reducedMotion) return settled();

      const st = (trigger: Element, start = "top 88%", end = "top 40%", scrub: number | boolean = 0.6) => ({ trigger, start, end, scrub });

      // Rules draw in.
      q("[data-rule]").forEach((r) => gsap.fromTo(r, { scaleX: 0 }, { scaleX: 1, ease: "power2.inOut", scrollTrigger: st(r, "top 95%", "top 60%") }));
      q("[data-fade]").forEach((t) => gsap.from(t, { autoAlpha: 0, y: 12, scrollTrigger: st(t, "top 95%", "top 70%") }));

      // Masthead: assembles from ASCII glyphs as it rises into view.
      const h2 = el.querySelector<HTMLElement>("[data-masthead]")!;
      const ascii = createAsciiHeadline(h2);
      gsap
        .timeline({ scrollTrigger: st(h2, "top 98%", "top 45%") })
        .to(ascii.state, { build: 1, duration: 0.55, ease: "power1.out", onUpdate: ascii.render })
        .to(ascii.state, { resolve: 1, duration: 0.45, onUpdate: ascii.render });

      // Lead text: printed line by line from the baseline.
      q("[data-lead]").forEach((p) =>
        gsap.fromTo(p, { clipPath: "inset(0% 0% 100% 0%)", y: 24 }, { clipPath: "inset(0% 0% -10% 0%)", y: 0, ease: "power2.out", scrollTrigger: st(p, "top 92%", "top 55%") }),
      );

      // Portrait: halftone plate prints, then the photograph develops through it.
      const portrait = el.querySelector("[data-portrait]")!;
      gsap
        .timeline({ scrollTrigger: st(portrait, "top 85%", "center 35%", 0.8) })
        .fromTo(q("[data-portrait] [data-dots]"), { clipPath: "inset(0% 0% 100% 0%)", scale: 1.06 }, { clipPath: "inset(0% 0% 0% 0%)", scale: 1, duration: 0.7, ease: "power1.inOut" })
        .fromTo(q("[data-bar]"), { scaleY: 0 }, { scaleY: 1, duration: 0.4, ease: "power3.out" }, 0.1)
        .fromTo(q("[data-stamp]"), { x: 16, y: -10, autoAlpha: 0 }, { x: 0, y: 0, autoAlpha: 1, duration: 0.4, ease: "power2.out" }, 0.55);

      // Panels sliding in on their own axis.
      q("[data-wipe]").forEach((p) => {
        const from = { left: "inset(0% 100% 0% 0%)", right: "inset(0% 0% 0% 100%)", up: "inset(100% 0% 0% 0%)" }[(p as HTMLElement).dataset.wipe!];
        gsap.fromTo(p, { clipPath: from }, { clipPath: "inset(0% 0% 0% 0%)", ease: "power3.out", scrollTrigger: st(p, "top 92%", "top 50%") });
      });
      // Fact rows assemble.
      gsap.from(q("[data-fact]"), { x: -18, autoAlpha: 0, stagger: 0.08, ease: "power2.out", scrollTrigger: st(el.querySelector("[data-facts]")!, "top 90%", "top 55%") });

      // Pull quote: the crimson plate drifts into register.
      const quote = el.querySelector("[data-quote]")!;
      gsap
        .timeline({ scrollTrigger: st(quote, "top 88%", "top 40%") })
        .fromTo(q("[data-quote] [data-plate]"), { x: 10, y: 4, autoAlpha: 0.6 }, { x: 0, y: 0, autoAlpha: 0, ease: "power2.out" });

      // Closing line: each line slides across the artwork at its own pace.
      const field = el.querySelector("[data-field]")!;
      gsap.fromTo(q("[data-kin]"), { xPercent: (_: number, n: HTMLElement) => -(8 + Number(n.dataset.kin) * 7) }, { xPercent: 0, ease: "power2.out", scrollTrigger: st(field, "top 95%", "top 25%", 0.8) });

      // Touch screens have no cursor: the portrait's loupe opens on the face as it crosses the screen.
      const mm = gsap.matchMedia();
      mm.add("(hover: none)", () => {
        gsap.set(portrait, { "--mx": "50%", "--my": "34%" });
        gsap
          .timeline({ scrollTrigger: { trigger: portrait, start: "center 75%", end: "center 15%", scrub: 0.6 } })
          .to(portrait, { "--lr": 130, ease: "power2.out" })
          .to(portrait, { "--lr": 0, ease: "power2.in" });
      });

      // Depth: layers drift at their own speeds (some against the scroll).
      q("[data-speed]").forEach((n) => {
        const v = Number((n as HTMLElement).dataset.speed);
        gsap.fromTo(n, { y: () => v * innerHeight * 0.12 }, {
          y: () => -v * innerHeight * 0.12,
          ease: "none",
          scrollTrigger: { trigger: n, start: "top bottom", end: "bottom top", scrub: true, invalidateOnRefresh: true },
        });
      });

      // Chapter end: the two lines slide in from opposite edges.
      const end = el.querySelector("[data-chapter-end]")!;
      gsap
        .timeline({ scrollTrigger: st(end, "top bottom", "bottom bottom") })
        .fromTo(q("[data-rule-end]"), { scaleX: 0 }, { scaleX: 1, ease: "power2.inOut" })
        .from(q("[data-end]"), { xPercent: (i) => (i ? 12 : -12), autoAlpha: 0, ease: "power2.out" }, 0.3);

      return () => {
        ascii.destroy();
        mm.revert();
      };
    },
    { scope: root, dependencies: [reducedMotion], revertOnUpdate: true },
  );

  // Loupe: a disc of the photograph follows the cursor over the halftone portrait.
  const loupe = (on: boolean, r = 120) => (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    gsap.to(e.currentTarget, { "--lr": on ? r : 0, duration: 0.5, ease: "power3.out" });
  };
  const track = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <section
      ref={root}
      id="about-magazine"
      aria-labelledby="about-title"
      className="relative z-10 -mt-[50svh] overflow-x-clip text-ink"
      style={{ background: "linear-gradient(to bottom, transparent 50svh, var(--color-paper) 50svh)" }}
    >
      <div aria-hidden="true" className="grain pointer-events-none absolute inset-x-0 top-[50svh] bottom-0 overflow-hidden" />

      <div className="relative grid grid-cols-1 gap-x-(--grid-gutter) px-(--grid-gutter) pt-[16svh] md:grid-cols-12">
        {/* ================= SPREAD 01 — THE SUBJECT ================= */}
        <Folio items={["N.B. Quarterly — Issue 01", "Subject file / About", "P. 024"]} className="md:row-start-1" />
        <Reg className="-top-2 right-[calc(var(--grid-gutter)-0.5rem)] mt-[16svh]" />

        <header className="mt-[6svh] md:col-span-6 md:row-start-2 lg:col-span-7">
          <p data-fade className={`${mono} mb-3 text-signal`}>
            [01] About — The human behind the machine
          </p>
          <h2 id="about-title" data-masthead className="display relative text-[clamp(2.4rem,11vw,4.5rem)] leading-[0.86] md:text-[5.5vw] lg:whitespace-nowrap">
            <span data-headline className="block">
              Human_Interface<span className="text-signal max-lg:block"> {"//"} 01</span>
            </span>
          </h2>
        </header>

        {/* Portrait: the one human image, developed from a halftone plate. */}
        <figure className="relative mt-10 ml-[10%] flex flex-col md:col-span-6 md:col-start-7 md:row-span-3 md:row-start-2 md:mt-[4svh] md:ml-0 md:w-[90%] lg:col-span-5 lg:col-start-8 lg:w-[86%]">
          <div className="relative">
          <div
            data-portrait
            onPointerEnter={loupe(true)}
            onPointerLeave={loupe(false)}
            onPointerMove={track}
            className="loupe-host relative z-10 aspect-[4/5] overflow-hidden bg-paper-dim"
          >
            {/* The halftone print is the portrait; the photograph only shows through the loupe. */}
            <div data-dots className="absolute inset-0">
              <Image src={art.portraitDots} alt="" fill unoptimized className="object-cover object-[50%_36%]" />
            </div>
            <div className="loupe absolute inset-0">
              <Image
                src={PORTRAIT}
                alt="Neeraj Bachwani in sunglasses, standing in front of a mountain lake, printed as a halftone"
                fill
                sizes="(max-width: 768px) 90vw, 40vw"
                className="object-cover object-[50%_36%] contrast-[1.15] grayscale"
              />
            </div>
          </div>
          {/* Crimson overprint bar along the left edge. */}
          <div data-bar aria-hidden="true" className="absolute -top-[5%] -left-[4%] z-20 h-[70%] w-[7%] origin-top bg-signal mix-blend-multiply" />
          {/* The small artistic crop: crimson duotone stamp. */}
          <div
            data-stamp
            data-speed="0.6"
            aria-hidden="true"
            className="absolute top-[9%] -right-[4%] z-20 aspect-square w-[26%] overflow-hidden bg-signal shadow-[6px_6px_0_var(--color-ink)]"
          >
            <Image src="/images/about/portrait-poster.jpg" alt="" fill sizes="12vw" className="object-cover object-[50%_32%] mix-blend-multiply grayscale contrast-125" />
          </div>
          <figcaption className={`${mono} mt-4 flex justify-between border-t border-ink/30 pt-1.5 text-ash`}>
            <span>FIG.01 — Neeraj Bachwani</span>
            <span>Alberta, CA</span>
          </figcaption>
          </div>

          {/* Identification strip: closes the column on the subject file's baseline. */}
          <div aria-hidden="true" className="mt-10 max-md:hidden md:mt-auto md:pt-8">
            <div className="h-px bg-ink" />
            <div className="mt-3 flex items-end justify-between gap-6">
              <div>
                <p className={`${mono} text-ash`}>Subject archive — N.B. / 001</p>
                <p className="display mt-1 text-[clamp(1.5rem,2.3vw,2.6rem)] leading-[0.9] whitespace-nowrap">
                  Human by design<span className="text-signal">.</span>
                </p>
              </div>
              <Barcode className="h-[clamp(2rem,3.2vw,3rem)] min-w-14 max-w-44 flex-1" />
            </div>
            <div className={`${mono} mt-3 flex items-center justify-between text-ash`}>
              <span className="flex items-center gap-2">
                <span className="size-2 bg-signal" />
                ID 0x4E42-01
              </span>
              <span>01 / 01</span>
            </div>
          </div>
        </figure>

        {/* Introduction. */}
        <div className="mt-12 md:col-span-6 md:row-start-3 md:mt-[5svh]">
          <p data-lead className="max-w-[38rem] text-[clamp(1.3rem,1.85vw,2rem)] leading-[1.18] font-medium tracking-tight">
            <span className="display float-left mt-[0.08em] mr-2.5 text-[3.4em] leading-[0.74] text-signal">H</span>
            ey, I&apos;m Neeraj, a software developer based in Alberta, Canada. I graduated from SAIT and enjoy building everything
            from full-stack applications to creative web experiences.
          </p>
          <p data-lead className="mt-6 max-w-[33rem] text-[clamp(1rem,1.05vw,1.1rem)] leading-relaxed text-graphite md:ml-[16.66%]">
            I&apos;m naturally curious and love experimenting with new technologies, especially when I get to combine coding with
            design. Outside of development, I enjoy hiking, gaming, football and exploring new places. I&apos;m always looking for
            something new to learn or build.
          </p>
        </div>

        {/* Subject file, set into the grid as a ruled table. */}
        <dl data-facts className="mt-12 border-2 border-signal p-4 md:col-span-6 md:row-start-4 md:mt-[5svh] md:self-end md:p-[1.3vw]">
          <div className={`${mono} mb-2 flex justify-between border-b border-signal pb-2 text-signal`}>
            <span>Subject_file</span>
            <span>N.B. / 01</span>
          </div>
          {FACTS.map(([k, v]) => (
            <div key={k} data-fact className="flex items-baseline gap-2 py-1.5">
              <dt className={`${mono} shrink-0 text-ash`}>{k}:</dt>
              <span aria-hidden="true" className="min-w-4 flex-1 border-b border-dotted border-ash/60" />
              <dd className="text-right text-[0.95rem] font-medium">
                {k === "Status" && <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-signal align-middle" />}
                {v}
              </dd>
            </div>
          ))}
        </dl>

        {/* ================= SPREAD 02 — THE_UNBUILT ================= */}
        <Folio items={["The_unbuilt // 02", "The possibilities — Specimen 05", "P. 025"]} className="mt-[14svh] md:row-start-5" />

        {/*
          One spread: the headline sets the hierarchy, the notebook is the interaction,
          and the rings (an idea without its final form) sit behind both on the right.
        */}
        <div data-field className="relative mt-[6svh] grid grid-cols-1 md:col-span-12 md:row-start-6 md:grid-cols-12 md:gap-x-(--grid-gutter)">
          {/* Headline, set over the artwork. */}
          <blockquote data-quote className="relative z-20 md:col-span-8 md:col-start-1 md:row-start-1 md:self-start">
            <p
              data-plate
              aria-hidden="true"
              className="display pointer-events-none absolute inset-x-0 top-0 text-[clamp(2rem,10.6vw,4.4rem)] leading-[0.88] text-signal md:text-[min(6.3vw,10.5svh)]"
            >
              {QUOTE.map((l, i) => (
                <span key={l} data-kin={i} className={`block ${INDENT[i]}`}>
                  {l}
                </span>
              ))}
            </p>
            <p className="display relative text-[clamp(2rem,10.6vw,4.4rem)] leading-[0.88] md:text-[min(6.3vw,10.5svh)]">
              {QUOTE.map((l, i) => (
                <span key={l} data-kin={i} className={`block ${INDENT[i]}`}>
                  {i === QUOTE.length - 1 ? (
                    <>
                      {l.replace(" build.", " ")}
                      <span className="text-signal">build.</span>
                    </>
                  ) : (
                    l
                  )}
                </span>
              ))}
            </p>
            {/* Phones keep only the folio above; the repeated chapter label is tablet-up. */}
            <footer className={`${mono} mt-3 hidden items-center gap-3 text-ash md:flex md:pl-[3vw]`}>
              <span className="h-px w-10 bg-ink" />
              <span>
                The_unbuilt {"//"} 02<span className="max-md:hidden"> — Things that don&apos;t exist yet</span>
              </span>
            </footer>
          </blockquote>

          {/*
            The unknown: printed onto the page. A still image with no motion of its own.
            From tablet up it leaves the layout (it never sets the spread's size) and sits
            behind the headline and notebook; on phones it keeps its place under the headline.
          */}
          <figure
            aria-label="FIG.05 — The unknown."
            className="pointer-events-none relative -mt-[26vw] -mb-[33vw] -mr-[30vw] w-[100vw] justify-self-end z-0 md:absolute md:mb-0 md:mr-0 md:justify-self-auto select-none [mask-image:radial-gradient(closest-side,#000_52%,transparent_100%)] md:[mask-image:none] md:top-1/2 md:right-[-20%] lg:right-[-14%] lg:top-[42%] md:z-0 md:mt-0 md:w-[min(72vw,104svh)] lg:w-[min(60vw,104svh)] md:-translate-y-1/2"
          >
            <div className="relative aspect-square mix-blend-multiply">
              {art && (
                <Image
                  src={art.chrome}
                  alt="Organic chrome rings around a crimson core, printed in halftone: an idea without its final form"
                  fill
                  unoptimized
                  className="scale-[1.12] object-contain"
                />
              )}
              <Reg className="top-[8%] left-[6%]" />
              <Reg className="right-[10%] bottom-[10%]" />
            </div>
            <figcaption className="sr-only">
              <span>FIG.05 — The unknown.</span>
            </figcaption>
          </figure>
          {/* Desktop caption, on open paper like a plate credit: under the intro on desktop, beside the headline on tablet. */}
          <p aria-hidden="true" className={`${mono} relative z-10 mt-3 ml-auto hidden w-fit items-center gap-3 bg-paper pl-2 text-ash md:flex md:absolute md:bg-transparent md:pl-0 md:mt-0 md:justify-start md:top-[12%] md:right-0 lg:top-auto lg:right-auto lg:bottom-1 lg:left-0`}>
            <span className="h-px w-10 bg-ink/40" />
            FIG.05 — The unknown.
          </p>

          {/* The notebook: the spread's interaction, its clean sheet overlapping the printed rings. */}
          <div className="relative z-20 mt-8 md:col-start-1 md:col-end-11 md:row-start-2 md:mt-[5svh] lg:col-end-12">
            <Notebook />
          </div>
        </div>

        {/* ================= CHAPTER END: from the unbuilt to the built ================= */}
        <div data-chapter-end className="relative mt-[14svh] pb-[10svh] md:col-span-12 md:row-start-7">
          <div data-rule-end className="h-px origin-left bg-ink" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p data-end className={`${mono} text-ink`}>
              End of The_unbuilt {"//"} 02 — What could be built
            </p>
            <span aria-hidden="true" className="size-2.5 bg-signal max-md:hidden" />
            <a
              data-end
              href="#work"
              className={`${mono} group text-ink outline-none hover:text-signal focus-visible:text-signal focus-visible:underline`}
            >
              Next: <span className="text-signal group-hover:text-ink">Selected work</span> {"//"} 03 — What was built →
            </a>
          </div>
          <Reg className="bottom-[calc(10svh-0.5rem)] left-1/2 -translate-x-1/2" />
        </div>
      </div>
    </section>
  );
}
