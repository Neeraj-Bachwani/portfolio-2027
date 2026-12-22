"use client";

import { useEffect } from "react";
import { audio, useSound, type Score } from "@/lib/audio/engine";

/** The transformer of the set, and very little of the snow it receives. */
const score: Score = {
  sounds: ["crt", "snow"],
  open(stage) {
    const { ctx } = stage;
    const crt = stage.loop("crt", stage.out.world);
    const snow = stage.loop("snow", stage.out.world);
    let next = 4;
    return {
      tick(dt) {
        crt.gain.gain.setTargetAtTime(0.16, ctx.currentTime, 0.8);
        next -= dt;
        const burst = next < 0.22;
        if (next < 0) next = 7 + Math.random() * 9;
        snow.gain.gain.setTargetAtTime(burst ? 0.05 : 0.006, ctx.currentTime, 0.05);
      },
    };
  },
};

export function HumSet() {
  const state = useSound();
  useEffect(() => {
    const seat = audio.join(score);
    let last = performance.now();
    let id = requestAnimationFrame(function tick(t) {
      seat.tick(Math.min(0.1, (t - last) / 1000), true);
      last = t;
      id = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(id);
      seat.leave();
    };
  }, []);
  const on = state === "on";
  return (
    <button type="button" data-sound={state} aria-pressed={on} onClick={audio.press} className="da-sound">
      {on ? "sound on" : state === "off" ? "sound off" : "enable sound"}
    </button>
  );
}
