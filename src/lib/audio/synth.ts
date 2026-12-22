/**
 * Every sound on the site, made from arithmetic. No recordings, no samples:
 * struck things are banks of decaying resonators, moving things are trains of
 * tiny impacts, air is filtered noise. Loops are periodic by construction.
 *
 * Pure functions (no Web Audio), so they run in a worker and in Node.
 */
type Buf = Float32Array<ArrayBuffer>;
export type Wave = { rate: number; channels: Buf[] };
type Mode = readonly [freq: number, gain: number, t60: number];

const TAU = Math.PI * 2;
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const make = (seconds: number, rate: number) => new Float32Array(Math.round(seconds * rate));
const ramp = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function level(x: Buf, peak: number) {
  let m = 1e-9;
  for (const v of x) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
}
/** Beds are matched by loudness, not by their highest sample. */
function loud(x: Buf, rms: number) {
  let s = 1e-12;
  for (const v of x) s += v * v;
  const k = rms / Math.sqrt(s / x.length);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k);
  return x;
}
/** Something struck: each mode rings and dies on its own. Wraps round when `loop`. */
function strike(out: Buf, rate: number, at: number, amp: number, modes: readonly Mode[], loop = false) {
  const i0 = Math.round(at * rate);
  for (const [f, g, t60] of modes) {
    if (f > rate * 0.45) continue;
    const r = Math.pow(10, -3 / (t60 * rate));
    const c = 2 * r * Math.cos((TAU * f) / rate);
    let a = 0;
    let b = amp * g * Math.sin((TAU * f) / rate);
    const n = Math.min(Math.ceil(t60 * rate * 1.15), loop ? out.length : out.length - i0);
    for (let i = 0; i < n; i++) {
      const y = b;
      out[loop ? (i0 + i) % out.length : i0 + i] += y;
      b = c * b - r * r * a;
      a = y;
    }
  }
}
/** State-variable band-pass over a buffer, run twice so a loop starts in its own steady state. */
function band(x: Buf, rate: number, f: number | ((t: number) => number), q: number, loop = true) {
  const out = new Float32Array(x.length);
  let lo = 0;
  let bp = 0;
  for (let pass = loop ? 0 : 1; pass < 2; pass++)
    for (let i = 0; i < x.length; i++) {
      const g = Math.tan((Math.PI * Math.min(typeof f === "number" ? f : f(i / rate), rate * 0.4)) / rate);
      const k = 1 / q;
      const h = (x[i] - lo - (g + k) * bp) / (1 + g * (g + k));
      const v = g * h + bp;
      bp = g * h + v;
      const l = g * v + lo;
      lo = g * v + l;
      if (pass) out[i] = v * k;
    }
  return out;
}
function noise(n: number, r: () => number) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  return x;
}
/** A puff of filtered noise with an envelope. */
function puff(out: Buf, rate: number, at: number, len: number, amp: number, f: number, q: number, r: () => number, env: (u: number) => number = (u) => Math.sin(Math.PI * Math.min(1, u)) ** 2) {
  const n = band(noise(Math.round(len * rate), r), rate, f, q, false);
  const i0 = Math.round(at * rate);
  for (let i = 0; i < n.length && i0 + i < out.length; i++) out[i0 + i] += n[i] * amp * env(i / n.length);
}
const one = (x: Buf, rate: number): Wave => ({ rate, channels: [x] });

// ---- the telephone ----

/** Two steel gongs a third apart. Real ones are never quite round, so every mode is a slowly beating pair. */
const gong = (f0: number): Mode[] =>
  ([[1, 1, 2.1, 1.3], [2.37, 0.62, 1.25, 2.9], [4.12, 0.4, 0.7, 5.1], [6.23, 0.2, 0.36, 8], [8.61, 0.09, 0.2, 11]] as const).flatMap(([r, g, t, split]): Mode[] => [
    [f0 * r - split / 2, g * 0.55, t],
    [f0 * r + split / 2, g * 0.45, t * 0.92],
  ]);
const GONGS = [gong(1172), gong(1466)];
const CASE: Mode[] = [[236, 0.5, 0.05], [418, 0.7, 0.045], [742, 0.55, 0.035], [1730, 0.3, 0.016]];

