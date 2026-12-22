import world from "@/components/canvas/end/world.json";
import { endState, STOP } from "@/lib/endState";
import { ring, RING, ringPhase } from "@/lib/ring";
import type { Score, Stage } from "./engine";
import type { SoundName } from "./synth";

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** How near the visitor is to the ringing telephone: 0 in the shrine's gate, 1 in front of it. Written by the section. */
export const approach = { value: 0 };

/** Where the telephone stands, in the scene's metres. */
const PHONE = [1.55, 35.05, 3] as const;
const at = (x: number, y: number, z: number) => [x, z, -y] as const;
const DRIPS = [at(-2.2, -4.1, 0.1), at(2.15, -1.7, 0.1), at(-0.9, -8.2, 0.1)];
const CLOTH = at(-0.7, -0.4, 1.9);
const LAMP = at(1.92, -2.92, 3.1);
const SIGNS = [at(-2.4, -3.4, 4.6), at(2.5, -5, 5.5), at(-1.6, 1, 6.5)];

/**
 * THE_OTHER_END, as heard.
 *
 * The bell comes through the gate before there is anything to see, from where
 * the telephone will be. It stops the instant the receiver leaves the cradle;
 * then nothing at all, until the cord starts to run. Everything in the fall is
 * driven by how fast the receiver is really moving, so scrolling back up
 * sounds like it looks.
 */
