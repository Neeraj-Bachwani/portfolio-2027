/**
 * The magazine's two halftone plates, baked from artwork.ts into lossless
 * WebP (pixel-identical to the live render). Shipping them as files keeps
 * three.js and ~1s of canvas work (several seconds on a phone) out of every
 * visit, and the 740 KB source photograph off the network.
 */
export type Artwork = {
  /** Organic chrome sculpture, printed: monochrome halftone, crimson core. */
  chrome: string;
  /** Halftone plate of the portrait (dots only; the photo is unchanged). */
  portraitDots: string;
};

export const PORTRAIT = "/images/about/portrait.jpg";

export const BAKED_ARTWORK: Artwork = {
  chrome: "/images/about/chrome-print.webp",
  portraitDots: "/images/about/portrait-halftone.webp",
};
