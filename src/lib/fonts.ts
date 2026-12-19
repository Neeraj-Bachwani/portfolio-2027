import { Big_Shoulders, Inter_Tight, JetBrains_Mono } from "next/font/google";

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

/** Monospace for annotations, coordinates, ASCII and code-like details. */
export const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const fontVariables = [display.variable, sans.variable, mono.variable].join(" ");