function bell(seed: number): Wave {
  const rate = 44100;
  const r = rng(seed);
  const out = make(4.4, rate);
  const wood = make(4.4, rate);
  // resonators kept running through the whole ring: the clapper damps a gong every time it comes back to it
  const bank = GONGS.map((g) => g.map(([f, gain, t60]) => ({ c: Math.cos((TAU * f) / rate), s: Math.sin((TAU * f) / rate), d: Math.pow(10, -3 / (t60 * rate)), g: gain, x: 0, y: 0 })));
  const hits: { i: number; gong: number; a: number }[] = [];
  for (let k = 0, t = 0.004; t < 1.86; k++) {
    const wake = Math.min(1, 0.45 + k * 0.16) * (t > 1.78 ? 0.6 : 1);
    hits.push({ i: Math.round(t * rate), gong: k % 2, a: wake * (0.82 + 0.3 * r()) * (k % 2 ? 0.86 : 1) });
    t += 0.0247 * (1 + (r() - 0.5) * 0.07);
  }
  let next = 0;
  for (let i = 0; i < out.length; i++) {
    while (next < hits.length && hits[next].i === i) {
      const h = hits[next++];
      for (const m of bank[h.gong]) {
        m.x = m.x * 0.72 + h.a * m.g;
        m.y *= 0.72;
      }
      strike(wood, rate, i / rate, h.a * 1.1, CASE);
    }
    let v = 0;
    for (const g of bank)
      for (const m of g) {
        const x = (m.x * m.c - m.y * m.s) * m.d;
        m.y = (m.x * m.s + m.y * m.c) * m.d;
        m.x = x;
        v += m.y;
      }
    out[i] = v;
  }
  for (const h of hits) puff(wood, rate, h.i / rate, 0.005, 0.5 * h.a, 3400, 0.8, r, (u) => (1 - u) ** 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] + wood[i] * 0.5) * 0.42) * (1 - ramp(i / rate, 3.7, 4.4));
  return one(level(out, 0.85), rate);
}

/** Bakelite leaves the cradle, two plungers come up, and the bell is touched by it. */
function lift(): Wave {
  const rate = 44100;
  const r = rng(5);
  const x = make(1.9, rate);
  puff(x, rate, 0, 0.075, 0.1, 2300, 1.1, r, (u) => u * u);
  const click = (t: number, a: number) => {
    strike(x, rate, t, a, [[188, 0.9, 0.07], [472, 0.7, 0.05], [1240, 0.6, 0.028], [2310, 0.5, 0.02], [3890, 0.35, 0.012], [6100, 0.2, 0.007]]);
    puff(x, rate, t, 0.004, a * 0.9, 4200, 0.7, r, (u) => (1 - u) ** 3);
  };
  click(0.072, 1);
  click(0.121, 0.52);
  click(0.133, 0.2);
  strike(x, rate, 0.124, 0.05, GONGS[0]);
  strike(x, rate, 0.131, 0.028, GONGS[1]);
  puff(x, rate, 0.17, 0.12, 0.025, 1500, 0.9, r);
  return one(level(x, 0.8), rate);
}

/** One hole of the dial going past the pawl. */
function notch(): Wave {
  const x = make(0.07, 44100);
  strike(x, 44100, 0.001, 1, [[640, 0.5, 0.03], [1890, 0.8, 0.016], [3320, 0.6, 0.01], [5450, 0.3, 0.006]]);
  puff(x, 44100, 0, 0.003, 0.5, 5000, 0.7, rng(3), (u) => (1 - u) ** 2);
  return one(level(x, 0.5), 44100);
}
/** The dial let go: the governor holds it to one speed all the way back. */
function whirr(): Wave {
  const rate = 32000;
  const r = rng(9);
  const x = make(0.9, rate);
  for (let t = 0.004; t < 0.86; t += 0.0262 * (1 + (r() - 0.5) * 0.05)) strike(x, rate, t, 0.5 + 0.3 * r(), [[610, 0.3, 0.02], [1730, 0.6, 0.012], [2980, 0.5, 0.008]]);
  const hum = band(noise(x.length, r), rate, 860, 2.2, false);
  for (let i = 0; i < x.length; i++) x[i] = (x[i] + hum[i] * 0.16 * (0.8 + 0.2 * Math.sin((TAU * 76 * i) / rate))) * ramp(i / rate, 0, 0.02);
  return one(level(x, 0.4), rate);
}

// ---- the fall ----

