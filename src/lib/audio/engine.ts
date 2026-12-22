"use client";

import { useSyncExternalStore } from "react";
import { Stage, type Layer, type Score, type Seat } from "./stage";
import type { SoundName, Wave } from "./synth";

export type { Layer, Score, Seat, Stage, Voice } from "./stage";

/**
 * The site's one audio system.
 *
 * - Silent until the visitor asks: no AudioContext exists before that. The
 *   choice is remembered, but a remembered choice is not permission to play:
 *   browsers want a click, tap or key in every new visit. Until then the state
 *   is "waiting", and the controls say so instead of claiming to be on.
 * - "on" means heard, not hoped: the clock of the audio hardware has been seen
 *   moving. Phones stop it for calls, the lock screen and other tabs, and
 *   sometimes go on saying "running" while it stands still.
 * - Two layers with their own faders: `world` (places) and `touch` (things the
 *   visitor does). Both end in one fader and a limiter.
 * - A section plays through a Stage (see stage.ts), gone when it is disposed.
 * - The context sleeps when the tab is hidden, when no stage is awake, and when muted.
 * - Sounds are computed once, in a worker: first those of the place the visitor
 *   is in, then the ones close by. A stage opens at once and is joined by each
 *   sound as it is ready.
 */
const KEY = "nb:sound";
const LEVEL = 0.9;
/** Seconds a place is kept standing after the visitor has left its neighbourhood. */
const KEEP = 4;
/** Milliseconds without a heartbeat before a control stops saying "on"; then before a press counts as failed. */
const LOST = 400;
const FAILED = 2600;

/**
 * - off:     the visitor has it off.
 * - waiting: wanted, but the browser hasn't let it start (or took it away). The next tap or key will do it.
 * - failed:  a press should have started it and didn't. Pressing again starts from scratch.
 * - on:      it can be heard (or rests because nothing here makes a sound).
 */
export type SoundState = "off" | "waiting" | "failed" | "on";

/** `near`: 2 the visitor is in it, 1 it is close, 0 somewhere else. */
type Entry = { score: Score; stage: Stage | null; tick: ((dt: number) => void) | null; near: 0 | 1 | 2; fade: number; away: number };

/**
 * Phones with a silent switch. Pressing a sound control means "play this", as
 * it does for a video, whatever the switch says. A choice remembered from
 * another day doesn't: then the phone's own setting is left alone, so the site
 * never surprises anyone in a quiet room. (Safari only; elsewhere there is no switch.)
 */
function session(type: "playback" | "auto") {
  const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  try {
    if (s && s.type !== type) s.type = type;
  } catch {} // an older one that can't be told
}

