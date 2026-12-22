import { Big_Shoulders, Doto, Inter_Tight, Shippori_Mincho } from "next/font/google";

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

/** Japanese book face. Only for the opening words of a transmission (sections/built), so it is not preloaded. */
export const mincho = Shippori_Mincho({
  subsets: ["latin"],
  variable: "--font-shippori",
  weight: ["500", "800"],
  display: "swap",
  preload: false,
});

export const fontVariables = [display.variable, sans.variable, mono.variable, mincho.variable].join(" ");