/** A coiled cord being pulled out: rows of plastic coils letting go of each other. */
function zip(): Wave {
  const rate = 32000;
  const r = rng(21);
  const x = make(3, rate);
  for (let t = 0; t < 3; t += -Math.log(1 - r() * 0.98) / 74) {
    const f = 900 * Math.pow(4.2, r());
    strike(x, rate, t, 0.25 + 0.75 * r() ** 3, [[f, 0.8, 0.018], [f * 1.83, 0.5, 0.011], [f * 0.41, 0.35, 0.03]], true);
  }
  const drag = band(noise(x.length, r), rate, 2600, 0.9);
  const rub = band(noise(x.length, r), rate, 420, 1.4);
  for (let i = 0; i < x.length; i++) {
    const u = i / x.length;
    const k = 0.7 + 0.3 * Math.sin(TAU * 7 * u) * Math.sin(TAU * 3 * u + 1);
    x[i] = x[i] * k + drag[i] * 0.16 * k + rub[i] * 0.3;
  }
  return one(loud(x, 0.1), rate);
}
/** A knock now and then inside a hollow handset. */
function rattle(): Wave {
  const rate = 32000;
  const r = rng(33);
  const x = make(4, rate);
  for (let t = 0.1; t < 3.9; t += 0.09 + 0.5 * r() ** 2) {
    const a = 0.3 + 0.7 * r();
    for (let k = 0, q = 0; k < 3; k++, q += 0.022 + 0.02 * r()) strike(x, rate, t + q, a * 0.6 ** k, [[318, 0.8, 0.04], [655, 0.7, 0.03], [1480, 0.45, 0.016], [2870, 0.2, 0.008]], true);
  }
  return one(level(x, 0.5), rate);
}
/** Air going past. Two uncorrelated sides. */
function air(): Wave {
  const rate = 32000;
  const side = (seed: number) => {
    const n = noise(4 * rate, rng(seed));
    const a = band(n, rate, (t) => 520 + 210 * Math.sin((TAU * t) / 4 + seed) + 90 * Math.sin((TAU * 3 * t) / 4), 0.8);
    const b = band(n, rate, (t) => 1750 + 500 * Math.sin((TAU * 2 * t) / 4 + seed * 2), 1.3);
    for (let i = 0; i < a.length; i++) a[i] += b[i] * 0.3;
    return loud(a, 0.12);
  };
  return { rate, channels: [side(1), side(2)] };
}
/** Something large and far below. */
function low(): Wave {
  const rate = 16000;
  const x = make(8, rate);
  const n = band(noise(x.length, rng(4)), rate, 62, 1.6);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    const b = 0.6 + 0.4 * Math.sin((TAU * t) / 8);
    x[i] = 0.5 * Math.sin(TAU * 41 * t) * b + 0.36 * Math.sin(TAU * 41.25 * t) + 0.22 * Math.sin(TAU * 61.5 * t) * (1 - 0.5 * b) + 0.1 * Math.sin(TAU * 123 * t) * b + n[i] * 1.5;
  }
  return one(loud(x, 0.16), rate);
}
/** Stick and slip: what a creak is. `f(u)` is how often it slips. */
function slip(out: Buf, rate: number, at: number, len: number, amp: number, f: (u: number) => number, modes: readonly Mode[], r: () => number) {
  for (let t = 0; t < len; ) {
    const u = t / len;
    strike(out, rate, at + t, amp * Math.sin(Math.PI * u) ** 0.8 * (0.6 + 0.4 * r()), modes);
    t += (1 + (r() - 0.5) * 0.22) / f(u);
  }
}
/** The end of the cord: the weight arrives, the coils groan, and settle. */
function taut(): Wave {
  const rate = 32000;
  const r = rng(12);
  const x = make(2.4, rate);
  for (let i = 0, p = 0; i < rate * 0.5; i++) {
    const t = i / rate;
    p += (TAU * (52 + 58 * Math.exp(-t * 22))) / rate;
    x[i] += Math.sin(p) * Math.exp(-t * 10) * ramp(t, 0, 0.006) * 0.42;
  }
  slip(x, rate, 0.01, 0.42, 0.8, (u) => 96 - 52 * u, [[372, 0.7, 0.05], [810, 0.6, 0.035], [1390, 0.4, 0.022], [2480, 0.2, 0.012]], r);
  slip(x, rate, 0.62, 0.34, 0.26, (u) => 44 + 20 * u, [[410, 0.7, 0.05], [890, 0.5, 0.03], [1510, 0.3, 0.02]], r);
  // the coils themselves, a long loose spring
  for (const [k, f] of [0, 1, 2, 3, 4].map((k) => [k, 460 * Math.pow(1.46, k)])) strike(x, rate, 0.02 + k * 0.012, 0.12 / (1 + k * 0.5), [[f, 1, 1.3 - k * 0.18], [f * 1.012, 0.8, 1.1 - k * 0.16]]);
  puff(x, rate, 0, 0.05, 0.22, 1300, 0.8, r, (u) => (1 - u) ** 2);
  return one(level(x, 0.8), rate);
}
function creak(seed: number): Wave {
  const rate = 32000;
  const x = make(1.1, rate);
  const k = 0.9 + 0.2 * rng(seed)();
  slip(x, rate, 0.02, 0.62, 0.5, (u) => (24 + 17 * Math.sin(Math.PI * u) + 4 * Math.sin(u * 19)) * k, [[404 * k, 0.8, 0.06], [905 * k, 0.55, 0.035], [1640 * k, 0.3, 0.018]], rng(seed));
  return one(level(x, 0.45), rate);
}

