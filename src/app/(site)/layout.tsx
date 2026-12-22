import type { Metadata, Viewport } from "next";
import { CONTACT } from "@/content/contact";
import { SITE } from "@/content/site";
import { asset } from "@/lib/asset";
import { LARGE, SMALL } from "@/lib/device";
import { fontVariables } from "@/lib/fonts";
import { HERO } from "@/components/canvas/hero/heroConfig";
import { SmoothScroll } from "@/components/providers/SmoothScroll";
import { GrainOverlay } from "@/components/ui/GrainOverlay";
import { ChromeCursor } from "@/components/ui/ChromeCursor";
import { SoundInvite } from "@/components/ui/SoundInvite";
import { BootGate, BootScreen } from "@/components/boot/BootScreen";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: SITE.title,
  description: SITE.description,
  applicationName: SITE.name,
  authors: [{ name: CONTACT.name, url: SITE.url }],
  creator: CONTACT.name,
  alternates: { canonical: "/" },
  // The picture is opengraph-image.jpg beside this file; X uses the same one.
  openGraph: { type: "website", url: "/", siteName: SITE.name, title: SITE.title, description: SITE.description, locale: "en_CA" },
  twitter: { card: "summary_large_image", title: SITE.title, description: SITE.description },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  themeColor: "#050505",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-CA" className={fontVariables}>
      <head>
        {/* The bust is the boot's critical download: start it with the HTML, not after the JS. */}
        <link rel="preload" href={asset(HERO.model.large.file)} media={LARGE} as="fetch" type="model/gltf-binary" crossOrigin="anonymous" />
        <link rel="preload" href={asset(HERO.model.small.file)} media={SMALL} as="fetch" type="model/gltf-binary" crossOrigin="anonymous" />
        {/* The loading screen's own way out is code. Should that code never arrive, or break, this lets the visitor in to the text and pictures. */}
        <script dangerouslySetInnerHTML={{ __html: `window.__stuck=setTimeout(function(){document.documentElement.dataset.unbooted=""},25000)` }} />
        <noscript>
          <style>{"[data-boot-screen]{display:none!important}html{overflow:auto!important}"}</style>
        </noscript>
      </head>
      <body className="min-h-dvh bg-void text-bone">
        <BootScreen />
        <BootGate>
          <SoundInvite />
          <SmoothScroll>{children}</SmoothScroll>
          <GrainOverlay />
          <ChromeCursor />
        </BootGate>
      </body>
    </html>
  );
}
