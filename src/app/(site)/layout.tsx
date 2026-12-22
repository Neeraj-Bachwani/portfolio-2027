import type { Metadata, Viewport } from "next";
import { CONTACT } from "@/content/contact";
import { SITE } from "@/content/site";
import { fontVariables } from "@/lib/fonts";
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
        <link rel="preload" href="/models/bust.glb" as="fetch" type="model/gltf-binary" crossOrigin="anonymous" />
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