// ---- the market ----

function wind(): Wave {
  const rate = 16000;
  const L = 14;
  const side = (seed: number) => {
    const n = noise(L * rate, rng(seed));
    const w = (t: number, k: number, p: number) => Math.sin((TAU * k * t) / L + p + seed);
    const a = band(n, rate, (t) => 260 + 90 * w(t, 1, 0) + 45 * w(t, 3, 1), 0.9);
    const b = band(n, rate, (t) => 690 + 120 * w(t, 2, 2), 7); // a gap somewhere it blows across
    for (let i = 0; i < a.length; i++) {
      const t = i / rate;
      const g = 0.5 + 0.3 * w(t, 1, 0.4) + 0.2 * w(t, 2, 2.2);
      a[i] = a[i] * (0.35 + 0.65 * g) + b[i] * 0.5 * g * g;
    }
    return loud(a, 0.1);
  };
  return { rate, channels: [side(11), side(12)] };
}
function fan(): Wave {
  const rate = 22050;
  const L = 4;
  const x = make(L, rate);
  const r = rng(8);
  const n = band(noise(x.length, r), rate, 330, 0.7);
  const h = band(noise(x.length, r), rate, 1100, 1.1);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    const blade = 0.5 + 0.5 * Math.sin(TAU * 11 * t + 0.4 * Math.sin(TAU * 2.75 * t));
    x[i] = n[i] * (0.45 + 0.75 * blade ** 2) + h[i] * 0.22 * blade + 0.045 * Math.sin(TAU * 100 * t) + 0.02 * Math.sin(TAU * 200 * t + 1);
  }
  for (let k = 0; k < 11; k++) strike(x, rate, (k * L) / 11 + 0.05, 0.1 + 0.05 * r(), [[520, 0.6, 0.05], [1310, 0.4, 0.025]], true);
  return one(loud(x, 0.1), rate);
}
/** An old transformer. */
function hum(): Wave {
  const rate = 22050;
  const x = make(4, rate);
  const n = band(noise(x.length, rng(15)), rate, 3100, 1.5);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    let v = 0;
    for (let k = 1; k <= 14; k++) v += (Math.sin(TAU * 100 * k * t + k * k) * (k % 2 ? 1 : 0.7)) / k ** 1.25;
    x[i] = v * (1 + 0.06 * Math.sin((TAU * 3 * t) / 4)) + n[i] * 0.5 * Math.max(0, Math.sin(TAU * 100 * t)) ** 6;
  }
  return one(loud(x, 0.08), rate);
}
function cloth(seed: number): Wave {
  const rate = 22050;
  const r = rng(seed);
  const x = make(1.8, rate);
  for (let t = 0.02; t < 1.3; t += 0.11 + 0.13 * r()) {
    const a = Math.sin(Math.PI * Math.min(1, t / 1.4)) * (0.4 + 0.6 * r());
    puff(x, rate, t, 0.16 + 0.1 * r(), a, 210 + 160 * r(), 0.8, r);
    puff(x, rate, t + 0.03, 0.05, a * 0.3, 1500 + 700 * r(), 0.8, r);
  }
  return one(level(x, 0.5), rate);
}
/** A drop is a bubble: its pitch goes up as it closes. */
function drip(seed: number): Wave {
  const rate = 32000;
  const r = rng(seed);
  const x = make(0.6, rate);
  const f0 = 760 + 620 * r();
  for (const [at, f, a, d] of [[0.004, f0, 1, 38], [0.052 + 0.03 * r(), f0 * 1.52, 0.35, 60]])
    for (let i = 0, p = 0; i < 0.2 * rate; i++) {
      const t = i / rate;
      p += (TAU * f * (1 + 0.5 * (1 - Math.exp(-t * 26)))) / rate;
      x[Math.round(at * rate) + i] += Math.sin(p) * a * Math.exp(-t * d) * ramp(t, 0, 0.0015);
    }
  puff(x, rate, 0, 0.006, 0.3, 4600, 0.8, r, (u) => (1 - u) ** 2);
  return one(level(x, 0.5), rate);
}
function metal(seed: number): Wave {
  const rate = 22050;
  const x = make(3.2, rate);
  const k = seed === 1 ? 1 : 0.81;
  slip(x, rate, 0.05, 1.25, 0.3, (u) => 13 + 9 * Math.sin(u * 5 + seed), [[291 * k, 0.8, 0.7], [487 * k, 0.55, 0.55], [823 * k, 0.4, 0.4], [1377 * k, 0.2, 0.22]], rng(seed + 40));
  return one(level(x, 0.4), rate);
}
/** A lantern going out. */
function relay(): Wave {
  const x = make(0.35, 32000);
  strike(x, 32000, 0.001, 1, [[330, 0.6, 0.09], [980, 0.6, 0.04], [2250, 0.4, 0.02], [4100, 0.2, 0.01]]);
  strike(x, 32000, 0.017, 0.4, [[410, 0.6, 0.07], [1210, 0.5, 0.03]]);
  return one(level(x, 0.4), 32000);
}