export const otherEnd: Score = {
  sounds: ["ringA", "ringB", "lift", "notch", "whirr", "room", "zip", "rattle", "air", "low", "taut", "creakA", "creakB", "wind", "fan", "hum", "clothA", "clothB", "dripA", "dripB", "dripC", "metalA", "metalB", "relay", "lane"],
  open(stage: Stage) {
    const { ctx } = stage;
    const fine = !window.matchMedia("(pointer: coarse)").matches;
    const gain = (v: number, to: AudioNode) => {
      const g = stage.node(ctx.createGain());
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    const place = (p: readonly [number, number, number], to: AudioNode, ref: number) => {
      const n = stage.node(ctx.createPanner());
      n.panningModel = fine ? "HRTF" : "equalpower";
      n.distanceModel = "inverse";
      n.refDistance = ref || 1;
      n.rolloffFactor = ref ? 1 : 0; // 0: only its direction, somebody else sets how loud
      move(n, p[0], p[1], p[2]);
      n.connect(to);
      return n;
    };
    const move = (n: PannerNode, x: number, y: number, z: number) => {
      if (n.positionX) {
        n.positionX.value = x;
        n.positionY.value = y;
        n.positionZ.value = z;
      } else n.setPosition(x, y, z);
    };
    const echo = (name: SoundName, to: AudioNode) => {
      const c = stage.node(ctx.createConvolver());
      c.buffer = stage.buffer(name);
      c.connect(to);
      return c;
    };
    const set = (p: AudioParam, v: number, tc = 0.08) => p.setTargetAtTime(v, ctx.currentTime, tc);
    const { world: W, touch: T } = stage.out;

    // the bell: through the wall first, then in the room
    const roomEcho = echo("room", W);
    const bellAt = place(PHONE, W, 0);
    const bellGain = gain(0, bellAt);
    const bellWet = gain(0, roomEcho);
    const bellTone = stage.node(ctx.createBiquadFilter());
    bellTone.type = "lowpass";
    bellTone.Q.value = 0.4;
    bellTone.frequency.value = 500;
    bellTone.connect(bellGain);
    bellTone.connect(bellWet);
    const hands = gain(0.55, T);
    hands.connect(gain(0.35, roomEcho));

    // the fall, at the receiver
    const fall = place(PHONE, W, 1.6);
    const zip = stage.loop("zip", fall);
    const rattle = stage.loop("rattle", fall);
    const air = stage.loop("air", W);
    const low = stage.loop("low", W);

    // the market
    const lane = gain(0, W);
    const laneEcho = echo("lane", lane);
    const send = gain(0.5, laneEcho);
    const spot = (p: readonly [number, number, number], ref: number) => {
      const n = place(p, lane, ref);
      n.connect(send);
      return n;
    };
    set(stage.loop("wind", lane).gain.gain, 0.5, 0.01);
    world.fans.forEach((f, i) => {
      if (i === 0) set(stage.loop("fan", spot(f.p as [number, number, number], 1.6)).gain.gain, 0.95, 0.01);
    });
    set(stage.loop("hum", spot(LAMP, 0.9)).gain.gain, 0.6, 0.01);
    const cloth = spot(CLOTH, 2.2);
    const drips = DRIPS.map((p) => spot(p, 1.8));
    const signs = SIGNS.map((p) => spot(p, 2.4));
    const cordAt = spot([1.55, 2.2, 3], 2.4);

    const pick = <X,>(xs: readonly X[]) => xs[Math.floor(Math.random() * xs.length)];
    /** Things that happen by themselves now and then: [seconds between, what]. */
    const chance = [
      { next: 1, every: [2.2, 6.5], do: () => stage.play(pick(["dripA", "dripB", "dripC"] as const), pick(drips), { gain: mix(0.25, 0.6, Math.random()), rate: mix(0.86, 1.15, Math.random()) }) },
      { next: 3, every: [5, 13], do: () => stage.play(pick(["clothA", "clothB"] as const), cloth, { gain: mix(0.25, 0.5, Math.random()), rate: mix(0.85, 1.1, Math.random()) }) },
      { next: 9, every: [14, 34], do: () => stage.play(pick(["metalA", "metalB"] as const), pick(signs), { gain: mix(0.12, 0.26, Math.random()), rate: mix(0.85, 1.08, Math.random()) }) },
    ];

    let cycle = -1;
    let last = endState.shown;
    let speed = 0;
    let hold = 0;
    let caught = endState.caught;
    let dir = 0;
    let creaked = 0;
    let out = 0;
    let turn = 0;
    const ear = ctx.listener;

    return {
      tick(dt: number) {
        const w = endState.shown;
        const now = ctx.currentTime;
        const { x, y, z, fx, fy, fz } = endState.ear;
        if (ear.positionX) {
          set(ear.positionX, x, 0.03);
          set(ear.positionY, y, 0.03);
          set(ear.positionZ, z, 0.03);
          // the way we look; when that is straight down, "up" is what lies ahead
          const h = Math.hypot(fx, fz) || 1e-3;
          set(ear.forwardX, fx, 0.03);
          set(ear.forwardY, fy, 0.03);
          set(ear.forwardZ, fz, 0.03);
          set(ear.upX, (-fx * fy) / h, 0.03);
          set(ear.upY, h, 0.03);
          set(ear.upZ, (-fz * fy) / h, 0.03);
        } else {
          ear.setPosition(x, y, z);
          ear.setOrientation(fx, fy, fz, 0, 1, 0);
        }

        // ---- the bell ----
        const n = approach.value;
        set(bellGain.gain, mix(0.03, 0.55, n ** 1.8), 0.12);
        set(bellWet.gain, mix(0.08, 0.14, n), 0.12);
        set(bellTone.frequency, 460 * Math.pow(30, n ** 1.25), 0.12);
        const p = ringPhase();
        if (p < 0) {
          if (cycle >= 0) {
            stage.cut("bell", 0.03);
            // it stopped because somebody picked it up, not because they walked away
            if (endState.answered || endState.shown > STOP.call) stage.play("lift", hands);
          }
          cycle = -1;
        } else {
          const c = Math.floor((performance.now() / 1000 - ring.since) / RING.cycle);
          if (c !== cycle) {
            cycle = c;
            // turned on in the middle of a ring: come in where the bell is
            if (p < RING.on + 1) stage.play(c % 2 ? "ringB" : "ringA", bellTone, { offset: p, slot: "bell" });
          }
        }

        // ---- the hand on it ----
        const h = endState.riding ? 0 : endState.hold;
        if (h > hold && Math.floor(h * 10) > Math.floor(hold * 10)) stage.play("notch", hands, { gain: 0.4 + 0.3 * h, rate: 0.94 + 0.16 * h });
        if (h < hold && !endState.riding && !stage.has("whirr") && hold > 0.12) stage.play("whirr", hands, { gain: 0.6, slot: "whirr" });
        if (h === 0 && stage.has("whirr")) {
          stage.cut("whirr", 0.03);
          if (!endState.riding) stage.play("notch", hands, { gain: 0.5, rate: 0.8 });
        }
        hold = h;

        // ---- the fall: only as loud as it is fast ----
        speed = mix(speed, Math.abs(w - last) / Math.max(dt, 1e-3), 1 - Math.exp(-dt * 9));
        last = w;
        const v = endState.calm ? 0 : clamp(speed / 0.1, 0, 1.25);
        const drop = ramp(w, 0.252, 0.285) * (1 - ramp(w, 0.655, 0.67));
        const r = endState.receiver;
        move(fall, r.x, r.y, r.z);
        set(zip.gain.gain, drop * v * mix(1, 0.3, ramp(w, 0.34, 0.5)) * 1.15);
        set(zip.src.playbackRate, 0.62 + 0.62 * v);
        set(rattle.gain.gain, drop * v * 0.5);
        set(air.gain.gain, drop * v ** 1.5 * 0.42 * ramp(w, 0.27, 0.34), 0.14);
        set(air.src.playbackRate, 0.72 + 0.5 * v, 0.2);
        // the place below is heard before it is seen
        const deep = ramp(w, 0.268, 0.36) * (1 - ramp(w, 0.6, 0.76));
        set(low.gain.gain, deep * (0.18 + 0.3 * Math.min(1, v)), 0.3);

        // ---- caught, and swinging ----
        const s = endState.swing;
        move(cordAt, r.x, r.y + 0.6, r.z);
        if (endState.caught !== caught) {
          caught = endState.caught;
          stage.play("taut", cordAt, { gain: 0.5 + 0.5 * clamp(endState.pull) });
          creaked = now;
        }
        const d = Math.sign(s.v);
        if (d !== dir) {
          dir = d;
          // at each end of the swing the cord takes a little more weight
          if (Math.abs(s.x) > 0.07 && w < 1.3 && now - creaked > 1.1) {
            creaked = now;
            stage.play(turn++ % 2 ? "creakA" : "creakB", cordAt, { gain: clamp(Math.abs(s.x) * 1.6, 0, 0.5), rate: 0.9 + 0.12 * Math.random() });
          }
        }

        // ---- the market; quieter where there is something to read ----
        const here = ramp(w, 0.36, 0.72) * (1 - ramp(w, 3.9, 4.7));
        const calm = mix(1, 0.4, ramp(w, 1.05, 1.9));
        set(lane.gain, here * calm * 0.52, 0.35);
        if (here > 0.6)
          for (const c of chance)
            if ((c.next -= dt * mix(0.45, 1, ramp(calm, 0.4, 1))) < 0) {
              c.next = mix(c.every[0], c.every[1], Math.random());
              c.do();
            }

        // the lanterns go out one by one
        const gone = Math.floor(clamp((w - 3.78) / 0.85) * 9);
        if (gone > out && w < 4.8) stage.play("relay", W, { gain: 0.3 - gone * 0.02, rate: 0.82 + 0.3 * Math.random() });
        out = gone;
      },
    };
  },
};
