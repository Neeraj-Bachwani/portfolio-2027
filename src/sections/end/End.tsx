"use client";

import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EndCanvas } from "@/components/canvas/SceneLoader";
import { useHeroCapabilities } from "@/hooks/useHeroCapabilities";
import { onBootDone } from "@/lib/boot";
import { audio, type Seat } from "@/lib/audio/engine";
import { approach, otherEnd } from "@/lib/audio/otherEnd";
import { builtState } from "@/lib/builtState";
import { endState, END_EVENT, END_SLOW_EVENT, rideAt, rideFrom, RIDE_SECONDS, STOP } from "@/lib/endState";
import { setExperience, useExperience, type Experience } from "@/lib/experience";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { jump } from "@/lib/jump";
import { ring, setRinging, striking } from "@/lib/ring";
import { ExperienceSetting } from "@/sections/built/ExperienceSetting";
import { Still } from "@/sections/built/Still";
import { Contact } from "./Contact";
import { Credits } from "./Credits";
import { OrderSlip } from "./OrderSlip";
import { Call, Ident, Invitation, Opening, Runway, type Phase } from "./Runway";
import { STILLS } from "./stills";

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

const PLACES = [
  { id: "end-room", name: "The call" },
  { id: "end-shop", name: "The shop" },
  { id: "end-contact", name: "Contact" },
  { id: "end-order", name: "Order slip" },
] as const;

/** In photographs the act is four pictures long: screens scrolled → w. */
const STILLS_AT = [[0, 0.05], [0.45, 0.13], [1.55, 0.224], [2, 0.3], [3, STOP.store]] as const;
function stillAt(y: number, w: number) {
  for (let i = 1; i < STILLS_AT.length; i++) {
    const [a, u] = STILLS_AT[i - 1];
    const [b, v] = STILLS_AT[i];
    if (y < b) return u + ((y - a) / (b - a)) * (v - u);
  }
  return Math.max(STOP.store, w);
}

const at = (sel: string) => document.querySelector<HTMLElement>(`#the-other-end [data-end="${sel}"]`);
const top = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;

/**
 * THE_OTHER_END // 04. Out of the shrine's gate into a white room with a
 * telephone in it; the call is answered, the receiver goes over the edge of the
 * room, and what it hangs beside at the end of its cord is the contact page.
 *
 * One live scene lies behind the whole section. The page scrolls over it as an
 * ordinary page: contact and form are plain, selectable, reachable HTML.
 */
