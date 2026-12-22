/**
 * What a live world and the photographs that stand in for it tell each other,
 * one of these per section. Written and read every frame: no React, no three.js.
 *
 * The rule is that visitors always see the place they have scrolled to. If the
 * world can draw it, it does. If it can't yet, a photograph of that place lies
 * over it (components/scene/Place), and is taken away once the world is there.
 */
export type Live = {
  /** The world can draw this place now. Null while there is no world. */
  can: ((w: number) => boolean) | null;
  /** 0 → 1: how much of the photograph lies over the live picture. At 1 the world may do under it what it likes. */
  over: number;
  /** Pictures the world has drawn since it was covered. */
  drawn: number;
};
export const live = (): Live => ({ can: null, over: 1, drawn: 0 });