// ---- the sculpture, the table, the shrine ----

/**
 * Several partials that never quite agree, each coming and going at its own
 * pace. Frequencies are moved to the nearest one that closes the loop; the two
 * sides are a beat apart.
 */
function drone(L: number, rate: number, parts: readonly (readonly [freq: number, gain: number, swells: number, depth: number])[], rms: number): Wave {
  const side = (s: number) => {
    const x = make(L, rate);
    parts.forEach(([f, g, k, d], j) => {
      const fr = (Math.round(f * L) + s * (1 + (j % 3))) / L;
      for (let i = 0; i < x.length; i++) {
        const t = i / rate;
        const a = 1 - d + d * (0.5 + 0.5 * Math.sin((TAU * k * t) / L + j * 2.4 + s * 0.9)) ** 2;
        x[i] += g * a * Math.sin(TAU * fr * t + j * 1.7);
      }
    });
    return loud(x, rms);
  };
  return { rate, channels: [side(0), side(1)] };
}
/** A hollow bronze that has been struck long ago. */
const chrome = () => drone(12, 22050, [[49, 0.4, 1, 0.3], [98.3, 0.4, 2, 0.5], [135.2, 0.55, 1, 0.6], [242, 0.5, 3, 0.7], [371, 0.36, 2, 0.8], [559, 0.27, 5, 0.9], [843, 0.16, 4, 0.9], [1269, 0.09, 7, 1]], 0.13);
/** A wet finger on its rim. */
const shimmer = () => drone(8, 32000, [[1187, 0.5, 3, 0.7], [1893, 0.5, 5, 0.8], [2741, 0.36, 4, 0.9], [3611, 0.24, 7, 0.9], [4877, 0.13, 9, 1]], 0.09);
/** Something metal in the room that answers to the lamp. */
const tines = () => drone(16, 22050, [[196.5, 0.4, 2, 0.9], [523, 0.4, 1, 1], [787, 0.3, 3, 1], [1411, 0.16, 2, 1], [2069, 0.08, 5, 1]], 0.08);
/** Warm glass. */
const tubes = () => drone(9, 22050, [[120, 0.5, 1, 0.2], [211, 0.4, 2, 0.5], [424, 0.34, 3, 0.7], [638, 0.22, 2, 0.8], [1277, 0.09, 5, 0.9]], 0.1);

