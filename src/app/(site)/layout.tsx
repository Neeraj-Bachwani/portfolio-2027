import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/lib/fonts";
import { SmoothScroll } from "@/components/providers/SmoothScroll";
import { GrainOverlay } from "@/components/ui/GrainOverlay";
import { ChromeCursor } from "@/components/ui/ChromeCursor";
import "../globals.css";

export const metadata: Metadata = {
  title: "Portfolio — Work in progress",
  description: "Experimental portfolio. Phase 1 foundation.",
};

export const viewport: Viewport = {
  themeColor: "#050505",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-dvh bg-void text-bone">
        <SmoothScroll>{children}</SmoothScroll>
        <GrainOverlay />
        <ChromeCursor />
      </body>
    </html>
  );
}
