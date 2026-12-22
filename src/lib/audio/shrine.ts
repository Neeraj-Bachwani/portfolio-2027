import { builtState, SETTLED } from "@/lib/builtState";
import type { Score } from "./engine";
import { between, clamp, kit, mix, pick, ramp, relative, happen, type Chance, type Point } from "./kit";

/** Where things stand in the shrine, in its own metres (components/canvas/built/world.json). */
const CAIRN: Point = [5.86, 1, -36.4];
const SETS: Point[] = [[4, 1.05, -36.5], [6, 0.4, -36.2], [7, 1.2, -36]];
const GUARDS: Point = [2.6, 0.9, -0.6];
const GATE: Point = [18.6, 3, -45.6];
const PRINTS: Point[] = [[-1.7, 2.1, -9], [1.8, 2.3, -13], [-1.2, 2.2, -18], [2.9, 2.2, -21], [0.7, 2.3, -25]];
const BEAMS: Point[] = [[-2.4, 3.6, 0.5], [2.4, 3.8, 0.2], [-1.6, 3, -10], [2.2, 3, -16], [3.4, 3, -24], [2, 5, -33], [9, 5, -36]];

/** The whole place, against the market in the final act. */
const LEVEL = 0.56;

/**
 * THE_BUILT, as heard: weather outside, timber and paper in the passage, and
 * from the very first step, far away, something electrical. Sources stay where
 * they are and the visitor walks past them. The pile of televisions is the
 * only loud thing in the place, and it lowers its voice when one of them has
 * something to say.
 */
