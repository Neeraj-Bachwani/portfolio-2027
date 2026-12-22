"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Ctl } from "@/components/ui/Ctl";
import { audio, useSound } from "@/lib/audio/engine";
import { Dial } from "./Dial";

export type Phase = "far" | "walk" | "ring" | "tip" | "fall" | "shop" | "past";

/** Words that come up from behind their own baseline, one after another. */
export function Rise({ text, from = 0 }: { text: string; from?: number }) {
  return text.split(" ").map((w, i) => (
    <span key={i}>
      {i > 0 && " "}
      <span className="rise">
        <span style={{ "--n": from + i } as CSSProperties}>{w}</span>
      </span>
    </span>
  ));
}

export function Opening({ show }: { show: boolean }) {
  return (
    <p data-show={show} className="display end-fade end-line absolute text-ink">
      <span className="block">
        <Rise text="Somewhere," />
      </span>
      <span className="end-line-2 block">
        <Rise text="someone is listening." from={2} />
      </span>
    </p>
  );
}

/** Where we are, and that somebody is calling. The mark keeps time with the bell, heard or not. */
export function Ident({ show, calling }: { show: boolean; calling: boolean }) {
  return (
    <div data-show={show} className="end-fade end-ident absolute text-ink">
      <h2 id="end-title" className="annotation text-ink">
        The_other_end <span className="text-signal">{"// 04"}</span>
      </h2>
      <p data-on={calling} className="end-incoming">
        <span aria-hidden className="end-pulse" />
        incoming call
      </p>
    </div>
  );
}

type CallProps = { ringing: boolean; done: boolean; ready: boolean; onHold: (on: boolean) => void; onAnswer: () => void };

/** The invitation, the dial, and the quieter ways to do the same thing. */
export function Call({ ringing, done, ready, onHold, onAnswer }: CallProps) {
  const [down, setDown] = useState(false);
  const [early, setEarly] = useState(false);
  const since = useRef(0);
  const sound = useSound();

  const hold = useCallback(
    (on: boolean) => {
      setDown((was) => {
        if (was && !on) setEarly(performance.now() - since.current < 1150);
        if (!was && on) since.current = performance.now();
        return on;
      });
      onHold(on);
    },
    [onHold],
  );

  // E, anywhere on the page, while the phone is ringing
  useEffect(() => {
    if (!ringing) return;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyE" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      hold(true);
    };
    const onUp = (e: KeyboardEvent) => e.code === "KeyE" && hold(false);
    const drop = () => hold(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", drop);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", drop);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      hold(false);
      setEarly(false);
    };
  }, [ringing, hold]);

  const hint = done ? "connected." : down ? "keep holding." : !ready && ringing ? "finding the line." : early ? "a little longer." : "press and hold to connect.";
  return (
    <div data-show={ringing} data-done={done} inert={!ringing} className="end-fade end-call absolute text-ink">
      <Dial
        down={down}
        done={done}
        aria-label="Answer the call"
        aria-describedby="end-how"
        onPointerDown={(e) => {
          if (e.button) return;
          e.currentTarget.releasePointerCapture?.(e.pointerId);
          hold(true);
        }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => e.detail === 0 && onAnswer()} // Enter, Space, screen readers, voice control: one press is enough
      />
      <p className="display end-answer">
        <span className="block">
          <Rise text="Answer" from={1} />
        </span>
        <span className="block">
          <Rise text="the call." from={2} />
        </span>
      </p>
      <p aria-hidden key={hint} className="end-hint">
        {hint}
      </p>
      <p id="end-how" className="sr-only">
        <span className="by-key">Hold the E key, or press and hold this button. Pressing Enter once also answers.</span>
        <span className="by-touch">Press and hold this button.</span>
      </p>
      <div className="end-ways">
        <Ctl glyph="answer" onClick={onAnswer}>
          answer directly
        </Ctl>
        <Ctl glyph="sound" data-lit={sound} aria-pressed={sound} aria-label="Sound" onClick={() => audio.set(!sound)}>
          {sound ? "sound on" : "sound off"}
        </Ctl>
      </div>
    </div>
  );
}

/** The receiver has come to rest, and the shop is not the end: said at once, and one press away. */
export function Invitation({ show, missed, onGo }: { show: boolean; missed: boolean; onGo: () => void }) {
  return (
    <div data-show={show} inert={!show} className="end-fade end-invite absolute text-bone">
      <p className="end-meta">{missed ? "one missed call. the line stayed open." : "connected."}</p>
      <p className="display end-mind">
        <span className="block">
          <Rise text="Have something" from={1} />
        </span>
        <span className="block">
          <Rise text="in mind?" from={3} />
        </span>
      </p>
      <Ctl glyph="down" onClick={onGo}>
        continue to connect
      </Ctl>
    </div>
  );
}

type Props = Omit<CallProps, "ringing" | "done"> & {
  phase: Phase;
  /** The white room fills the screen. */
  entered: boolean;
  missed: boolean;
  onSkip: () => void;
};

/** Everything printed over the white room and the fall. */
export function Runway({ phase, entered, missed, onSkip, ...call }: Props) {
  const white = phase === "far" || phase === "walk" || phase === "ring";
  const skip = entered && (white || phase === "fall");
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-svh">
      <Ident show={phase === "walk" || phase === "ring"} calling={white} />
      <Opening show={phase === "walk"} />
      <Call ringing={phase === "ring"} done={phase === "tip"} {...call} />

      <Invitation show={phase === "shop"} missed={missed} onGo={onSkip} />

      <div data-show={skip} inert={!skip} className={`end-fade end-skip absolute ${white ? "text-ink" : "text-bone"}`}>
        <Ctl glyph="down" onClick={onSkip}>
          skip to contact
        </Ctl>
      </div>
    </div>
  );
}
