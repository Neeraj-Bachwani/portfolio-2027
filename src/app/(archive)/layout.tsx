import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/lib/fonts";
import "../globals.css";

/*
 * THE_ARCHIVE root layout. Deliberately separate from the portfolio's: no smooth
 * scrolling, no animated grain, no 3D, no custom cursor. Only fonts and tokens
 * are shared. Moving between the two does a full page load.
 */
export const metadata: Metadata = {
  title: "THE_ARCHIVE_",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  themeColor: "#050505",
};

export default function ArchiveRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-dvh bg-void text-bone">
        {children}
        {/* Static print grain: no animation, never intercepts input. */}
        <svg aria-hidden className="pointer-events-none fixed inset-0 z-40 h-full w-full opacity-[0.05] mix-blend-overlay">
          <filter id="archive-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#archive-grain)" />
        </svg>
      </body>
    </html>
  );
}
