"use client";

import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BuiltCanvas } from "@/components/canvas/SceneLoader";
import { useHeroCapabilities } from "@/hooks/useHeroCapabilities";
import { audio } from "@/lib/audio/engine";
import { shrine } from "@/lib/audio/shrine";
import { onBootDone } from "@/lib/boot";
import { builtDom, builtState, BUILT_ROOM_EVENT, BUILT_SLOW_EVENT, CAIRN_STOP } from "@/lib/builtState";
import { setExperience, useExperience, type Experience } from "@/lib/experience";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { jump } from "@/lib/jump";
import { Shortcut } from "@/components/guide/Shortcut";
import { ExperienceSetting } from "./ExperienceSetting";
import { ProjectIndex } from "./ProjectIndex";
import { PROJECTS } from "@/content/projects";
import { roomAt, ROOMS } from "./rooms";
import { StaticWalk } from "./StaticWalk";
import { Still } from "./Still";
import { Transmission } from "./Transmission";

/** If the GPU context or the runtime fails, the photographs take over. */
class Fallback extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Scroll to a room of whichever version is on the page. */
function scrollToRoom(i: number) {
  const el = document.getElementById("work");
  if (!el) return;
  const still = el.querySelector(`[data-room="${i}"]`);
  if (still) return still.scrollIntoView({ block: "start", behavior: "instant" });
  const top = el.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top: top + (el.offsetHeight - window.innerHeight) * ROOMS[i].stop, behavior: "instant" });
}

/** The room on screen in the static version, or -1 when the visitor is elsewhere on the page. */
function stillInView() {
  const mid = window.innerHeight / 2;
  return [...document.querySelectorAll("#work [data-room]")].findLastIndex((r) => {
    const b = r.getBoundingClientRect();
    return b.top <= mid && b.bottom > mid;
  });
}

/** The four photographs, as places to stand: x, y, z, and the way they look. */
const STANDS = [[-1.4, 0.6, 12.6, 0.12, 0.26, -0.96], [0.1, 1.5, -11.6, 0.11, 0.02, -0.99], [4.4, 0.85, -31.4, 0.32, 0.11, -0.93], [15.6, 1.1, -42.8, 0.73, 0.28, -0.63]];

/** The shrine's sound, for whichever version is on the page. */
function useShrineSound(isStatic: boolean) {
  useEffect(() => {
    builtState.still = isStatic;
    if (isStatic) builtState.power = 1;
    const seat = audio.join(shrine);
    const tick = (_: number, ms: number) => {
      const el = document.getElementById("work");
      if (!el) return;
      const vh = window.innerHeight;
      const r = el.getBoundingClientRect();
      if (isStatic) {
        const k = Math.min(2.999, Math.max(0, -r.top / (vh * 0.86)));
        const i = Math.floor(k);
        const [a, b] = [STANDS[i], STANDS[i + 1]];
        const v = a.map((x, j) => x + (b[j] - x) * (k - i));
        builtState.shown = ROOMS[i].stop + (ROOMS[i + 1].stop - ROOMS[i].stop) * (k - i);
        Object.assign(builtState.ear, { x: v[0], y: v[1], z: v[2], fx: v[3], fy: v[4], fz: v[5] });
      }
      seat.tick(ms / 1000, r.top < vh * 0.55 && r.bottom > vh * 0.45, r.top < vh * 2.5 && r.bottom > -vh);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      seat.leave();
    };
  }, [isStatic]);
}

/**
 * THE_BUILT // 03: a walk through one continuous place. Threshold, passage,
 * cairn, receiver gate. The live 3D is the work and is offered to everyone;
 * the visitor's experience setting decides how much of it moves by itself.
 */