class Engine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private layers!: Record<Layer, GainNode>;
  private levels: Record<Layer, number> = { world: 1, touch: 1 };
  private entries = new Set<Entry>();
  private listeners = new Set<() => void>();
  private want: boolean | undefined;
  private wired = false;

  /** Its clock is moving, or was when it was last put to rest on purpose. */
  private alive = false;
  private failed = false;
  /** Started inside a gesture and not yet seen to run: keep it awake until it has been, even if nothing here makes a sound. */
  private proving: "" | "press" | "tap" = "";
  /** Start again with a new context: this one was given its chance. */
  private spent = false;
  /** Not one sound could be made: the connection went away before the code for them had arrived. */
  private barren = false;
  private quiet = 0; // ms since the last heartbeat
  private beat = 0;
  private rest = 0;

  private buffers = new Map<SoundName, AudioBuffer>();
  private tries = new Map<SoundName, number>();
  private making: SoundName | null = null;
  private worker: Worker | null = null;

  // ---- what the page may know ----

  /** The visitor's choice, today's or an earlier one. Says nothing about being allowed to play. */
  wanted = () => {
    if (this.want === undefined) {
      this.want = false;
      try {
        this.want = localStorage.getItem(KEY) === "on";
      } catch {}
      if (this.want) this.wire();
    }
    return this.want;
  };
  /** What a control may show. */
  state = (): SoundState => (!this.wanted() ? "off" : this.failed || this.barren ? "failed" : this.alive ? "on" : "waiting");
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  private tell() {
    this.listeners.forEach((l) => l());
  }

  /**
   * A press on any sound control. Lit, it turns the sound off. In every other
   * state somebody is asking to hear something, so it never switches off what
   * wasn't playing.
   */
  press = () => {
    const on = this.state() !== "on";
    this.want = on;
    this.failed = false;
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {}
    session(on ? "playback" : "auto"); // before the hardware is asked for
    if (on) {
      this.wire();
      this.again();
      this.unlock("press");
    } else {
      this.alive = false;
      this.proving = "";
      this.settle();
    }
    this.tell();
  };
  private again = () => {
    this.barren = false;
    this.tries.clear();
    void this.make();
  };
  /** 0..1 for one layer, for whoever wants to balance them later. */
  level(layer: Layer, v: number) {
    this.levels[layer] = v;
    if (this.ctx) this.layers[layer].gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  // ---- being allowed to play ----

  private wire() {
    if (this.wired) return;
    this.wired = true;
    // The sound controls answer for themselves: waking it here as well would make their own press switch it off again.
    const tap = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest("[data-sound]"))) this.unlock("tap");
    };
    for (const e of ["pointerup", "touchend", "keydown", "click"]) window.addEventListener(e, tap, { capture: true, passive: true });
    const back = () => this.settle();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    window.addEventListener("focus", back);
    window.addEventListener("online", this.again);
    window.addEventListener("pagehide", () => void this.ctx?.suspend().catch(() => {}));
  }
  /** Inside a gesture: the only moment a browser lets sound start, or start again after it took it away. */
  private unlock(how: "press" | "tap") {
    if (!this.want || document.hidden) return;
    const { ctx } = this;
    if (ctx && this.alive && (ctx.state === "running" || !this.needed())) return; // playing, or resting on purpose
    if (how === "tap" && navigator.userActivation?.isActive === false) return; // the end of a scroll: the browser wouldn't take it for an answer
    try {
      if (!ctx || this.spent || ctx.state === "closed") this.build();
      const c = this.ctx!;
      const s = c.createBufferSource(); // one silent sample: older phones only count a sound that was really started
      s.buffer = c.createBuffer(1, 1, c.sampleRate);
      s.connect(c.destination);
      s.start();
      void c.resume().catch(() => {});
    } catch {
      this.ctx = null; // no audio hardware, or too many tabs holding it
      this.alive = false;
      this.failed = how === "press";
      return this.tell();
    }
    if (this.proving !== "press") this.proving = how;
    this.quiet = 0;
    this.settle();
    void this.make();
  }
  private build() {
    const old = this.ctx;
    this.ctx = null;
    this.spent = false;
    this.alive = false;
    for (const e of this.entries) this.close(e);
    if (old && old.state !== "closed") void old.close().catch(() => {});
    // a small device gets a little more air between two buffers, so a busy picture can't make it stutter
    const ctx = (this.ctx = new AudioContext({ latencyHint: window.matchMedia("(pointer: coarse)").matches ? "balanced" : "interactive" }));
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -8;
    limit.knee.value = 6;
    limit.ratio.value = 12;
    limit.attack.value = 0.002;
    limit.release.value = 0.18;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limit).connect(ctx.destination);
    const layer = (l: Layer) => {
      const g = ctx.createGain();
      g.gain.value = this.levels[l];
      g.connect(this.master);
      return g;
    };
    this.layers = { world: layer("world"), touch: layer("touch") };
    if (old && old.sampleRate !== ctx.sampleRate) this.buffers.clear(); // other headphones: echoes only fit the rate they were made for
    ctx.addEventListener("statechange", () => ctx === this.ctx && this.listening() && this.pulse(60));
    if (process.env.NODE_ENV === "development") Object.assign(window, { __audio: { engine: this, ctx, tap: limit } });
  }

  // ---- staying awake, and knowing it ----

  private needed() {
    return !!this.want && !document.hidden && [...this.entries].some((e) => e.near === 2);
  }
  private listening() {
    return this.needed() || (!!this.proving && !!this.want && !document.hidden);
  }
  /** Fades up or down, then lets the audio hardware rest. */
  private settle() {
    const { ctx } = this;
    if (!ctx || ctx.state === "closed") return;
    clearTimeout(this.rest);
    const t = ctx.currentTime;
    const on = this.needed();
    this.master.gain.setTargetAtTime(on ? LEVEL : 0, t, on ? 0.12 : document.hidden ? 0.03 : 0.1);
    if (this.listening()) {
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      return this.pulse(60);
    }
    clearTimeout(this.beat);
    this.quiet = 0;
    this.rest = window.setTimeout(() => void ctx.suspend().catch(() => {}), document.hidden ? 150 : 600);
  }
  /** Looks whether time passes for the audio hardware, often at first, then once a second. */
  private pulse(ms: number) {
    clearTimeout(this.beat);
    const { ctx } = this;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.beat = window.setTimeout(() => {
      if (ctx !== this.ctx || !this.listening()) return;
      if (ctx.state === "running" && ctx.currentTime > t) {
        this.quiet = 0;
        this.proving = "";
        if (!this.alive || this.failed) {
          this.alive = true;
          this.failed = false;
          this.tell();
        }
        return this.needed() ? this.pulse(1000) : this.settle();
      }
      this.quiet += ms;
      if (this.alive && this.quiet > LOST) {
        this.alive = false;
        this.tell();
      }
      if (this.proving && this.quiet > FAILED) {
        this.failed = this.proving === "press";
        this.proving = "";
        this.spent = true;
        this.tell();
      }
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      // it says it is running and its clock stands still: being stopped first brings it back
      else if (this.quiet > 900) void ctx.suspend().then(() => (this.listening() ? ctx.resume() : undefined)).catch(() => {});
      this.pulse(Math.min(1000, ms * 2));
    }, ms);
  }

  // ---- making the sounds ----

  private next() {
    for (const near of [2, 1] as const)
      for (const e of this.entries)
        if (e.near === near) {
          const n = e.score.sounds.find((s) => !this.buffers.has(s) && (this.tries.get(s) ?? 0) < 3);
          if (n) return n;
        }
  }
  /** One at a time, so that what comes next can still change while the visitor moves on. */
  private async make() {
    if (this.making) return;
    const { ctx } = this;
    const name = (this.making = (this.want && ctx && this.next()) || null);
    if (!name || !ctx) {
      this.worker?.terminate();
      this.worker = null;
      return;
    }
    const rate = ctx.sampleRate;
    try {
      const wave = await this.compute(name, rate).catch(async () => {
        this.worker?.terminate();
        this.worker = null;
        return (await import("./synth")).SOUNDS[name](rate); // no worker: the page does it
      });
      const b = new AudioBuffer({ numberOfChannels: wave.channels.length, length: wave.channels[0].length, sampleRate: wave.rate });
      wave.channels.forEach((c, i) => b.copyToChannel(c, i));
      this.buffers.set(name, b);
      for (const e of this.entries) e.stage?.arrive(name);
    } catch {
      // the connection went away: try again shortly, and after the third time wait for the visitor to ask
      const n = (this.tries.get(name) ?? 0) + 1;
      this.tries.set(name, n);
      if (n > 2 && !this.buffers.size) {
        this.barren = true;
        this.tell();
      }
      await new Promise((r) => setTimeout(r, 1200 * n));
    }
    this.making = null;
    void this.make();
  }
  private compute(name: SoundName, rate: number) {
    return new Promise<Wave>((ok, no) => {
      const w = (this.worker ??= new Worker(new URL("./synth.worker.ts", import.meta.url), { type: "module" }));
      w.onmessage = (e: MessageEvent<{ name: SoundName; wave: Wave }>) => e.data.name === name && ok(e.data.wave);
      w.onerror = no;
      w.postMessage({ name, rate });
    });
  }

  // ---- the sections ----

  private close(e: Entry) {
    e.stage?.dispose();
    e.stage = e.tick = null;
    e.fade = -1;
  }
  /** A section takes its seat; its sounds are made when it is `near` and somebody is listening. */
  join(score: Score): Seat {
    const e: Entry = { score, stage: null, tick: null, near: 0, fade: -1, away: 0 };
    this.entries.add(e);
    return {
      tick: (dt, awake, near = awake) => {
        const n = awake ? 2 : near ? 1 : 0;
        if (n !== e.near) {
          const heard = (n === 2) !== (e.near === 2);
          e.near = n;
          if (heard) this.settle();
          void this.make();
        }
        if (!this.want || !this.ctx) return;
        // far away: the place is taken down (what it is made of stays computed) and put up again on return
        e.away = n ? 0 : e.away + dt;
        if (e.stage && e.away > KEEP) this.close(e);
        if (n && !e.stage) {
          e.stage = new Stage(this.ctx, this.layers, this.buffers);
          e.tick = score.open(e.stage).tick;
        }
        if (!e.stage || !e.tick) return;
        const f = awake ? 1 : 0;
        if (f !== e.fade) {
          e.fade = f;
          for (const l of ["world", "touch"] as const) e.stage.out[l].gain.setTargetAtTime(f, this.ctx.currentTime, 0.15);
        }
        if (awake && this.ctx.state === "running") e.tick(dt);
      },
      leave: () => {
        this.entries.delete(e);
        e.stage?.dispose();
        this.settle();
      },
    };
  }

}

export const audio = new Engine();
/** What the sound is doing. "off" during server rendering. */
export const useSound = () => useSyncExternalStore(audio.subscribe, audio.state, () => "off" as SoundState);

if (process.env.NODE_ENV === "development" && typeof window !== "undefined" && new URLSearchParams(location.search).has("sound-check")) void import("./diagnose");
