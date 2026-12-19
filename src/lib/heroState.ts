/**
 * Shared, mutable hero state. Written by GSAP / input handlers, read inside
 * useFrame. Plain object on purpose: no React re-renders at 60fps.
 */
export const heroState = {
  /** 0 → 1 entrance progress (GSAP timeline). */
  intro: 0,
  /** 0 → 1 scroll progress through the hero (ScrollTrigger). */
  scroll: 0,

  /** Mouse position in -1..1 (window space). Touch does not set this. */
  pointer: { x: 0, y: 0 },
  hasHover: false,

  /** Drag deltas in px, accumulated by input handlers, consumed per frame. */
  drag: { dx: 0, dy: 0 },
  dragging: false,
  /** performance.now() of the last user input. */
  lastInput: -Infinity,
  /** performance.now() of the last glitch request (e.g. on grab). */
  glitchKick: -Infinity,

  /** prefers-reduced-motion: the exit becomes a plain fade (no ASCII). */
  reducedMotion: false,

  /** True once the entrance timeline has started (the nav joins in). */
  introStarted: false,

  /** Current sculpture rotation, for the on-screen readout. */
  rotation: { x: 0, y: 0 },
};

/** DOM nodes that the 3D scene positions every frame (annotations, rings, readout). */
export const heroDom = {
  anchors: new Map<string, HTMLElement>(),
  lines: new Map<string, SVGLineElement>(),
  /** Screen-space start point of each leader line (label edge), px. */
  labelPoints: new Map<string, { x: number; y: number }>(),
  readout: null as HTMLElement | null,
};

/** Model is on the GPU; the entrance may start. */
export const HERO_READY_EVENT = "hero:ready";
/** The entrance timeline has started (fired by Hero). */
export const HERO_INTRO_EVENT = "hero:intro";
