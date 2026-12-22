"use client";

import { useEffect } from "react";
import { Interrupted } from "@/components/signal/Interrupted";
import { boot, BOOT_ORDER } from "@/lib/boot";

/** Something in the page broke. The layout still stands, so its loading screen has to be told that nothing more is coming. */
export default function SiteError({ error }: { error: unknown }) {
  useEffect(() => {
    boot.plan(["fonts"]);
    BOOT_ORDER.forEach(boot.skip);
  }, []);
  return <Interrupted error={error} />;
}
