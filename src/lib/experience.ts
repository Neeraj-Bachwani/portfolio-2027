"use client";

import { useSyncExternalStore } from "react";

/**
 * How a visitor wants to move through the shrine.
 *
 * - cinematic: everything moves.
 * - calm:      the same live 3D place, held still. The camera answers the scroll
 *              directly; nothing flickers, sways or follows the cursor.
 * - static:    photographs of the same walk. No WebGL.
 *
 * The operating system's reduced-motion setting only picks the starting point
 * (calm instead of cinematic). A choice made on the site always wins and is
 * remembered in this browser.
 */
export type Experience = "cinematic" | "calm" | "static";

const KEY = "nb:experience";
const QUERY = "(prefers-reduced-motion: reduce)";
const VALID: readonly string[] = ["cinematic", "calm", "static"];

const listeners = new Set<() => void>();
let chosen: Experience | null | undefined; // undefined until storage has been read

function read(): Experience | null {
  if (chosen === undefined) {
    chosen = null;
    try {
      const v = window.localStorage.getItem(KEY);
      if (v && VALID.includes(v)) chosen = v as Experience;
    } catch {} // storage blocked: the choice still works for this visit
  }
  return chosen;
}

const current = (): Experience => read() ?? (window.matchMedia(QUERY).matches ? "calm" : "cinematic");

export function setExperience(next: Experience) {
  chosen = next;
  try {
    window.localStorage.setItem(KEY, next);
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  const mql = window.matchMedia(QUERY);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    chosen = undefined;
    l();
  };
  listeners.add(l);
  mql.addEventListener("change", l);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    mql.removeEventListener("change", l);
    window.removeEventListener("storage", onStorage);
  };
}

/** The experience in effect. "cinematic" during SSR. */
export const useExperience = () => useSyncExternalStore(subscribe, current, () => "cinematic" as Experience);
