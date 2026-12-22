import * as THREE from "three";
import world from "./world.json";
import { TELEVISIONS } from "./televisions";

type V3 = [number, number, number];
export type Pose = { p: THREE.Vector3; d: THREE.Vector3; f: number };

const K = world.path.map((k) => [k.w, ...k.p, ...k.d, k.f]);
const N = K.length;
const COLS = 8;

// Monotone tangents (Fritsch-Carlson): the camera never overshoots a station,
// so it can't swing back or dip between two poses.
const M: number[][] = K.map(() => new Array(COLS).fill(0));
for (let c = 1; c < COLS; c++) {
  const s = (i: number) => (K[i + 1][c] - K[i][c]) / (K[i + 1][0] - K[i][0]);
  for (let i = 1; i < N - 1; i++) {
    const a = s(i - 1);
    const b = s(i);
    if (a * b <= 0) continue;
    const h0 = K[i][0] - K[i - 1][0];
    const h1 = K[i + 1][0] - K[i][0];
    M[i][c] = (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  }
  M[0][c] = s(0) * 0.6;
  M[N - 1][c] = s(N - 2);
}

const out = new Array(COLS).fill(0) as number[];
export function samplePath(w: number, pose: Pose) {
  const x = THREE.MathUtils.clamp(w, 0, 1);
  let i = 0;
  while (i < N - 2 && x > K[i + 1][0]) i++;
  const h = K[i + 1][0] - K[i][0];
  const t = (x - K[i][0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  for (let c = 1; c < COLS; c++)
    out[c] = (2 * t3 - 3 * t2 + 1) * K[i][c] + (t3 - 2 * t2 + t) * h * M[i][c] + (3 * t2 - 2 * t3) * K[i + 1][c] + (t3 - t2) * h * M[i + 1][c];
  pose.p.set(out[1], out[2], out[3]);
  pose.d.set(out[4], out[5], out[6]).normalize();
  pose.f = out[7];
}

export type Screen = { c: THREE.Vector3; n: THREE.Vector3; r: THREE.Vector3; u: THREE.Vector3; w: number; h: number };
const v = (a: number[]) => new THREE.Vector3(...(a as V3));
export const SCREENS: Screen[] = TELEVISIONS.map(({ set }) => {
  const s = world.screens[set];
  return { c: v(s.c), n: v(s.n), r: v(s.r), u: v(s.u), w: s.w, h: s.h };
});

/** Pose in front of one screen, leaving room for the caption beside (wide) or below (tall) it. */
export function screenPose(i: number, aspect: number, pose: Pose) {
  const s = SCREENS[i];
  const wide = aspect > 1;
  pose.f = 34;
  const t = Math.tan((pose.f * Math.PI) / 360);
  const D = wide ? s.h / 0.56 / (2 * t) : s.w / 0.86 / (2 * t * aspect);
  const halfH = D * t;
  pose.p.copy(s.c).addScaledVector(s.n, D);
  if (wide) pose.p.addScaledVector(s.r, halfH * aspect * 0.3);
  else pose.p.addScaledVector(s.u, -halfH * 0.22);
  pose.d.copy(s.n).negate();
}

export const LAMPS = world.lamps.map((l) => ({ p: v(l.p), amber: l.k === "safe_a", zone: l.z }));
export const ZONES = Object.fromEntries(Object.entries(world.zones).map(([k, z]) => [k, { p: v(z.p), rz: z.rz }])) as Record<string, { p: THREE.Vector3; rz: number }>;

/** Vertical fov that keeps at least `minH` degrees across on narrow screens. */
export function fitFov(f: number, aspect: number) {
  const minH = 33;
  const need = (2 * Math.atan(Math.tan((minH * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return Math.min(Math.max(f, need), 68);
}