export const shrine: Score = {
  sounds: ["wind", "low", "crt", "tubes", "snow", "hum", "timberA", "timberB", "leafA", "leafB", "clothA", "crackleA", "crackleB", "tubeOn", "clunk", "seek", "lock", "relay", "hall"],
  open(stage) {
    const { set, gain, move, place, echo, filter, listen } = kit(stage);
    const all = gain(0, stage.out.world);
    const hands = gain(1, stage.out.touch);
    const hall = echo("hall", all);
    const send = gain(0.4, hall);
    hands.connect(gain(0.3, send));

    const spots: { n: PannerNode; p: Point }[] = [];
    const spot = (p: Point, ref: number, to: AudioNode = all) => {
      const n = place([0, 0, 0], to, ref);
      n.connect(send);
      spots.push({ n, p });
      return n;
    };
    const wind = stage.loop("wind", all);
    const low = stage.loop("low", all);
    const lights = stage.loop("hum", spot([0.4, 2.7, -15], 1.1));

    // the pile: one hum for all its tubes, one for the two sets at the entrance, one for the gate of receivers
    const pile = spot(CAIRN, 2.6);
    const crt = gain(1, pile);
    const guards = gain(0.34, spot(GUARDS, 2.2));
    const gate = gain(0.5, spot(GATE, 3));
    const live = gain(1, crt);
    const buzz = gain(1, live);
    buzz.connect(guards);
    buzz.connect(gate);
    set(stage.loop("crt", buzz).gain.gain, 0.8, 0.01);
    const tubes = stage.loop("tubes", live);
    const snowTone = filter("lowpass", 3000, gain(1, pile));
    const snow = stage.loop("snow", snowTone);

    const prints = PRINTS.map((p) => spot(p, 1.3));
    const beams = BEAMS.map((p) => spot(p, 2.2));
    const sets = SETS.map((p) => spot(p, 2.6));
    /** The one closest to the visitor, most of the time. */
    const close = (from: Point[], nodes: PannerNode[]) => {
      const e = builtState.ear;
      const d = from.map((p, i) => ({ i, d: Math.hypot(p[0] - e.x, p[2] - e.z) })).sort((a, b) => a.d - b.d);
      return nodes[d[Math.random() < 0.7 ? 0 : 1].i];
    };
    const wood: Chance[] = [{ next: 4, every: [6, 15], do: () => stage.play(pick(["timberA", "timberB"] as const), close(BEAMS, beams), { gain: between(0.2, 0.42), rate: between(0.86, 1.1) }) }];
    const paper: Chance[] = [
      { next: 0.8, every: [2.4, 6.5], do: () => stage.play(pick(["leafA", "leafB"] as const), close(PRINTS, prints), { gain: between(0.1, 0.24), rate: between(0.72, 0.95) }) },
      { next: 3, every: [6, 14], do: () => stage.play("clothA", close(PRINTS, prints), { gain: between(0.12, 0.25), rate: between(0.8, 1) }) },
    ];
    const far: Chance[] = [{ next: 6, every: [8, 19], do: () => stage.play(pick(["crackleA", "crackleB"] as const), pick(sets), { gain: between(0.18, 0.4), rate: between(0.85, 1.1) }) }];
    const clicks: Chance[] = [{ next: 5, every: [7, 18], do: () => stage.play("relay", pick(sets), { gain: between(0.12, 0.24), rate: between(1, 1.3) }) }];

    let { focus, power, shown } = builtState;
    let env = 0;
    let walk = 0;
    let duck = 1;
    let locked = true;
    let chosen = 0;
    return {
      tick(dt) {
        const w = builtState.shown;
        listen();
        for (const s of spots) {
          const q = relative(s.p, builtState.ear);
          move(s.n, q[0], q[1], q[2]);
        }
        const moved = Math.abs(w - shown);
        shown = w;
        const jumped = moved > 0.05;
        walk = mix(walk, jumped ? 0 : clamp(moved / Math.max(dt, 1e-3) / 0.08), 1 - Math.exp(-dt * 5));

        const inside = ramp(w, 0.25, 0.36);
        const hallway = inside * (1 - ramp(w, 0.55, 0.64));
        const arrival = ramp(w, 0.5, 0.64);
        const white = ramp(w, 0.8, 0.975);
        // it fades with the last gate, down to a trace: the telephone is heard over that
        const back = mix(0.4, 1, duck);
        // sent somewhere else (a link, the menu): the rooms in between are neither seen nor heard
        const there = builtState.still ? 1 : 1 - ramp(Math.abs(builtState.scroll - w), 0.1, 0.2);
        set(all.gain, LEVEL * mix(1, 0.08, white) * there, there < 1 ? 0.06 : 0.3);
        set(wind.gain.gain, mix(0.5, 0.13, inside) * mix(1, 0.6, arrival * (1 - white)) * back, 0.6);
        set(low.gain.gain, mix(0.16, 0.26, hallway) * mix(1, 0.55, arrival) * back, 0.6);
        set(lights.gain.gain, 0.5 * hallway, 0.4);
        set(send.gain, mix(0.25, 0.85, inside), 0.5);

        // ---- the televisions ----
        const on = builtState.power;
        const talk = builtState.focus;
        duck = mix(duck, talk >= 0 && locked ? 0.36 : 1, 1 - Math.exp(-dt * 2.4));
        set(live.gain, on * duck, 0.12);
        set(tubes.gain.gain, 0.3 + 0.16 * (builtState.hover >= 0 && talk < 0 ? 1 : 0), 0.15);
        if (power < 0.02 && on >= 0.02 && on < 0.5) stage.play("tubeOn", pile, { gain: 0.6, slot: "on" });
        for (const at of [0.16, 0.34, 0.55, 0.8]) if (power < at && on >= at && on - power < 0.2) stage.play("relay", pick(sets), { gain: 0.34, rate: between(0.9, 1.25) });
        power = on;

        // ---- changing channel ----
        if (talk !== focus) {
          if (talk >= 0) {
            stage.play("clunk", hands, { gain: 0.6, rate: between(0.97, 1.03), slot: "knob" });
            stage.play("seek", hands, { gain: 0.2, rate: focus >= 0 ? 1.12 : 1, slot: "seek" });
            env = 0.85;
            locked = false;
            chosen = 0;
          } else {
            stage.cut("seek", 0.08);
            stage.play("relay", hands, { gain: 0.34, rate: 0.8 });
            locked = true;
          }
          focus = talk;
        }
        chosen += dt;
        // the picture is there and the words begin: the same moment for all three
        if (!locked && ((builtState.still ? chosen > 0.3 : builtState.arrive >= SETTLED) || chosen > 1.1)) {
          locked = true;
          stage.cut("seek", 0.12);
          stage.play("lock", hands, { gain: 0.42 });
        }
        env *= Math.exp(-dt * (locked ? 7 : 2.2));
        const lost = Math.max(env, builtState.detune);
        set(snow.gain.gain, on * (0.035 * duck + 0.34 * lost), 0.035);
        set(snowTone.frequency, 2200 + 5200 * lost, 0.06);

        // ---- by themselves ----
        if (white > 0.6 || jumped || there < 1) return;
        const t = dt * (talk >= 0 ? 0.3 : 1);
        happen(wood, t * (1 - 0.4 * arrival));
        if (hallway > 0.3) happen(paper, t * (1 + 1.6 * walk)); // whoever walks by stirs them
        if (w > 0.12) happen(far, t);
        if (on > 0.9) happen(clicks, t);
      },
    };
  },
};
