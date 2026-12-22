import { live } from "./live";

/**
 * Shared, mutable state of THE_OTHER_END. Written by the section, read inside
 * the frame loop (no React renders while scrolling).
 *
 * `w` is where the visitor is in the act:
 *   0 → 1  white room, call, the receiver's fall, arrival (see STOP)
 *   2      contact    3  order slip    4 → 5  looking up, lanterns out
 */
export const endState = {
  w: 0,
  /** What is actually seen: where the camera is on its way there, or the photograph that stands in for it. */
  shown: 0,
  live: live(),
  /** 0 → 1 while the answer key is held. The dial winds with it. */
  hold: 0,
  /** True while the call is carrying the visitor down. */
  riding: false,
  /** The page has scrolled out of the section: whatever the camera was still catching up with is over. */
  left: false,
  answered: false,
  calm: false,
  pointer: { x: 0, y: 0 },
  /** How far down the call can be taken: 0, to the edge, or all the way (5). */
  limit: 0,
  /** 0 | 1: the hammers are striking right now (lib/ring). The bell shakes with it, heard or not. */
  strike: 0,
  /** What the ears need to know, written by the scene every frame. */
  ear: { x: 0.85, y: 35.7, z: 31, fx: 0, fy: 0, fz: -1 },
  receiver: { x: 1.56, y: 35.1, z: 2.96 },
  /** Sideways speed and place of the hanging receiver, metres. */
  swing: { x: 0, v: 0 },
  /** Goes up by one each time the cord takes the weight; `pull` is how hard. */
  caught: 0,
  pull: 0,
};

/** Where things happen in `w`. */
export const STOP = { ring: 0.15, call: 0.225, gone: 0.3, store: 0.84, end: 1 } as const;
export const END_EVENT = "end:loaded";

/** An answered call: seconds → w. The receiver is lifted, held for a silent moment, goes over the edge, drops, is caught. */
const RIDE: readonly (readonly [number, number])[] = [[0, STOP.call], [0.5, 0.236], [1.25, 0.2445], [1.75, 0.257], [2.15, 0.274], [2.6, 0.3], [3.05, 0.332], [3.6, 0.38], [4.4, 0.46], [5.2, 0.55], [6.1, 0.65], [6.8, 0.72], [7.6, 0.782], [8.9, STOP.store]];
export const RIDE_SECONDS = RIDE[RIDE.length - 1][0];
export function rideAt(t: number) {
  let i = 0;
  while (i < RIDE.length - 2 && t > RIDE[i + 1][0]) i++;
  const d = (k: number) => (k <= 0 ? 0.01 : k >= RIDE.length - 1 ? 0 : (RIDE[k + 1][1] - RIDE[k - 1][1]) / (RIDE[k + 1][0] - RIDE[k - 1][0]));
  const [t0, a] = RIDE[i];
  const [t1, b] = RIDE[i + 1];
  const h = t1 - t0;
  const x = Math.min(1, Math.max(0, (t - t0) / h));
  const x2 = x * x;
  const x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * h * d(i) + (3 * x2 - 2 * x3) * b + (x3 - x2) * h * d(i + 1);
}
/** Seconds into the ride for a given w, so a visitor who has scrolled ahead is picked up where they are. */
export function rideFrom(w: number) {
  let t = 0;
  while (t < RIDE_SECONDS && rideAt(t) < w) t += 0.02;
  return t;
}
/** Reduced motion: the fall is five held pictures instead of a flight. */
export const CALM_STOPS = [0.225, 0.3, 0.42, 0.51, 0.685, 0.84] as const;
/** The place the picture should show. */
export function aim() {
  const { w, calm } = endState;
  return calm && w > 0.24 && w < STOP.store ? (CALM_STOPS.findLast((s) => s <= w + 0.02) ?? w) : w;
}