function tap(): Wave {
  const x = make(1.6, 32000);
  strike(x, 32000, 0.001, 1, [[135, 0.8, 0.9], [371, 0.5, 0.7], [559, 0.36, 0.55], [1269, 0.16, 0.3], [2741, 0.05, 0.12]]);
  puff(x, 32000, 0, 0.012, 0.2, 700, 0.7, rng(6), (u) => (1 - u) ** 2);
  return one(level(x, 0.5), 32000);
}
/** One hairline crack: a tick, a few splinters after it, and the plate ringing. */
function glass(seed: number): Wave {
  const rate = 44100;
  const r = rng(seed * 17);
  const x = make(0.9, rate);
  const f = 1900 + 900 * r();
  strike(x, rate, 0.001, 0.8, [[f, 0.5, 0.5], [f * 1.63, 0.6, 0.34], [f * 2.41, 0.42, 0.2], [f * 3.37, 0.24, 0.11]]);
  puff(x, rate, 0, 0.004, 0.6, 5200, 0.7, r, (u) => (1 - u) ** 2);
  for (let k = 0, t = 0.018; k < 6; k++, t += 0.012 + 0.07 * r() ** 2) {
    const g = 3000 + 5200 * r();
    strike(x, rate, t, 0.4 * 0.72 ** k, [[g, 0.6, 0.09], [g * 1.47, 0.35, 0.05]]);
  }
  return one(level(x, 0.5), rate);
}
/** Glyphs read out loud: held values, few of them, many gaps. */
function bits(): Wave {
  const rate = 22050;
  const r = rng(77);
  const x = make(2, rate);
  const step = Math.floor(x.length / 72);
  for (let s = 0; s < 72; s++) {
    if (r() < 0.42) continue;
    const f = 172.27 * [1, 1, 2, 3, 4, 6, 9][Math.floor(r() * 7)];
    const a = Math.ceil(r() * 4) / 4;
    const chop = r() < 0.4 ? 2 + Math.floor(r() * 3) : 1;
    for (let i = 0; i < step; i++) {
      const held = Math.floor(i / 6) * 6; // a coarse clock
      const v = Math.round(Math.sin((TAU * f * held) / rate) * 3) / 3;
      const u = i / step;
      x[s * step + i] = v * a * Math.min(1, u * 14, (1 - u) * 14) * (Math.floor(u * chop * 2) % 2 && chop > 1 ? 0 : 1);
    }
  }
  return one(loud(band(x, rate, 900, 0.45), 0.09), rate);
}
/** A room with paper in it. */
function hush(): Wave {
  const rate = 22050;
  const side = (seed: number) => {
    const n = noise(10 * rate, rng(seed));
    const a = band(n, rate, (t) => 620 + 120 * Math.sin((TAU * t) / 10 + seed), 0.5);
    const b = band(n, rate, 2900, 0.7);
    for (let i = 0; i < a.length; i++) a[i] += b[i] * 0.16;
    return loud(a, 0.06);
  };
  return { rate, channels: [side(51), side(52)] };
}
/** Graphite over the tooth of the paper. */
function pencil(): Wave {
  const rate = 32000;
  const r = rng(61);
  const x = make(2.4, rate);
  const hiss = band(noise(x.length, r), rate, 3300, 0.8);
  const body = band(noise(x.length, r), rate, 780, 1.3);
  for (let t = 0; t < 2.4; t += 0.0045 + 0.006 * r()) strike(x, rate, t, 0.3 * r() ** 2, [[2100 + 2600 * r(), 0.6, 0.004]], true);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    x[i] += (hiss[i] * 0.6 + body[i] * 0.5) * (0.72 + 0.28 * Math.sin((TAU * 23 * t) / 2.4) * Math.sin((TAU * 9 * t) / 2.4 + 1));
  }
  return one(loud(x, 0.09), rate);
}
/** A sheet lifted, and laid down. */
function leaf(seed: number): Wave {
  const rate = 32000;
  const r = rng(seed * 31);
  const x = make(0.95, rate);
  const env = (t: number) => Math.exp(-(((t - 0.2) / 0.11) ** 2)) + 0.6 * Math.exp(-(((t - 0.55) / 0.09) ** 2));
  for (let t = 0.01; t < 0.8; t += 0.003 + 0.013 * r()) {
    const a = env(t) * r() ** 2;
    if (a > 0.01) strike(x, rate, t, a * 0.7, [[900 + 3400 * r(), 0.5, 0.012], [420 + 300 * r(), 0.4, 0.02]]);
  }
  const n = band(noise(x.length, r), rate, (t) => 1500 + 1700 * ramp(t, 0.05, 0.4), 0.8, false);
  for (let i = 0; i < x.length; i++) x[i] += n[i] * env(i / rate) * 0.34;
  puff(x, rate, 0.6, 0.09, 0.3, 240, 0.8, r);
  return one(level(x, 0.5), rate);
}
/** Rubber, ink, a table underneath. */
function stamp(): Wave {
  const x = make(0.6, 32000);
  const r = rng(19);
  strike(x, 32000, 0.002, 1, [[84, 1, 0.16], [163, 0.7, 0.1], [342, 0.4, 0.06], [905, 0.2, 0.025]]);
  puff(x, 32000, 0, 0.02, 0.5, 900, 0.6, r, (u) => (1 - u) ** 2);
  puff(x, 32000, 0.13, 0.1, 0.08, 2100, 0.8, r);
  return one(level(x, 0.7), 32000);
}

