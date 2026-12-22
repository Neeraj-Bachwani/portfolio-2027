import { Big_Shoulders, Doto, Inter_Tight } from "next/font/google";
import localFont from "next/font/local";

/** Oversized condensed display face (headlines, section titles). */
export const display = Big_Shoulders({
  subsets: ["latin"],
  variable: "--font-big-shoulders",
  display: "swap",
  // Next has no metric overrides for this family; fall back explicitly.
  adjustFontFallback: false,
  fallback: ["Arial Narrow", "sans-serif"],
});

/** Neutral grotesk for body copy. */
export const sans = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-inter-tight",
  display: "swap",
});

/**
 * Dot-matrix monospace for annotations, coordinates and other small details.
 * Variable weight + ROND axis (square -> round dots); see .font-mono in globals.css.
 */
export const mono = Doto({
  subsets: ["latin"],
  variable: "--font-doto",
  weight: "variable",
  axes: ["ROND"],
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

/**
 * Shippori Mincho, Japanese book face: the opening words of a transmission (500, Latin)
 * and the characters of the last section (800). Cut down to what the site prints by
 * scripts/prepare-mincho.mjs; from Google it is 244 @font-face rules in front of the first paint.
 */
export const mincho = localFont({
  src: [
    { path: "../fonts/shippori-500-latin.woff2", weight: "500" },
    { path: "../fonts/shippori-800-jp.woff2", weight: "800" },
  ],
  variable: "--font-shippori",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const fontVariables = [display.variable, sans.variable, mono.variable, mincho.variable].join(" ");
