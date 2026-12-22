"use client";

import { useSyncExternalStore } from "react";
import type { SoundName, Wave } from "./synth";

/**
 * The site's one audio system.
 *
 * - Silent until the visitor asks: no AudioContext exists before that. The
 *   choice is remembered, and on a later visit takes effect with the first
 *   click, tap or key, which is as early as browsers allow.
 * - Two layers with their own faders: `world` (places) and `touch` (things the
 *   visitor does). Both end in one fader and a limiter.
 * - A section plays through a Stage (see `stage`): its own fader, its own
 *   sources, gone when it is disposed. A named voice can only exist once.
 * - The context sleeps when the tab is hidden, when no stage is awake, and when muted.
 * - Sounds are computed once, in a worker, when a stage first asks for them.
 */
export type Layer = "world" | "touch";
const KEY = "nb:sound";
const LEVEL = 0.9;

export class Stage {
  readonly out: Record<Layer, GainNode>;
  private voices = new Map<string, Voice>();
  private live = new Set<AudioScheduledSourceNode>();
  private nodes: AudioNode[] = [];
  constructor(
    readonly ctx: AudioContext,
    layers: Record<Layer, GainNode>,
    private buffers: Map<SoundName, AudioBuffer>,
  ) {
    const make = (l: Layer) => {
      const g = this.node(ctx.createGain());
      g.connect(layers[l]);
      return g;
    };
    this.out = { world: make("world"), touch: make("touch") };
  }
  node<T extends AudioNode>(n: T) {
    this.nodes.push(n);
    return n;
  }
  buffer(name: SoundName) {
    return this.buffers.get(name)!;
  }
  /** A sound that is always there and only gets louder or softer. Asking twice gives the same one. */
  loop(name: SoundName, to: AudioNode): Voice {
    const had = this.voices.get(name);
    if (had) return had;
    const src = this.node(this.ctx.createBufferSource());
    src.buffer = this.buffer(name);
    src.loop = true;
    const gain = this.node(this.ctx.createGain());
    gain.gain.value = 0;
    src.connect(gain).connect(to);
    src.start(0, Math.random() * src.buffer.duration);
    this.live.add(src);
    const v = { src, gain };
    this.voices.set(name, v);
    return v;
  }
  /** Something that happens. With a `slot`, it replaces whatever was in that slot. */
  play(name: SoundName, to: AudioNode, { gain = 1, rate = 1, offset = 0, slot }: { gain?: number; rate?: number; offset?: number; slot?: string } = {}): Voice {
    if (slot) this.cut(slot, 0.02);
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer(name);
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(to);
    src.start(0, offset);
    const v = { src, gain: g };
    if (slot) this.voices.set(slot, v);
    this.live.add(src);
    src.onended = () => {
      this.live.delete(src);
      g.disconnect();
      if (slot && this.voices.get(slot) === v) this.voices.delete(slot);
    };
    return v;
  }
  /** Stops what is in a slot, over `t` seconds. */
  cut(slot: string, t: number) {
    const v = this.voices.get(slot);
    if (!v) return;
    this.voices.delete(slot);
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, t / 4);
    v.src.stop(now + t * 1.5);
  }
  has(slot: string) {
    return this.voices.has(slot);
  }
  dispose() {
    for (const s of this.live) {
      s.onended = null;
      try {
        s.stop();
      } catch {} // never started
      s.disconnect();
    }
    for (const n of this.nodes) n.disconnect();
    this.live.clear();
    this.voices.clear();
  }
}
export type Voice = { src: AudioBufferSourceNode; gain: GainNode };
/** What a section hands in: which sounds it needs, and how to set them up. */
export type Score = { sounds: readonly SoundName[]; open: (stage: Stage) => { tick: (dt: number) => void } };
/** What it gets back. */
export type Seat = { tick: (dt: number, awake: boolean, near?: boolean) => void; leave: () => void };

type Entry = { score: Score; stage: Stage | null; tick: ((dt: number) => void) | null; awake: boolean; loading: boolean; fade: number; away: number };
/** Seconds a place is kept standing after the visitor has left its neighbourhood. */
const KEEP = 4;

