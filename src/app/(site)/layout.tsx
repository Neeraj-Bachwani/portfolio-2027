import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/lib/fonts";
import { SmoothScroll } from "@/components/providers/SmoothScroll";
import { GrainOverlay } from "@/components/ui/GrainOverlay";
import { ChromeCursor } from "@/components/ui/ChromeCursor";
import { BootGate, BootScreen } from "@/components/boot/BootScreen";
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
      <head>
        {/* The bust is the boot's critical download: start it with the HTML, not after the JS. */}
        <link rel="preload" href="/models/bust.glb" as="fetch" type="model/gltf-binary" crossOrigin="anonymous" />
        <noscript>
          <style>{"[data-boot-screen]{display:none!important}html{overflow:auto!important}"}</style>
        </noscript>
      </head>
      <body className="min-h-dvh bg-void text-bone">
        <BootScreen />
        <BootGate>
          <SmoothScroll>{children}</SmoothScroll>
          <GrainOverlay />
          <ChromeCursor />
        </BootGate>
      </body>
    </html>
  );
}
