/**
 * Shared, mutable state of THE_BUILT. Written by ScrollTrigger and the DOM,
 * read inside the frame loop (no React renders while scrolling).
 */
export const builtState = {
  /** 0 → 1 scroll progress through the shrine. */
  scroll: 0,
  /** Mouse position, -1..1. Stays 0 on touch. */
  pointer: { x: 0, y: 0 },
  /** Project index under the pointer / keyboard focus, or -1. */
  hover: -1,
  /** Project index the camera is leaning in to, or -1. */
  focus: -1,
  /** Camera progress actually shown (it waits for rooms that are still loading). */
  shown: 0,
  /** The glass of the set being watched, in CSS pixels of the canvas. */
  glass: { x: 0, y: 0, w: 0, h: 0 },
  /** 0 → 1 as the camera settles in front of the chosen set. The typography is timed on this. */
  arrive: 0,
  /** 0..1: how far the dial has been turned away from a station. The watched set loses its signal. */
  detune: 0,
  /** 0 → 1 as the pile of televisions comes on. */
  power: 0,
  /** Where the visitor stands and looks, for the ears. */
  ear: { x: -1.7, y: 0.4, z: 17.5, fx: 0.11, fy: 0.23, fz: -0.97 },
  /** The photographs are on the page instead of the live scene. */
  still: false,
  /** Reduced motion: live 3D, but nothing moves by itself (see lib/experience). */
  calm: false,
  /** True while the camera is held back by loading. */
  waiting: true,
};

/** DOM boxes the scene pins over the five project screens. */
export const builtDom = { screens: [] as (HTMLElement | null)[] };

/** `arrive` at which a project's words begin, and its channel is heard to lock. */
export const SETTLED = 0.62;
/** Where the cairn can be used (camera progress). */
export const CAIRN_RANGE = [0.615, 0.8] as const;
/** Scroll position the project links jump to. */
export const CAIRN_STOP = 0.725;

export const BUILT_ROOM_EVENT = "built:room";
/** The lowest quality level still renders far too slowly. */
export const BUILT_SLOW_EVENT = "built:slow";
