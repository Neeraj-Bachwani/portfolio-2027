"use client";

import { useEffect, useState, type ReactNode } from "react";
import { audio, useSound } from "@/lib/audio/engine";
import { CtlGlyph } from "./Ctl";

/** What every sound control says and does. It is lit only while sound can really be heard (see SoundState). */
export function useSoundControl() {
  const state = useSound();
  const on = state === "on";
  const asked = state === "waiting" || state === "failed";
  return {
    say: on ? "Sound on" : asked ? "Enable sound" : "Sound off",
    // data-sound also tells the engine that this press is for the control, not just any first tap on the page
    control: { "data-sound": state, "data-lit": on, "aria-pressed": on, "aria-label": asked ? "Enable sound" : "Sound", onClick: audio.press },
  };
}

/** Sound for the whole site. Off until asked; the choice is remembered. Its mark moves when a telephone rings unheard. */
export function SoundToggle({ className = "", label = true, children }: { className?: string; label?: boolean; children?: ReactNode }) {
  const { say, control } = useSoundControl();
  return (
    <button type="button" {...control} className={`sound-toggle pointer-events-auto ${className}`}>
      <CtlGlyph glyph="sound" />
      {label && <span data-label>{say}</span>}
      {children}
    </button>
  );
}
/** Stands under the control at the top of the site for whoever doesn't hear anything, and is part of what can be pressed. */
export function SoundNote() {
  const state = useSound();
  const [said, setSaid] = useState(state);
  if (state !== "on" && said !== state) setSaid(state); // on: it leaves with the words it had
  const [top, setTop] = useState(true);
  useEffect(() => {
    const read = () => setTop(window.scrollY < window.innerHeight * 0.2);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  return (
    <span data-gone={state === "on" || (!top && state !== "failed")} className="sound-note">
      {said === "failed" ? (
        "the sound didn't start. press to try again."
      ) : said === "waiting" ? (
        <>
          <span className="by-key">click anywhere to enable sound.</span>
          <span className="by-touch">tap anywhere to enable sound.</span>
        </>
      ) : (
        "best experienced with sound."
      )}
    </span>
  );
}
