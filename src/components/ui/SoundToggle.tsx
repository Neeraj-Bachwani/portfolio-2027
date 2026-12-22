"use client";

import { useEffect, useState, type ReactNode } from "react";
import { audio, useSound } from "@/lib/audio/engine";
import { CtlGlyph } from "./Ctl";

/** Sound for the whole site. Off until asked; the choice is remembered. Its mark moves when a telephone rings unheard. */
export function SoundToggle({ className = "", label = true, children }: { className?: string; label?: boolean; children?: ReactNode }) {
  const on = useSound();
  return (
    <button type="button" aria-pressed={on} aria-label="Sound" data-lit={on} onClick={() => audio.set(!on)} className={`sound-toggle pointer-events-auto ${className}`}>
      <CtlGlyph glyph="sound" />
      {label && <span data-label>{on ? "Sound on" : "Sound off"}</span>}
      {children}
    </button>
  );
}
/** Stands under the control at the top of the site for whoever has it off, and is part of what can be pressed. */
export function SoundNote() {
  const on = useSound();
  const [top, setTop] = useState(true);
  useEffect(() => {
    const read = () => setTop(window.scrollY < window.innerHeight * 0.2);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  return (
    <span data-gone={on || !top} className="sound-note">
      best experienced with sound.
    </span>
  );
}
