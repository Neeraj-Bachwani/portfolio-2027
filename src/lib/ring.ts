/**
 * One telephone, one clock. The bell, the shaking set, the dial and the small
 * "incoming call" mark all read this, so they agree whether or not sound is on.
 */
export const RING = { cycle: 5.2, on: 1.9 } as const;

export const ring = { on: false, since: 0 };
const now = () => performance.now() / 1000;

/** Starting again while it is already ringing changes nothing: there is only ever one call. */
export function setRinging(on: boolean) {
  if (on === ring.on) return;
  ring.on = on;
  ring.since = now();
}
/** Seconds into the current cycle, or -1 when nobody is calling. */
export const ringPhase = () => (ring.on ? (now() - ring.since) % RING.cycle : -1);
export const striking = () => {
  const p = ringPhase();
  return p >= 0 && p < RING.on;
};
