"use client";

import { useEffect, useState, type ComponentType } from "react";

/** The set can be heard, by whoever has turned the site's sound on before. Nobody else loads any of it. */
export function Hum() {
  const [Set, setSet] = useState<ComponentType | null>(null);
  useEffect(() => {
    let on = false;
    try {
      on = localStorage.getItem("nb:sound") === "on";
    } catch {}
    if (on) import("./HumSet").then((m) => setSet(() => m.HumSet)).catch(() => {}); // then it stays silent
  }, []);
  return Set && <Set />;
}