/** Old beams, taking weight. */
function timber(seed: number): Wave {
  const rate = 22050;
  const r = rng(seed * 23);
  const k = seed === 1 ? 1 : 0.78;
  const x = make(2.6, rate);
  slip(x, rate, 0.03, 1.15, 0.5, (u) => (9 + 15 * Math.sin(Math.PI * u) ** 2 + 3 * Math.sin(u * 23)) * k, [[147 * k, 0.8, 0.13], [312 * k, 0.7, 0.09], [688 * k, 0.4, 0.05], [1240 * k, 0.18, 0.025]], r);
  slip(x, rate, 1.5, 0.34, 0.2, (u) => (26 - 12 * u) * k, [[205 * k, 0.8, 0.1], [455 * k, 0.5, 0.06]], r);
  return one(level(x, 0.5), rate);
}
/** A picture tube at work: the mains, its overtones through a wooden box, and the raster under them. */
function crt(): Wave {
  const rate = 32000;
  const x = make(4, rate);
  const n = band(noise(x.length, rng(41)), rate, 5600, 1.2);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    let v = 0;
    for (let k = 1; k <= 22; k++) {
      const f = 60 * k;
      const box = 1 / k ** 1.1 + 0.42 * Math.exp(-(((f - 480) / 130) ** 2)) + 0.16 * Math.exp(-(((f - 960) / 120) ** 2));
      v += box * Math.sin(TAU * f * t + k * k * 0.7);
    }
    x[i] = v * (1 + 0.07 * Math.sin((TAU * 3 * t) / 4) + 0.04 * Math.sin((TAU * 7 * t) / 4)) + n[i] * 0.4 * (0.4 + 0.6 * Math.max(0, Math.sin(TAU * 60 * t)) ** 3);
  }
  return one(loud(x, 0.09), rate);
}
/** Between two stations. */
function snow(): Wave {
  const rate = 32000;
  const side = (seed: number) => {
    const r = rng(seed);
    const n = noise(3 * rate, r);
    const a = band(n, rate, 2300, 0.45);
    const b = band(n, rate, 6200, 0.8);
    for (let i = 0; i < a.length; i++) a[i] = (a[i] + b[i] * 0.5) * (0.86 + 0.14 * Math.sin((TAU * 60 * i) / rate));
    for (let t = 0; t < 3; t += -Math.log(1 - r() * 0.98) / 26) strike(a, rate, t, 0.6 * r() ** 3, [[1400 + 2600 * r(), 0.8, 0.004]], true);
    return loud(a, 0.1);
  };
  return { rate, channels: [side(43), side(44)] };
}
/** Interference: a few seconds of somebody else's broadcast that never becomes one. */
function crackle(seed: number): Wave {
  const rate = 32000;
  const r = rng(seed * 47);
  const x = make(1.5, rate);
  const env = (t: number) => Math.sin(Math.PI * Math.min(1, t / 1.4)) ** 0.7;
  const n = band(noise(x.length, r), rate, (t) => 1300 + 700 * Math.sin(t * 9 + seed), 2.2, false);
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    x[i] = n[i] * 0.5 * env(t) * Math.max(0, Math.sin(t * 31 + seed) * Math.sin(t * 13)) ** 1.5;
  }
  for (let t = 0.02; t < 1.35; t += 0.01 + 0.12 * r() ** 2) strike(x, rate, t, env(t) * r() ** 2 * 0.6, [[1100 + 2900 * r(), 0.8, 0.005], [480, 0.3, 0.012]]);
  return one(level(x, 0.45), rate);
}
/** A pile of sets coming on: the switch, the coil, the charge spreading over the glass. */
function tubeOn(): Wave {
  const rate = 32000;
  const r = rng(53);
  const x = make(2.6, rate);
  strike(x, rate, 0.002, 0.8, [[310, 0.7, 0.05], [1040, 0.6, 0.025], [2400, 0.4, 0.012]]);
  const n = band(noise(x.length, r), rate, (t) => 900 + 4200 * ramp(t, 0.1, 1.1), 0.9, false);
  for (let i = 0, p = 0; i < x.length; i++) {
    const t = i / rate;
    p += (TAU * (60 + 34 * Math.exp(-t * 9))) / rate;
    const thump = Math.exp(-t * 5) * ramp(t, 0.02, 0.06);
    x[i] += (Math.sin(p) + 0.5 * Math.sin(p * 2) + 0.3 * Math.sin(p * 3)) * thump * 0.55;
    x[i] += n[i] * 0.22 * ramp(t, 0.12, 0.5) * Math.exp(-Math.max(0, t - 0.5) * 2.6);
  }
  for (let t = 0.2; t < 1.5; t += 0.02 + 0.1 * r()) strike(x, rate, t, 0.12 * r() * (1.6 - t), [[3600 + 2500 * r(), 0.8, 0.003]]);
  return one(level(x, 0.6), rate);
}
/** The channel selector: a drum of contacts falling into its next place. */
function clunk(): Wave {
  const rate = 32000;
  const r = rng(59);
  const x = make(0.5, rate);
  strike(x, rate, 0.002, 0.34, [[720, 0.6, 0.02], [1880, 0.5, 0.01]]);
  strike(x, rate, 0.046, 1, [[118, 0.9, 0.1], [262, 0.8, 0.08], [590, 0.6, 0.045], [1310, 0.45, 0.02], [2950, 0.25, 0.008]]);
  strike(x, rate, 0.071, 0.3, [[340, 0.7, 0.05], [1520, 0.4, 0.014]]);
  puff(x, rate, 0.045, 0.012, 0.35, 1600, 0.6, r, (u) => (1 - u) ** 2);
  return one(level(x, 0.7), rate);
}
/** Two carriers sliding towards each other. The pitch between them falls until there is none. */
function seek(): Wave {
  const rate = 32000;
  const L = 1.5;
  const x = make(L, rate);
  const n = band(noise(x.length, rng(67)), rate, (t) => 700 + 1700 * Math.abs(Math.sin(t * 5.2)), 2.4, false);
  for (let i = 0, p = 0; i < x.length; i++) {
    const t = i / rate;
    const f = 1150 * Math.exp(-t * 2.7) * (1 + 0.16 * Math.sin(t * 17) * Math.exp(-t * 3));
    p += (TAU * f) / rate;
    const a = ramp(t, 0, 0.05) * (1 - ramp(t, 0.9, L));
    x[i] = (Math.sin(p) * 0.4 + Math.sin(p * 2) * 0.1 + n[i] * 0.7) * a;
  }
  return one(level(x, 0.5), rate);
}
/** Found: a small contact, and the picture standing still. */
function lock(): Wave {
  const x = make(0.9, 32000);
  strike(x, 32000, 0.001, 0.9, [[480, 0.6, 0.045], [1420, 0.6, 0.018], [3300, 0.3, 0.008]]);
  strike(x, 32000, 0.012, 0.2, [[240, 0.7, 0.55], [480, 0.4, 0.4], [961, 0.18, 0.25]]);
  return one(level(x, 0.5), 32000);
}
/** The receiver goes back: bakelite on bakelite, the plungers give, the bell is brushed. */
function cradle(): Wave {
  const rate = 44100;
  const r = rng(73);
  const x = make(1.5, rate);
  const set = (t: number, a: number) => strike(x, rate, t, a, [[172, 1, 0.08], [430, 0.7, 0.05], [1130, 0.5, 0.026], [2210, 0.35, 0.016], [3700, 0.18, 0.009]]);
  puff(x, rate, 0, 0.05, 0.08, 1500, 0.9, r, (u) => u * u);
  set(0.05, 0.5);
  set(0.094, 0.9);
  strike(x, rate, 0.1, 0.03, GONGS[0]);
  return one(level(x, 0.62), rate);
}

