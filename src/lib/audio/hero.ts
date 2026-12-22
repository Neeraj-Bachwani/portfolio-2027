import { heroState } from "@/lib/heroState";
import type { Score } from "./engine";
import { between, clamp, kit, mix, pick, ramp } from "./kit";

/**
 * The sculpture, as heard: a heavy, hollow thing of polished metal. It hums to
 * itself, sings a little when it is turned, cracks where the plates part, and
 * its last glyphs are counted out as numbers. Everything but the hum is made
 * by the visitor's own movement, so a page that stands still is nearly silent,
 * and nothing is left when the sculpture is gone.
 */
export const hero: Score = {
  sounds: ["chrome", "shimmer", "tap", "glassA", "glassB", "glassC", "bits", "room"],
  open(stage) {
    const { ctx } = stage;
    const { set, gain, filter, echo } = kit(stage);
    const { world: W, touch: T } = stage.out;
    const tail = gain(0.22, echo("room", W));

    const tone = filter("lowpass", 420, W, 0.6);
    const chrome = stage.loop("chrome", tone);
    const body = gain(1, W);
    body.connect(tail);
    const shimmer = stage.loop("shimmer", body);
    const bits = stage.loop("bits", filter("lowpass", 2600, body));
    const hand = gain(1, T);
    hand.connect(tail);
    const sides = [-0.7, -0.25, 0.3, 0.75].map((x) => {
      if (!ctx.createStereoPanner) return body;
      const p = stage.node(ctx.createStereoPanner());
      p.pan.value = x;
      p.connect(body);
      return p;
    });

    let s0 = heroState.scroll;
    let yaw = heroState.rotation.y;
    let held = heroState.dragging;
    let turning = 0;
    let speed = 0;
    let cracked = s0;
    let since = 9;
    let touched = 9;
    return {
      tick(dt) {
        const s = heroState.scroll;
        const plain = heroState.reducedMotion;
        const moved = s - s0;
        s0 = s;
        speed = mix(speed, Math.abs(moved) / Math.max(dt, 1e-3), 1 - Math.exp(-dt * 10));
        const go = clamp(speed / 0.16);
        since += dt;
        touched += dt;

        // here, until the last of it has dissolved
        const here = ramp(heroState.intro, 0.05, 0.9) * (1 - ramp(s, 0.6, 0.86));
        const lit = ramp(s, 0.16, 0.24) * (1 - ramp(s, 0.3, 0.42)); // the band goes over the head
        set(chrome.gain.gain, here * mix(0.2, 0.34, lit), 0.5);
        set(tone.frequency, mix(620, 1700, Math.max(lit, 0.6 * ramp(s, 0.3, 0.5))), 0.4);

        // it sings when it is turned
        const y = heroState.rotation.y;
        const turn = Math.abs(y - yaw) / Math.max(dt, 1e-3);
        yaw = y;
        turning = mix(turning, clamp((turn - 0.1) / 1.6), 1 - Math.exp(-dt * (turn > turning ? 8 : 2.2)));
        set(shimmer.gain.gain, here * turning * (1 - ramp(s, 0.1, 0.25)) * 0.6, 0.15);
        set(shimmer.src.playbackRate, 0.96 + 0.05 * turning, 0.3);
        if (heroState.dragging && !held && touched > 0.4) {
          touched = 0;
          stage.play("tap", hand, { gain: 0.32, rate: between(0.95, 1.05) });
        }
        held = heroState.dragging;

        // the plates part: a crack for every step of the way, never more than the ear can take apart
        const breaking = ramp(s, 0.29, 0.36) * (1 - ramp(s, 0.52, 0.64));
        if (!plain && Math.abs(moved) < 0.2 && Math.abs(s - cracked) > 0.011 && since > 0.055) {
          cracked = s;
          if (breaking > 0.04) {
            since = Math.random() * -0.05;
            stage.play(pick(["glassA", "glassB", "glassC"] as const), pick(sides), { gain: breaking * between(0.1, 0.34) * (moved < 0 ? 0.55 : 1), rate: between(0.8, 1.25) });
          }
        }

        // the glyphs, dropping out
        const glyphs = plain ? 0 : ramp(s, 0.44, 0.56) * (1 - ramp(s, 0.7, 0.84));
        set(bits.gain.gain, glyphs * go * 0.2, 0.05);
        set(bits.src.playbackRate, mix(1.15, 0.45, ramp(s, 0.5, 0.84)), 0.1);
      },
    };
  },
};
