import * as THREE from "three";

/**
 * Where the camera and the receiver are, as functions of `w` (lib/endState).
 * Positions are written in the lab's coordinates (x, y away from the camera, z up),
 * the same numbers as scripts/world.py in the-other-end-lab.
 */
export const H = 34; // floor of the white room
export const PED = { x: 1.55, y: -3, h: 0.95, w: 0.36 };
/** The white floor ends here, right behind the pedestal: a wall goes down from it. */
export const BRINK = PED.y + PED.w / 2;
export const lab = (x: number, y: number, z: number, v = new THREE.Vector3()) => v.set(x, z, -y);

/** Fritsch-Carlson: passes through every key, never overshoots. */
export function track(keys: number[][]) {
  const N = keys.length;
  const C = keys[0].length;
  const M = keys.map(() => new Array<number>(C).fill(0));
  for (let c = 1; c < C; c++) {
    const s = (i: number) => (keys[i + 1][c] - keys[i][c]) / (keys[i + 1][0] - keys[i][0]);
    for (let i = 1; i < N - 1; i++) {
      const a = s(i - 1);
      const b = s(i);
      if (a * b <= 0) continue;
      const h0 = keys[i][0] - keys[i - 1][0];
      const h1 = keys[i + 1][0] - keys[i][0];
      M[i][c] = (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
    }
    M[0][c] = s(0) * 0.5;
  }
  const out = new Array<number>(C).fill(0);
  return (w: number) => {
    const x = Math.min(Math.max(w, keys[0][0]), keys[N - 1][0]);
    let i = 0;
    while (i < N - 2 && x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const t = (x - keys[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    for (let c = 1; c < C; c++)
      out[c] = (2 * t3 - 3 * t2 + 1) * keys[i][c] + (t3 - 2 * t2 + t) * h * M[i][c] + (3 * t2 - 2 * t3) * keys[i + 1][c] + (t3 - t2) * h * M[i + 1][c];
    return out;
  };
}

type Key = [w: number, eye: [number, number, number], at: [number, number, number], fov: number];
const WIDE: Key[] = [
  [0, [0.85, -31, H + 1.7], [1.45, -3, H + 1.35], 28],
  [0.1, [0.3, -12, H + 1.58], [1.4, -3, H + 1.05], 28],
  [0.17, [0.93, -4.42, H + 1.36], [1.31, -3, H + 1.015], 29],
  [0.225, [0.98, -4.26, H + 1.33], [1.33, -3, H + 1.015], 29],
  [0.246, [0.99, -4.2, H + 1.36], [1.36, -3, H + 1.04], 30],
  [0.258, [0.97, -4.02, H + 1.5], [1.5, -2.88, H + 1.02], 34],
  [0.27, [0.93, -3.55, H + 1.58], [1.63, -2.62, H + 0.66], 40],
  [0.282, [0.93, -2.98, H + 1.3], [1.66, -2.42, H + 0.02], 44],
  [0.295, [1.0, -2.36, H + 0.62], [1.67, -2.34, H - 0.5], 46],
  [0.315, [1.05, -2.1, H - 0.5], [1.66, -2.2, H - 1.72], 46],
  [0.34, [1.08, -2.0, H - 2.85], [1.6, -2.1, H - 4.35], 46],
  [0.375, [0.98, -2.5, H - 6.1], [1.38, -2.25, H - 8.5], 46],
  [0.42, [0.6, -3.7, 24.4], [1.0, -2.98, 20.4], 46],
  [0.51, [-0.4, -5.2, 16.3], [0.75, -3.1, 9.6], 44],
  [0.6, [-0.95, -7, 10.4], [0.75, -1.7, 2], 42],
  [0.685, [-0.35, -9.3, 4.9], [0.45, -0.6, 2.15], 37],
  [0.76, [0.02, -10.9, 1.62], [0.3, -0.2, 2], 32],
  [0.84, [0.3, -10.1, 1.05], [0.26, 0, 1.72], 28.5],
  [1, [0.3, -9.5, 1.08], [0.28, 0, 1.72], 28.5],
  // from the right of the telephone, so that it hangs clear of the words beside it
  [2, [2.0, -7.6, 1.28], [2.66, 0, 1.78], 31],
  [3, [-0.78, -3.5, 1.5], [0.5, 0, 1.52], 36],
  [4, [-0.5, -5.3, 1.15], [0.9, -3.1, 9], 60],
  [5, [-1.15, -4.9, 1.35], [0.42, -4.33, 16], 34],
];
/** A tall frame looks at one thing at a time. */
const TALL: Record<number, Key> = {
  0.17: [0.17, [0.93, -4.8, H + 1.42], [1.53, -3, H + 1.3], 29],
  0.225: [0.225, [0.98, -4.66, H + 1.39], [1.53, -3, H + 1.29], 29],
  0.246: [0.246, [0.99, -4.5, H + 1.4], [1.53, -3, H + 1.22], 30],
  2: [2, [1.0, -7.6, 1.3], [1.02, 0, 2.2], 31],
  3: [3, [-0.95, -3.7, 1.5], [-0.55, 0, 1.6], 36],
};
const P = new THREE.Vector3();
const D = new THREE.Vector3();
const cam = (keys: Key[]) =>
  track(
    keys.map(([w, e, a, f]) => {
      lab(...e, P);
      lab(...a, D).sub(P).normalize();
      return [w, P.x, P.y, P.z, D.x, D.y, D.z, f];
    }),
  );
const wide = cam(WIDE);
const tall = cam(WIDE.map((k) => TALL[k[0]] ?? k));

export type Pose = { p: THREE.Vector3; d: THREE.Vector3; f: number };
export function cameraAt(w: number, aspect: number, pose: Pose) {
  // turning a tablet, or dragging a window: from one framing to the other without a jump
  const k = 1 - THREE.MathUtils.smoothstep(aspect, 0.78, 0.98);
  const o = (k >= 1 ? tall : wide)(w);
  pose.p.set(o[1], o[2], o[3]);
  pose.d.set(o[4], o[5], o[6]);
  let f = o[7];
  if (k > 0 && k < 1) {
    const t = tall(w);
    pose.p.lerp(P.set(t[1], t[2], t[3]), k);
    pose.d.lerp(P.set(t[4], t[5], t[6]), k);
    f += (t[7] - f) * k;
  }
  pose.d.normalize();
  const minH = 20 + 10 * THREE.MathUtils.smoothstep(w, 0.24, 0.3); // keep at least this many degrees across
  const need = (Math.atan(Math.tan((minH * Math.PI) / 360) / aspect) * 360) / Math.PI;
  pose.f = Math.min(Math.max(f, need), 72);
}

/** The telephone never leaves the pedestal. */
export const BASE = { x: PED.x, y: PED.y, z: H + PED.h + 0.0095, yaw: -0.3 };
/** Where the end of the cord comes to rest. */
export const HANG = 2.02;
/**
 * The receiver: middle of its grip, how far it has rolled over the edge, and how
 * much the cord has taken charge of it (0: held level, 1: hanging by its cord).
 */
const R0 = H + PED.h + 0.144;
export const receiverAt = track([
  [0, 1.5636, -2.9561, R0, 0, 0],
  [0.226, 1.5636, -2.9561, R0, 0, 0],
  [0.236, 1.572, -2.945, R0 + 0.088, 0.1, 0],
  [0.245, 1.576, -2.935, R0 + 0.094, 0.14, 0],
  [0.255, 1.6, -2.83, R0 + 0.075, -0.45, 0.02],
  [0.264, 1.5, -2.68, R0 - 0.05, -1.2, 0.2],
  [0.278, 1.52, -2.53, R0 - 0.75, -1.9, 0.7],
  [0.295, 1.64, -2.46, H - 0.35, -2, 1],
  [0.315, 1.71, -2.42, H - 1.45, -2, 1],
  [0.34, 1.68, -2.4, H - 3.9, -2, 1],
  [0.375, 1.5, -2.55, H - 7.3, -2, 1],
  [0.42, 1.08, -3.1, 22.5, -2, 1],
  [0.51, 0.85, -3.55, 13.1, -2, 1],
  [0.6, 1.25, -3.4, 6.4, -2, 1],
  [0.668, 1.25, -3.4, HANG - 0.22, -2, 1],
  [5, 1.25, -3.4, HANG - 0.22, -2, 1],
]);
