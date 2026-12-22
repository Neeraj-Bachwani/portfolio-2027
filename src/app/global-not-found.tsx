import type { Metadata, Viewport } from "next";
import { DeadAir } from "@/components/signal/DeadAir";
import { Hum } from "@/components/signal/Hum";
import { Reconnect } from "@/components/signal/Reconnect";
import { SITE } from "@/content/site";
import { fontVariables } from "@/lib/fonts";

/*
 * Every address that doesn't exist. Served with status 404, and Next marks it
 * noindex. Belongs to neither root layout: none of the portfolio's loading
 * screen, 3D or data is needed to say that there is nothing here.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: `Signal lost | ${SITE.name}`,
  description: "This page doesn't exist.",
};
export const viewport: Viewport = { themeColor: "#050505" };

export default function GlobalNotFound() {
  return (
    <html lang="en-CA" className={fontVariables} style={{ background: "#050505" }}>
      <body style={{ margin: 0 }}>
        <DeadAir
          picture="lost"
          code="ERR_404 // NO SIGNAL DETECTED"
          title="Signal lost."
          controls={
            <>
              <Reconnect />
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/#work" className="da-link">
                go to the projects
              </a>
              <Hum />
            </>
          }
        >
          you&apos;ve reached a frequency that doesn&apos;t exist.
        </DeadAir>
      </body>
    </html>
  );
}
