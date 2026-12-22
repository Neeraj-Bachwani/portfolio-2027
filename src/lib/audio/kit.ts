import { endState } from "@/lib/endState";
import type { Stage } from "./engine";
import type { SoundName } from "./synth";

export type Point = readonly [x: number, y: number, z: number];
/** Somewhere to listen from, and which way. */
export type Pose = { x: number; y: number; z: number; fx: number; fy: number; fz: number };

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const pick = <X,>(xs: readonly X[]) => xs[Math.floor(Math.random() * xs.length)];
export const between = (a: number, b: number) => mix(a, b, Math.random());

/** The few things every score builds with. */
export function kit(stage: Stage) {
  const { ctx } = stage;
  const fine = !window.matchMedia("(pointer: coarse)").matches;
  const set = (p: AudioParam, v: number, tc = 0.08) => p.setTargetAtTime(v, ctx.currentTime, tc);
  const gain = (v: number, to: AudioNode) => {
    const g = stage.node(ctx.createGain());
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const move = (n: PannerNode, x: number, y: number, z: number) => {
    if (n.positionX) {
      n.positionX.value = x;
      n.positionY.value = y;
      n.positionZ.value = z;
    } else n.setPosition(x, y, z);
  };
  const place = (p: Point, to: AudioNode, ref: number) => {
    const n = stage.node(ctx.createPanner());
    n.panningModel = fine ? "HRTF" : "equalpower";
    n.distanceModel = "inverse";
    n.refDistance = ref || 1;
    n.rolloffFactor = ref ? 1 : 0; // 0: only its direction, somebody else sets how loud
    move(n, p[0], p[1], p[2]);
    n.connect(to);
    return n;
  };
  const echo = (name: SoundName, to: AudioNode) => {
    const c = stage.node(ctx.createConvolver());
    stage.when(name, (b) => void (c.buffer = b));
    c.connect(to);
    return c;
  };
  const filter = (type: BiquadFilterType, f: number, to: AudioNode, q = 0.5) => {
    const b = stage.node(ctx.createBiquadFilter());
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(to);
    return b;
  };
  /**
   * The page has one pair of ears. Two places can be heard at once (the shrine
   * and the telephone beyond its gate), so they are always where the final act
   * has them, and the shrine is carried to them (see `relative`).
   */
  const listen = () => {
    const ear = ctx.listener;
    const { x, y, z, fx, fy, fz } = endState.ear;
    if (!ear.positionX) {
      ear.setPosition(x, y, z);
      ear.setOrientation(fx, fy, fz, 0, 1, 0);
      return;
    }
    set(ear.positionX, x, 0.03);
    set(ear.positionY, y, 0.03);
    set(ear.positionZ, z, 0.03);
    // the way we look; when that is straight down, "up" is what lies ahead
    const h = Math.hypot(fx, fz) || 1e-3;
    set(ear.forwardX, fx, 0.03);
    set(ear.forwardY, fy, 0.03);
    set(ear.forwardZ, fz, 0.03);
    set(ear.upX, (-fx * fy) / h, 0.03);
    set(ear.upY, h, 0.03);
    set(ear.upZ, (-fz * fy) / h, 0.03);
  };
  return { set, gain, move, place, echo, filter, listen };
}

const axes = ({ fx, fy, fz }: Pose) => {
  const h = Math.hypot(fx, fz) || 1e-3;
  const u: Point = [(-fx * fy) / h, h, (-fz * fy) / h];
  return { u, r: [fy * u[2] - fz * u[1], fz * u[0] - fx * u[2], fx * u[1] - fy * u[0]] as Point };
};
/** Where a thing seen from `from` has to be to sound the same from where the page's ears are. */
export function relative(p: Point, from: Pose): Point {
  const to = endState.ear;
  const [dx, dy, dz] = [p[0] - from.x, p[1] - from.y, p[2] - from.z];
  const a = axes(from);
  const b = axes(to);
  const r = dx * a.r[0] + dy * a.r[1] + dz * a.r[2];
  const u = dx * a.u[0] + dy * a.u[1] + dz * a.u[2];
  const f = dx * from.fx + dy * from.fy + dz * from.fz;
  return [to.x + b.r[0] * r + b.u[0] * u + to.fx * f, to.y + b.r[1] * r + b.u[1] * u + to.fy * f, to.z + b.r[2] * r + b.u[2] * u + to.fz * f];
}

/** Things that happen by themselves now and then. */
export type Chance = { next: number; every: readonly [number, number]; do: () => void };
export function happen(list: Chance[], dt: number) {
  for (const c of list)
    if ((c.next -= dt) < 0) {
      c.next = between(c.every[0], c.every[1]);
      c.do();
    }
}
