"use client";

import { Interrupted } from "@/components/signal/Interrupted";
import { fontVariables } from "@/lib/fonts";

/** A layout itself broke: this document takes its place. */
export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="en-CA" className={fontVariables} style={{ background: "#050505" }}>
      <body style={{ margin: 0 }}>
        <title>Transmission interrupted | SPECIMEN_NB</title>
        <Interrupted error={error} />
      </body>
    </html>
  );
}