class Engine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private layers!: Record<Layer, GainNode>;
  private buffers = new Map<SoundName, AudioBuffer>();
  private pending = new Map<SoundName, Promise<void>>();
  private worker: Worker | null = null;
  private entries = new Set<Entry>();
  private listeners = new Set<() => void>();
  private levels: Record<Layer, number> = { world: 1, touch: 1 };
  private want: boolean | undefined;
  private sleep = 0;
  private wired = false;

  /** The visitor's choice (not whether anything is audible right now). */
  isOn = () => {
    if (this.want === undefined) {
      this.want = false;
      try {
        this.want = localStorage.getItem(KEY) === "on";
      } catch {}
      if (this.want) this.wire();
    }
    return this.want;
  };
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  /** Call from a click, tap or key. */
  set(on: boolean) {
    this.want = on;
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {}
    if (on) {
      this.wire();
      this.unlock();
    }
    this.settle();
    this.listeners.forEach((l) => l());
  }
  /** 0..1 for one layer, for whoever wants to balance them later. */
  level(layer: Layer, v: number) {
    this.levels[layer] = v;
    if (this.ctx) this.layers[layer].gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /** Browsers only start audio inside a gesture, and phones take it away again (calls, lock screen). */
  private wire() {
    if (this.wired) return;
    this.wired = true;
    for (const e of ["pointerup", "touchend", "keydown", "click"]) window.addEventListener(e, () => this.want && this.unlock(), { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => this.settle());
    window.addEventListener("pagehide", () => void this.ctx?.suspend());
  }
  private unlock() {
    if (!this.ctx) {
      if (!("AudioContext" in window)) return;
      const ctx = (this.ctx = new AudioContext({ latencyHint: "interactive" }));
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
      if (process.env.NODE_ENV === "development") Object.assign(window, { __audio: { engine: this, ctx, tap: limit } });
      this.settle();
    } else if (this.ctx.state !== "running" && this.needed()) void this.ctx.resume().catch(() => {});
  }
  private needed() {
    return !!this.want && !document.hidden && [...this.entries].some((e) => e.awake);
  }
  /** Fades up or down, then lets the audio hardware rest. */
  private settle() {
    const { ctx } = this;
    if (!ctx) return;
    clearTimeout(this.sleep);
    const on = this.needed();
    const t = ctx.currentTime;
    if (on) {
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      this.master.gain.setTargetAtTime(LEVEL, t, 0.12);
    } else {
      this.master.gain.setTargetAtTime(0, t, document.hidden ? 0.03 : 0.1);
      this.sleep = window.setTimeout(() => void ctx.suspend().catch(() => {}), document.hidden ? 150 : 600);
    }
  }

  private load(name: SoundName) {
    let p = this.pending.get(name);
    if (!p) {
      p = new Promise<Wave>((ok, no) => {
        this.worker ??= new Worker(new URL("./synth.worker.ts", import.meta.url), { type: "module" });
        const w = this.worker;
        const hear = (e: MessageEvent<{ name: SoundName; wave: Wave }>) => {
          if (e.data.name !== name) return;
          w.removeEventListener("message", hear);
          ok(e.data.wave);
        };
        w.addEventListener("message", hear);
        w.addEventListener("error", no, { once: true });
        w.postMessage({ name, rate: this.ctx!.sampleRate });
      })
        .catch(async () => (await import("./synth")).SOUNDS[name](this.ctx!.sampleRate)) // no worker: the page does it
        .then((wave) => {
          const b = this.ctx!.createBuffer(wave.channels.length, wave.channels[0].length, wave.rate);
          wave.channels.forEach((c, i) => b.copyToChannel(c, i));
          this.buffers.set(name, b);
        });
      this.pending.set(name, p);
    }
    return p;
  }
  private async open(e: Entry) {
    e.loading = true;
    await Promise.all(e.score.sounds.map((n) => this.load(n)));
    e.loading = false;
    if (![...this.entries].some((o) => o.loading)) {
      this.worker?.terminate();
      this.worker = null;
    }
    if (!this.entries.has(e) || !this.ctx) return;
    e.stage = new Stage(this.ctx, this.layers, this.buffers);
    e.tick = e.score.open(e.stage).tick;
  }

  /** A section takes its seat; its sounds are made when it is `near` and somebody is listening. */
  join(score: Score): Seat {
    const e: Entry = { score, stage: null, tick: null, awake: false, loading: false, fade: -1, away: 0 };
    this.entries.add(e);
    return {
      tick: (dt, awake, near = awake) => {
        if (awake !== e.awake) {
          e.awake = awake;
          this.settle();
        }
        if (!this.want || !this.ctx) return;
        // far away: the place is taken down (what it is made of stays computed) and put up again on return
        e.away = awake || near ? 0 : e.away + dt;
        if (e.stage && e.away > KEEP) {
          e.stage.dispose();
          e.stage = e.tick = null;
          e.fade = -1;
        }
        if ((awake || near) && !e.stage && !e.loading) void this.open(e);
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
/** Whether the visitor has sound on. Off during server rendering. */
export const useSound = () => useSyncExternalStore(audio.subscribe, audio.isOn, () => false);