export function Built() {
  const caps = useHeroCapabilities();
  const value = useExperience();
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [project, setProject] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const blocked = caps.webgl === false || failed;
  const mode: Experience = blocked ? "static" : value;
  const isStatic = mode === "static";
  useShrineSound(isStatic);

  useEffect(() => {
    const on = () => setSlow(true);
    window.addEventListener(BUILT_SLOW_EVENT, on);
    return () => window.removeEventListener(BUILT_SLOW_EVENT, on);
  }, []);

  // The two versions differ in length: keep the visitor in the room they were in.
  const from = useRef(-1);
  const was = useRef(isStatic);
  useLayoutEffect(() => {
    if (was.current === isStatic) return;
    was.current = isStatic;
    const w = builtState.scroll;
    const room = isStatic ? (w > 0 && w < 1 ? roomAt(w) : -1) : from.current;
    const past = isStatic && w >= 1;
    ScrollTrigger.refresh();
    if (room >= 0) scrollToRoom(room);
    else if (past) document.getElementById("contact")?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [isStatic]);

  const change = (e: Experience) => {
    from.current = stillInView();
    setSlow(false);
    setExperience(e);
  };

  return (
    <div data-experience={mode}>
      {isStatic ? <StaticWalk onProject={setProject} /> : <Walk tier={caps.quality} calm={mode === "calm"} ready={caps.webgl !== null} onFail={fail} onProject={setProject} />}
      {/* Zero height: follows the bottom of the screen through the whole section, without taking part in its length. */}
      <div className="pointer-events-none sticky bottom-0 z-20 h-0">
        <ExperienceSetting value={value} onChange={change} onRoom={scrollToRoom} blocked={blocked} slow={slow} quiet={project} />
      </div>
    </div>
  );
}

type WalkProps = { tier: "high" | "low"; calm: boolean; ready: boolean; onFail: () => void; onProject: (open: boolean) => void };

function Walk({ tier, calm, ready, onFail, onProject }: WalkProps) {
  const section = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const [booted, setBooted] = useState(false);
  const [atCairn, setAtCairn] = useState(false);
  const [open, setOpen] = useState(-1);
  const [limit, setLimit] = useState(0);
  const [losses, setLosses] = useState(0);

  useEffect(() => onBootDone(() => setBooted(true)), []);
  useEffect(() => {
    builtState.calm = calm;
  }, [calm]);

  // Phones take the GPU away under memory pressure or in the background: start again, twice at most.
  const lost = useCallback(() => {
    setLimit(0);
    setLosses((n) => n + 1);
  }, []);
  useEffect(() => {
    if (losses > 2) onFail();
  }, [losses, onFail]);

  // Mount when the visitor gets close; free the GPU on small devices once they leave.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const far = new IntersectionObserver(([e]) => setNear((n) => e.isIntersecting || (n && tier === "high")), { rootMargin: "250% 0px" });
    const view = new IntersectionObserver(([e]) => setInView(e.isIntersecting));
    far.observe(el);
    view.observe(el);
    return () => {
      far.disconnect();
      view.disconnect();
    };
  }, [tier]);

  useEffect(() => {
    const onRoom = (e: Event) => {
      const limit = (e as CustomEvent<number>).detail;
      if (limit < 0) onFail();
      else setLimit(limit);
    };
    const onCairn = (e: Event) => {
      const inside = (e as CustomEvent<boolean>).detail;
      setAtCairn(inside);
      if (!inside) {
        builtState.hover = -1;
        setOpen(-1);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      builtState.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      builtState.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener(BUILT_ROOM_EVENT, onRoom);
    window.addEventListener("built:cairn", onCairn);
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener(BUILT_ROOM_EVENT, onRoom);
      window.removeEventListener("built:cairn", onCairn);
      window.removeEventListener("pointermove", onMove);
    };
  }, [onFail]);

  const close = useCallback((refocus = true) => {
    setOpen(-1);
    if (refocus) opener.current?.focus({ preventScroll: true });
  }, []);
  const choose = useCallback((i: number) => {
    opener.current = builtDom.screens[i] as HTMLButtonElement | null;
    setOpen(i);
  }, []);
  const back = useCallback(() => close(), [close]);

  // The camera leans in to whatever is open.
  useEffect(() => {
    builtState.focus = open;
    onProject(open >= 0);
    if (open >= 0) builtState.hover = -1;
  }, [open, onProject]);
  useEffect(
    () => () => {
      builtState.focus = builtState.hover = -1;
      onProject(false);
    },
    [onProject],
  );

  // Walking on (or Escape) steps back from the screen.
  useEffect(() => {
    if (open < 0) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const start = window.scrollY;
    const onScroll = () => Math.abs(window.scrollY - start) > window.innerHeight * 0.12 && close(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
  }, [open, close]);

  const toCairn = () => {
    const el = section.current!;
    jump(el.getBoundingClientRect().top + window.scrollY + (el.offsetHeight - window.innerHeight) * CAIRN_STOP);
  };

  useGSAP(
    () => {
      const q = gsap.utils.selector(section);
      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: section.current,
            start: "top top",
            end: "bottom bottom",
            scrub: true,
            onUpdate: (self) => (builtState.scroll = self.progress),
            onRefresh: (self) => (builtState.scroll = self.progress),
          },
        })
        .to(q("[data-built=title]"), { yPercent: calm ? 0 : -18, autoAlpha: 0, duration: 0.07 }, 0.075)
        .set({}, {}, 1);
    },
    { scope: section, dependencies: [calm] },
  );

  return (
    <section ref={section} id="work" aria-labelledby="built-title" className="relative h-[900svh] bg-void md:h-[1050svh]">
      {/* lvh: when a phone's toolbar slides away the picture is already behind it. Text stays within svh, always visible. */}
      <div className="sticky top-0 h-lvh overflow-hidden bg-void">
        {ready && booted && near && losses < 3 && (
          <Fallback key={losses} onFail={onFail}>
            <div className="absolute inset-0">
              <BuiltCanvas tier={tier} active={inView} onLost={lost} />
            </div>
          </Fallback>
        )}

        {/* Until the first room has arrived there is a photograph of it, not a black page. */}
        {near && (
          <div aria-hidden data-show={limit === 0} className="built-fade pointer-events-none absolute inset-0">
            <div className="size-full opacity-55">
              <Still room={ROOMS[0]} alt="" eager />
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 h-svh">
        <div data-built="title" className="pointer-events-auto absolute bottom-0 left-0 p-(--grid-gutter)">
          <h2 id="built-title" className="display text-giant leading-[0.85] text-bone">
            The Built
          </h2>
          <p className="mt-4 max-w-[34ch] font-sans text-base leading-snug text-bone/75">Five projects, kept on television at the end of a long passage.</p>
          <Shortcut onClick={toCairn} />
        </div>
        </div>
        <ProjectIndex />

        {/* Pinned over the televisions every frame by BuiltWorld.pin() */}
        <ul aria-label="Projects" hidden={!atCairn} className="pointer-events-none absolute inset-0">
          {PROJECTS.map((p, i) => (
            <li key={p.id}>
              <button
                ref={(el) => {
                  builtDom.screens[i] = el;
                }}
                type="button"
                aria-label={p.name}
                tabIndex={open >= 0 ? -1 : 0}
                onClick={() => choose(i)}
                onPointerEnter={(e) => e.pointerType === "mouse" && (builtState.hover = i)}
                onPointerLeave={() => (builtState.hover = -1)}
                onFocus={(e) => e.currentTarget.matches(":focus-visible") && (builtState.hover = i)}
                onBlur={() => (builtState.hover = -1)}
                className={`built-screen absolute top-0 left-0 outline-none ${open >= 0 ? "pointer-events-none" : "pointer-events-auto"}`}
              />
            </li>
          ))}
        </ul>

        <div className="pointer-events-none absolute inset-x-0 top-0 h-svh">
        <p aria-hidden data-show={atCairn && open < 0} className="built-fade pointer-events-none absolute bottom-0 left-0 p-(--grid-gutter) font-sans text-base text-bone/80">
          Choose a screen
        </p>

        <Transmission index={open} mode={calm ? "calm" : "cinematic"} onClose={back} onGo={choose} />

        <p role="status" className="absolute right-(--grid-gutter) bottom-[calc(var(--grid-gutter)+3rem)] font-sans text-base text-bone/60">
          {near && inView && limit < 1 ? "Lighting the rooms" : ""}
        </p>
        </div>
      </div>
    </section>
  );
}
