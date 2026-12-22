import type { Score } from "./engine";
import { between, clamp, kit, pick } from "./kit";

/** What happens on the table. Written by the notebook. */
export const desk = {
  /** 0..1: how much of the table is in view. */
  near: 0,
  /** Speed of the pen on the paper, sheet widths per second; 0 when it is lifted. */
  pen: 0,
  cue: null as null | { what: "leaf" | "stamp"; at: number },
};
export const deskCue = (what: "leaf" | "stamp") => void (desk.cue = { what, at: performance.now() });

/** THE_UNBUILT: a quiet table with a lamp on it. Paper answers when it is touched; typing doesn't make a sound. */
export const unbuilt: Score = {
  sounds: ["tines", "hush", "hum", "pencil", "leafA", "leafB", "stamp"],
  open(stage) {
    const { set, filter } = kit(stage);
    const { world: W, touch: T } = stage.out;
    const tines = stage.loop("tines", W);
    const hush = stage.loop("hush", W);
    const lamp = stage.loop("hum", filter("lowpass", 900, W));
    const pencil = stage.loop("pencil", T);
    return {
      tick() {
        const n = desk.near;
        set(tines.gain.gain, n * 0.12, 0.9);
        set(hush.gain.gain, n * 0.16, 0.7);
        set(lamp.gain.gain, n * 0.075, 0.7);
        const v = clamp(desk.pen / 1.6);
        set(pencil.gain.gain, v > 0.01 ? 0.05 + 0.3 * v : 0, v > 0.01 ? 0.025 : 0.05);
        set(pencil.src.playbackRate, 0.82 + 0.34 * v, 0.06);
        const c = desk.cue;
        desk.cue = null;
        if (!c || performance.now() - c.at > 250) return;
        if (c.what === "leaf") stage.play(pick(["leafA", "leafB"] as const), T, { gain: 0.4, rate: between(0.94, 1.06), slot: "leaf" });
        else stage.play("stamp", T, { gain: 0.55 });
      },
    };
  },
};