export function End() {
  const caps = useHeroCapabilities();
  const value = useExperience();
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const blocked = caps.webgl === false || failed;
  const mode: Experience = blocked ? "static" : value;
  const live = mode !== "static";
  const calm = mode === "calm";

  const section = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const [booted, setBooted] = useState(false);
  const [limit, setLimit] = useState(0);
  const [losses, setLosses] = useState(0);
  const [phase, setPhase] = useState<Phase>("far");
  const [missed, setMissed] = useState(false);
  const [reading, setReading] = useState(false);
  const [entered, setEntered] = useState(false);
  const seat = useRef<Seat | null>(null);
  const nearby = useRef(false);
  const here = useRef(false);
  const held = useRef(false);
  const ride = useRef(-1);
  const began = useRef(0);
  const answeredAt = useRef(0);
  const quiet = useRef(0);
  const curve = useRef<[number, number][]>([]);

  useEffect(() => onBootDone(() => setBooted(true)), []);
  useEffect(() => {
    endState.calm = calm || !live; // nothing flies past: nothing is heard flying past
  }, [calm, live]);
  useEffect(() => {
    const on = () => setSlow(true);
    const onLoad = (e: Event) => {
      const l = (e as CustomEvent<number>).detail;
      if (l < 0) fail();
      else setLimit(l);
    };
    window.addEventListener(END_SLOW_EVENT, on);
    window.addEventListener(END_EVENT, onLoad);
    return () => {
      window.removeEventListener(END_SLOW_EVENT, on);
      window.removeEventListener(END_EVENT, onLoad);
    };
  }, [fail]);
  const lost = useCallback(() => {
    setLimit(0);
    setLosses((n) => n + 1);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- give up after the third lost context
    if (losses > 2) fail();
  }, [losses, fail]);

  useEffect(() => {
    const el = section.current!;
    const far = new IntersectionObserver(
      ([e]) => {
        nearby.current = e.isIntersecting;
        setNear((n) => e.isIntersecting || (n && caps.quality === "high"));
      },
      { rootMargin: "200% 0px" },
    );
    const view = new IntersectionObserver(([e]) => {
      here.current = e.isIntersecting;
      setInView(e.isIntersecting);
    });
    far.observe(el);
    view.observe(el);
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      endState.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      endState.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      far.disconnect();
      view.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, [caps.quality]);

  // ---- scroll position ↔ place in the act ----
  const measure = useCallback(() => {
    const [run, con, ord, end] = ["runway", "contact", "form", "end"].map(at);
    if (!run || !con || !ord || !end) return;
    const vh = window.innerHeight;
    const a = top(run);
    const c = top(con);
    const o = top(ord);
    const e = top(end);
    // The walk in, the fall, and only a breath in front of the shop before the page goes on.
    const legs = c - vh - a;
    curve.current = [[a, 0], [a + legs * 0.32, STOP.call], [a + legs * 0.93, STOP.store], [c - vh, 1], [c, 2], [Math.max(c + 1, o - vh * 0.75), 2], [o + vh * 0.1, 3], [Math.max(o + vh * 0.1 + 1, e - vh * 0.7), 3], [e + vh * 0.25, 4], [e + vh * 1.05, 5]];
  }, []);
  const toScroll = useCallback((w: number) => {
    const c = curve.current;
    for (let i = 1; i < c.length; i++) if (w <= c[i][1] && c[i][1] > c[i - 1][1]) return c[i - 1][0] + ((w - c[i - 1][1]) / (c[i][1] - c[i - 1][1])) * (c[i][0] - c[i - 1][0]);
    return c[c.length - 1]?.[0] ?? 0;
  }, []);

  useLayoutEffect(() => {
    const read = () => {
      const c = curve.current;
      const y = window.scrollY;
      if (!c.length) return;
      let w = c[c.length - 1][1];
      if (y <= c[0][0]) w = 0;
      else
        for (let i = 1; i < c.length; i++)
          if (y <= c[i][0]) {
            w = c[i - 1][1] + ((y - c[i - 1][0]) / (c[i][0] - c[i - 1][0])) * (c[i][1] - c[i - 1][1]);
            break;
          }
      if (ride.current < 0) endState.w = w;
    };
    let wide = window.innerWidth;
    const refresh = () => {
      const w = endState.w;
      const turned = wide !== window.innerWidth;
      wide = window.innerWidth;
      measure();
      // The page has another length now: stay at the same place in the act, not at the same pixel.
      // (A phone's toolbar only changes the height, in the middle of a swipe. That is left alone.)
      if (turned && here.current && w > 0 && w < 1 && ride.current < 0) jump(toScroll(w));
      read();
    };
    const st = ScrollTrigger.create({ trigger: section.current, start: "top bottom", end: "bottom top", onUpdate: read, onRefresh: refresh });
    const ro = new ResizeObserver(refresh); // the slip grows and shrinks as it is filled in
    ro.observe(section.current!);
    refresh();
    if (process.env.NODE_ENV === "development") Object.assign(window, { __endTo: (w: number) => jump(toScroll(w)) });
    return () => {
      st.kill();
      ro.disconnect();
    };
  }, [measure, toScroll, live]);

  const stop = useCallback(() => {
    ride.current = -1;
    endState.riding = false;
  }, []);
  const answer = useCallback(() => {
    if (ride.current >= 0) return;
    endState.answered = true;
    answeredAt.current = performance.now();
    endState.hold = 0;
    held.current = false;
    setMissed(false);
    setRinging(false); // before anything else moves
    if (!live) return jump(top(at("shop")!));
    if (calm) return jump(toScroll(STOP.store));
    ride.current = began.current = rideFrom(Math.max(STOP.call, endState.shown));
    endState.riding = true;
  }, [live, calm, toScroll]);

  // ---- one clock for the DOM: who is calling, the held dial, the ride down, and what is printed when ----
  useEffect(() => {
    const s = audio.join(otherEnd);
    seat.current = s;
    return () => {
      s.leave();
      setRinging(false);
      delete document.documentElement.dataset.ringing;
    };
  }, []);
  useEffect(() => {
    let was: Phase | "" = "";
    let onVoid = false;
    let falling = false;
    let mark = "";
    const nav = document.querySelector("[data-site-nav]");
    const root = section.current!;
    const tick = (_: number, ms: number) => {
      const dt = Math.min(ms / 1000, 0.05);
      const vh = window.innerHeight;
      const el = root.getBoundingClientRect();
      const above = el.top > 0;
      endState.left = el.top > vh * 0.6 || el.bottom < 0;
      if (!live) endState.shown = above ? 0 : stillAt(-el.top / vh, endState.w);
      const w = above ? 0 : endState.shown;

      // Somebody is calling from the moment the shrine's gate turns white (and until its colour is back, going the other way).
      // Put the receiver back (by going back up) and they try again.
      if (endState.answered && !endState.riding && Math.max(w, endState.w) < 0.222 && performance.now() - answeredAt.current > 500) endState.answered = false;
      const gate = el.top < vh * 1.02 || (el.top < vh * 1.7 && builtState.scroll > (ring.on ? 0.945 : 0.962));
      if (!above && w > STOP.call + 0.004) quiet.current = performance.now() + 1700; // put back: a moment's peace, then they try again
      if (held.current) quiet.current = 0; // whoever picks up doesn't have to wait for it
      setRinging(gate && performance.now() > quiet.current && el.bottom > 0 && !endState.answered && !endState.riding && w < STOP.call + 0.0015);
      endState.strike = striking() ? 1 : 0;
      const m = ring.on ? (endState.strike ? "strike" : "rest") : "";
      if (m !== mark) {
        mark = m;
        if (m) document.documentElement.dataset.ringing = m;
        else delete document.documentElement.dataset.ringing;
      }
      const inGate = Math.min(1, Math.max(0, 1 - el.top / (vh * 1.36)));
      approach.value = above ? inGate * (live ? 0.3 : 0.8) : live ? 0.3 + 0.7 * Math.min(1, w / STOP.ring) : 1;
      seat.current?.tick(dt, here.current || ring.on, nearby.current);

      if (live) {
        // from the shrine's own white light onwards, until the wall has gone by
        const paper = el.top < vh * 1.16 && el.bottom > 0 && (el.top >= 60 || w < 0.312);
        if (paper !== onVoid) nav?.toggleAttribute("data-on-void", (onVoid = paper));
        const f = !above && w > 0.272 && w < 0.345;
        if (f !== falling) nav?.toggleAttribute("data-falling", (falling = f));
      }
      if (!here.current) return;
      if (ride.current >= 0) {
        if (endState.limit > 1) ride.current += dt;
        endState.w = rideAt(ride.current);
        jump(toScroll(endState.w));
        if (ride.current >= RIDE_SECONDS) stop();
      } else {
        const up = held.current && ring.on;
        // let go, a dial runs back at one speed: its governor sees to that
        const h = endState.hold + (up ? dt / 1.2 : -dt / 0.75);
        endState.hold = Math.min(1, Math.max(0, h));
        if (endState.hold >= 1) answer();
      }
      root.style.setProperty("--hold", endState.riding ? "1" : endState.hold.toFixed(3));
      const next: Phase = el.top > vh * 0.25 || (live && w < 0.028) ? "far" : w < 0.128 ? "walk" : w < STOP.call + 0.0015 && !endState.riding ? "ring" : w < 0.335 ? "tip" : w < 0.735 ? "fall" : w < 1.12 ? "shop" : "past";
      if (next !== was) {
        was = next;
        setPhase(next);
        if (next === "shop") setMissed(!endState.answered);
      }
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      nav?.removeAttribute("data-on-void");
      nav?.removeAttribute("data-falling");
      stop();
    };
  }, [live, answer, stop, toScroll]);
  // The live scene does this itself, from where its camera is.
  useEffect(() => {
    if (live) return;
    const nav = document.querySelector("[data-site-nav]");
    const st = ScrollTrigger.create({ trigger: "#the-other-end [data-end=white]", start: "top bottom+=16%", end: "bottom 60px", onToggle: (t) => nav?.toggleAttribute("data-on-void", t.isActive) });
    return () => {
      st.kill();
      nav?.removeAttribute("data-on-void");
    };
  }, [live]);

  // Nothing else is printed over the slip while it is being filled in.
  useEffect(() => {
    const nav = document.querySelector("[data-site-nav]");
    const st = ScrollTrigger.create({
      trigger: "#order .slip",
      start: "top 64px",
      end: "bottom 64px",
      onToggle: (s) => nav?.toggleAttribute("data-away", s.isActive),
    });
    const on = ScrollTrigger.create({ trigger: "#order .slip", start: "top 80%", end: "bottom 60%", onToggle: (s) => setReading(s.isActive) });
    const inside = ScrollTrigger.create({ trigger: "#the-other-end", start: "top 8%", end: "bottom top", onToggle: (s) => setEntered(s.isActive) });
    return () => {
      st.kill();
      inside.kill();
      on.kill();
      nav?.removeAttribute("data-away");
    };
  }, [live]);

  // Any sign of wanting to steer gives the visitor the wheel back, wherever the fall is.
  useEffect(() => {
    if (!live) return;
    const free = () => ride.current >= 0 && stop();
    // The last of a scroll that was already on its way down is not a wish to stop.
    const onWheel = (e: WheelEvent) => void (e.deltaY > 0 && ride.current - began.current < 1.5 ? 0 : free());
    const onKey = (e: KeyboardEvent) => ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "Escape", "Tab", " "].includes(e.key) && free();
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchmove", free, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", free);
      window.removeEventListener("keydown", onKey);
    };
  }, [live, stop]);

  const onHold = useCallback((on: boolean) => void (held.current = on), []);

  const go = useCallback(
    (sel: "contact" | "form", focus = true) => {
      stop();
      const el = at(sel);
      if (!el) return;
      jump(top(el) + (sel === "form" ? 0 : 1));
      if (focus) el.focus({ preventScroll: true });
    },
    [stop],
  );
  const toPlace = useCallback(
    (i: number) => {
      stop();
      if (i === 0) jump(live ? toScroll(0.2) : top(at("runway")!) + window.innerHeight);
      else if (i === 1) jump(live ? toScroll(0.9) : top(at("contact")!) - window.innerHeight);
      else go(i === 2 ? "contact" : "form", false);
    },
    [live, toScroll, go, stop],
  );

  // The live and the photographed runway differ in length: keep the visitor where they were.
  const from = useRef<{ el: string; d: number } | null>(null);
  const change = (e: Experience) => {
    const el = ["end", "form", "contact", "runway"].find((s) => (at(s)?.getBoundingClientRect().top ?? 1) <= 1);
    from.current = el ? { el, d: at(el)!.getBoundingClientRect().top } : null;
    setSlow(false);
    setExperience(e);
  };
  useLayoutEffect(() => {
    ScrollTrigger.refresh();
    const f = from.current;
    from.current = null;
    if (f && f.el !== "runway") jump(top(at(f.el)!) - f.d);
    else if (f) jump(top(at("runway")!) + 2);
  }, [live]);

  return (
    <div ref={section} id="the-other-end" data-experience={mode} data-live={live} className="end relative bg-bone">
      {live ? (
        <>
          {/* lvh: when a phone's toolbar slides away the picture is already behind it. */}
          <div className="end-stage sticky top-0 h-lvh overflow-hidden">
            {caps.webgl !== null && booted && near && losses < 3 && (
              <Fallback key={losses} onFail={fail}>
                <div className="absolute inset-0">
                  <EndCanvas tier={caps.quality} active={inView} onLost={lost} />
                </div>
              </Fallback>
            )}
            <div aria-hidden data-at={phase} className="end-shade absolute inset-0" />
            <Runway phase={phase} entered={entered} ready={limit > 1} missed={missed} onHold={onHold} onAnswer={answer} onSkip={() => go("contact")} />
          </div>
          <div data-end="runway" aria-hidden className="end-runway" />
        </>
      ) : (
        <div data-end="runway" className="relative bg-void">
          <div data-end="white" className="relative">
            <div className="relative h-svh">
              <Still room={STILLS.room} alt={STILLS.room.alt} />
              <Ident show calling />
              <Opening show />
            </div>
            <div className="relative h-svh">
              <Still room={STILLS.call} alt={STILLS.call.alt} />
              <Call ringing={phase === "ring"} done={phase === "tip"} ready onHold={onHold} onAnswer={answer} />
            </div>
          </div>
          <div className="h-svh">
            <Still room={STILLS.well} alt={STILLS.well.alt} />
          </div>
          <div data-end="shop" className="relative h-svh">
            <Still room={STILLS.store} alt={STILLS.store.alt} />
            <div aria-hidden className="end-floor absolute inset-0" />
            <Invitation show missed={false} onGo={() => go("contact")} />
          </div>
        </div>
      )}

      <div className={live ? "relative" : "end-photo relative bg-void"}>
        {!live && (
          <div aria-hidden className="sticky top-0 -mb-[100svh] h-svh opacity-40">
            <Still room={STILLS.counter} alt="" />
          </div>
        )}
        <Contact onOrder={() => go("form", false)} />
        <OrderSlip />
      </div>
      <Credits live={live} />

      <div hidden={reading || !entered} className="pointer-events-none sticky bottom-0 z-20 h-0">
        <ExperienceSetting value={value} onChange={change} onRoom={toPlace} blocked={blocked} slow={slow} quiet={false} rooms={PLACES} />
      </div>
    </div>
  );
}
