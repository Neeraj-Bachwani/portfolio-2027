import type { SoundName } from "./synth";

export type Layer = "world" | "touch";
export type Voice = { src: AudioBufferSourceNode; gain: GainNode };
/** What a section hands in: which sounds it needs (the ones heard first come first), and how to set them up. */
export type Score = { sounds: readonly SoundName[]; open: (stage: Stage) => { tick: (dt: number) => void } };
/** What it gets back. */
export type Seat = { tick: (dt: number, awake: boolean, near?: boolean) => void; leave: () => void };

type Play = {
  gain?: number;
  rate?: number;
  offset?: number;
  slot?: string;
  /** Not made yet? Then come in as soon as it is, at the point it would have reached by then. Without this it is left out. */
  late?: boolean;
};

/**
 * Everything one section plays through: its own fader, its own sources, gone
 * when it is disposed. A named voice can only exist once. It can be put up
 * before its sounds have been made; each joins softly when it is there.
 */
export class Stage {
  readonly out: Record<Layer, GainNode>;
  private voices = new Map<string, Voice>();
  private live = new Set<AudioScheduledSourceNode>();
  private nodes: AudioNode[] = [];
  private expected = new Map<SoundName, ((b: AudioBuffer) => void)[]>();
  constructor(
    readonly ctx: AudioContext,
    layers: Record<Layer, GainNode>,
    private buffers: ReadonlyMap<SoundName, AudioBuffer>,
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
  /** Hands over a sound: now, or when it has been made. */
  when(name: SoundName, give: (b: AudioBuffer) => void) {
    const b = this.buffers.get(name);
    if (b) return give(b);
    const all = this.expected.get(name) ?? [];
    all.push(give);
    this.expected.set(name, all);
  }
  /** The engine has made a sound. */
  arrive(name: SoundName) {
    const all = this.expected.get(name);
    this.expected.delete(name);
    all?.forEach((give) => give(this.buffers.get(name)!));
  }
  /** A sound that is always there and only gets louder or softer. Asking twice gives the same one. */
  loop(name: SoundName, to: AudioNode): Voice {
    const had = this.voices.get(name);
    if (had) return had;
    const { ctx } = this;
    const src = this.node(ctx.createBufferSource());
    src.loop = true;
    const gain = this.node(ctx.createGain());
    gain.gain.value = 0;
    gain.connect(to);
    if (this.buffers.has(name)) src.connect(gain);
    else {
      // whoever sets the level doesn't know it is late, so it brings its own fade
      const fade = this.node(ctx.createGain());
      fade.gain.value = 0;
      src.connect(fade).connect(gain);
      this.when(name, () => fade.gain.setTargetAtTime(1, ctx.currentTime, 0.25));
    }
    this.when(name, (b) => {
      src.buffer = b;
      src.start(0, Math.random() * b.duration);
      this.live.add(src);
    });
    const v = { src, gain };
    this.voices.set(name, v);
    return v;
  }
  /** Something that happens. With a `slot`, it replaces whatever was in that slot. */
  play(name: SoundName, to: AudioNode, { gain = 1, rate = 1, offset = 0, slot, late }: Play = {}) {
    const b = this.buffers.get(name);
    if (!b && !late) return;
    if (slot) this.cut(slot, 0.02);
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(to);
    const v = { src, gain: g };
    if (slot) this.voices.set(slot, v);
    const done = () => {
      this.live.delete(src);
      g.disconnect();
      if (slot && this.voices.get(slot) === v) this.voices.delete(slot);
    };
    src.onended = done;
    const asked = ctx.currentTime;
    this.when(name, (b) => {
      const at = offset + (ctx.currentTime - asked) * rate;
      if (at >= b.duration || (slot && this.voices.get(slot) !== v)) return done(); // over before it could be heard
      src.buffer = b;
      src.start(0, at);
      this.live.add(src);
    });
  }
  /** Stops what is in a slot, over `t` seconds. */
  cut(slot: string, t: number) {
    const v = this.voices.get(slot);
    if (!v) return;
    this.voices.delete(slot);
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, t / 4);
    if (this.live.has(v.src)) v.src.stop(now + t * 1.5);
  }
  has(slot: string) {
    return this.voices.has(slot);
  }
  dispose() {
    this.expected.clear();
    for (const s of this.live) {
      s.onended = null;
      s.stop();
      s.disconnect();
    }
    for (const n of this.nodes) n.disconnect();
    this.live.clear();
    this.voices.clear();
  }
}