/** The sound of a place, as an impulse. `dark` is how fast the top goes. */
function place(rate: number, seconds: number, dark: number, first: number, seed: number): Wave {
  const side = (s: number) => {
    const r = rng(s);
    const x = make(seconds, rate);
    let y = 0;
    for (let i = Math.round(first * rate); i < x.length; i++) {
      const t = i / rate;
      const k = Math.min(1, ((Math.exp(-t * dark) * 0.85 + 0.05) * 32000) / rate);
      y += (r() * 2 - 1 - y) * k;
      x[i] = (y / Math.sqrt(k)) * Math.pow(10, (-3 * t) / seconds) * ramp(t, first, first + 0.02);
    }
    for (let k = 0; k < 7; k++) x[Math.round((first + 0.004 + 0.045 * r() * (k + 1)) * rate)] += (r() - 0.5) * 3 * 0.75 ** k;
    let e = 0;
    for (const v of x) e += v * v;
    for (let i = 0; i < x.length; i++) x[i] /= Math.sqrt(e);
    return x;
  };
  return { rate, channels: [side(seed), side(seed + 1)] };
}

export const SOUNDS = {
  ringA: () => bell(1),
  ringB: () => bell(2),
  lift,
  notch,
  whirr,
  zip,
  rattle,
  air,
  low,
  taut,
  creakA: () => creak(1),
  creakB: () => creak(2),
  wind,
  fan,
  hum,
  clothA: () => cloth(1),
  clothB: () => cloth(2),
  dripA: () => drip(1),
  dripB: () => drip(2),
  dripC: () => drip(3),
  metalA: () => metal(1),
  metalB: () => metal(2),
  relay,
  chrome,
  shimmer,
  tines,
  tubes,
  tap,
  glassA: () => glass(1),
  glassB: () => glass(2),
  glassC: () => glass(3),
  bits,
  hush,
  pencil,
  leafA: () => leaf(1),
  leafB: () => leaf(2),
  stamp,
  timberA: () => timber(1),
  timberB: () => timber(2),
  crt,
  snow,
  crackleA: () => crackle(1),
  crackleB: () => crackle(2),
  tubeOn,
  clunk,
  seek,
  lock,
  cradle,
  // (a convolver only takes impulses at the sound card's own rate)
  /** A white room without walls: bright, late, long. */
  room: (rate) => place(rate, 2.6, 1.6, 0.045, 70),
  /** Wood, paper and wet stone close by. */
  lane: (rate) => place(rate, 1.5, 5, 0.012, 80),
  /** A long wooden hall full of paper. */
  hall: (rate) => place(rate, 2.4, 3.6, 0.02, 90),
} satisfies Record<string, (rate: number) => Wave>;
export type SoundName = keyof typeof SOUNDS;
