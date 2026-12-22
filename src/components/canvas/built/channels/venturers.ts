import type { Channel } from "./channel";

/**
 * Channel 1. A telephone drawn as an exploded service diagram, wired to the
 * instruments that keep track of people and places. The line drops, records wait inside the
 * device in crimson, the line returns and everything is sent at once.
 */
const venturers: Channel = {
  loop: 12,
  fps: 24,
  hold: 0.78,
  grain: 0.05,
  art: /* glsl */ `
const vec2 C = vec2(2.02, 1.52); const float S = .92;
// plane at height z: screen -> device coordinates (across, along)
vec2 onPlane(vec2 q, float z){ vec2 r = (q - C) / S; r.y += z; return vec2(.52 * r.x + .72 * r.y, -.36 * r.x + .88 * r.y) / .7168; }
vec2 toScreen(vec3 a){ return C + S * vec2(a.x * .88 - a.y * .72, a.x * .36 + a.y * .52 - a.z); }
const vec2 D = vec2(.46, .92);
float sep(float p){ return .30 - .15 * span(p, .665, .82, .07) + .012 * sin(p * TAU * 3.); }
float online(float p){ return 1. - span(p, .40, .66, .02); }

vec3 layer(vec3 c, vec2 q, float z, int k, float p){
  vec2 a = onPlane(q, z); float w = uPx * 1.1;
  float d = box(a, D, .11);
  c *= 1. - (k == 3 ? .30 : .90) * smoothstep(w, -w, d);
  #define L(dd, ww) smoothstep(w, -w, abs(dd) - (ww))
  #define F(dd) smoothstep(w, -w, dd)
  c += COLD * L(d, .011) * (k == 3 ? 1. : .62);
  float in_ = F(d + .05);
  if (k == 0) {                       // board
    c += COLD * L(box(a - vec2(0., -.25), vec2(.17), .02), .008) * .8;
    c += COLD * F(box(a - vec2(0., -.25), vec2(.09), .0)) * .5;
    float t = abs(fract(a.x * 11.) - .5) / 11., off = step(.2, abs(a.y + .25));
    c += COLD * smoothstep(w, -w, t - .004) * off * in_ * .4 * step(h1(floor(a.x * 11.) + 3.), .7) * step(a.y, .25 + .5 * h1(floor(a.x * 11.)));
    c += COLD * F(box(a - vec2(0., .68), vec2(.3, .11), .02)) * .22;
  } else if (k == 1) {                // records
    vec2 g = (a + D - vec2(.07, .10)) / vec2(.16, .1434), id = floor(g), f = (fract(g) - .5) * vec2(.16, .1434);
    if (id.x >= 0. && id.x < 5. && id.y >= 0. && id.y < 12.) {
      float n = id.y * 5. + id.x, r = h2(id + 7.);
      float cell = box(f, vec2(.055, .045), .008);
      float waits = step(r, sat((p - .43) / .22) * .62) * step(.43, p) * (1. - smoothstep(.67, .80, p + r * .05));
      c += mix(COLD * (L(cell, .004) * .45 + F(cell) * .35 * step(.55, h2(id * 1.7))), RED * F(cell) * 1.1, waits);
    }
  } else if (k == 2) {                // interface
    c += COLD * F(box(a - vec2(-.16, -.72), vec2(.19, .035), .0)) * .9;
    float y = (a.y + .56) / .235, n = floor(y), f = (fract(y) - .5) * .235;
    if (n >= 0. && n < 5.) {
      vec2 e = vec2(a.x, f);
      c += COLD * L(length(e - vec2(-.29, 0.)) - .05, .007) * .8;
      c += COLD * F(box(e - vec2(-.02 - .05 * h1(n), -.028), vec2(.16 - .05 * h1(n), .014), 0.)) * .8;
      c += COLD * F(box(e - vec2(-.06, .03), vec2(.12, .008), 0.)) * .4;
      float tick = step((n + .5) / 5., fract(p * 2.) * 1.3);
      c += mix(COLD * .3, COLD, tick) * F(box(e - vec2(.29, 0.), vec2(.035), .0) ) * mix(.35, 1., tick);
    }
    c += COLD * L(box(a - vec2(0., .74), vec2(.36, .07), .03), .006) * .7;
  } else {                            // glass
    c += COLD * F(box(a - vec2(0., -.80), vec2(.11, .022), .022)) * .8;
    float sh = a.x * .8 + a.y - 2.6 * fract(p * 2.) + 1.3; c += COLD * F(d) * .10 * smoothstep(.16, .0, abs(sh));
  }
  return c;
}
// six stations: where they are, where their line turns, where it meets the device
void station(int i, out vec2 a, out vec2 b, out vec2 e){
  if (i == 0) { a = vec2(.42, .42); b = vec2(1.10, .42); e = vec2(1.52, .84); }
  else if (i == 1) { a = vec2(.42, 1.12); b = vec2(.86, 1.12); e = vec2(1.24, 1.50); }
  else if (i == 2) { a = vec2(.42, 1.86); b = vec2(.96, 1.86); e = vec2(1.12, 1.70); }
  else if (i == 3) { a = vec2(3.58, .56); b = vec2(3.24, .56); e = vec2(2.86, .94); }
  else if (i == 4) { a = vec2(3.58, 1.26); b = vec2(3.06, 1.26); e = vec2(2.84, 1.26); }
  else { a = vec2(3.58, 1.96); b = vec2(2.94, 1.96); e = vec2(2.64, 1.66); }
}
// what each station measures: attendance, worksite, assignments, access, roster, records. They stop while the line is down.
float gauge(int i, vec2 v, float p){
  float r = length(v), a = atan(v.y, v.x) / TAU + .5, g = 0.;
  if (i == 0) {                                                        // time clock
    g = ink(r - .205, .006);
    float tick = abs(fract(a * 12. + .5) - .5) / 12. * TAU * r; g += ink(tick, .007) * step(.150, r) * step(r, .19);
    float h = TAU * p * 3.; g += ink(seg(v, vec2(0.), .13 * vec2(sin(h), -cos(h))), .010) + ink(seg(v, vec2(0.), .085 * vec2(sin(h / 3. + 2.), -cos(h / 3. + 2.))), .014);
  } else if (i == 1) {                                                 // plan of a site, and someone walking it
    g = ink(box(v, vec2(.205, .18), 0.), .006) + ink(seg(v, vec2(-.03, -.18), vec2(-.03, .02)), .006) + ink(seg(v, vec2(-.03, .10), vec2(-.03, .18)), .006) + ink(seg(v, vec2(.06, .02), vec2(.205, .02)), .006);
    float k = fract(p * 3.) * 4.; vec2 w = k < 1. ? mix(vec2(-.13, -.10), vec2(-.13, .06), k) : k < 2. ? mix(vec2(-.13, .06), vec2(.04, .06), k - 1.) : k < 3. ? mix(vec2(.04, .06), vec2(-.13, .06), k - 2.) : mix(vec2(-.13, .06), vec2(-.13, -.10), k - 3.);
    g += fill(length(v - w) - .034);
  } else if (i == 2) {                                                 // assignments filling up
    float n = floor((v.y + .20) / .10), y = v.y + .15 - n * .10; if (n >= 0. && n < 4.) { float len = .10 + .30 * abs(sin(TAU * (p * (1. + mod(n, 2.)) + n * .21))); g = ink(box(vec2(v.x, y), vec2(.205, .032), 0.), .005) + fill(box(vec2(v.x + .205 - len * .5, y), vec2(len * .5, .032), 0.)); }
  } else if (i == 3) {                                                 // tumblers
    for (int k = 0; k < 3 + uNil; k++) { float fk = float(k), rr = .205 - fk * .062, turn = fract(a + p * (fk - 1.5) * 2. + fk * .3); g += ink(r - rr, .013) * step(.16, abs(turn - .5)); } g += fill(r - .028);
  } else if (i == 4) {                                                 // roster: who is in
    vec2 k = floor((v + .21) / .084), f = mod(v + .21, .084) - .042; if (min(k.x, k.y) >= 0. && max(k.x, k.y) < 5.) { float in_ = step(-.1, sin(TAU * (p * (1. + floor(h2(k) * 3.)) + h2(k + 3.)))); g = mix(ink(length(f) - .022, .004), fill(length(f) - .027), in_); }
  } else {                                                             // records on tape
    float x = v.x + .205, s = floor((x + p * 1.64) / .0205); g = ink(box(v, vec2(.215, .15), 0.), .006) + step(abs(v.x), .19) * step(abs(v.y), .11) * step(.52, h1(mod(s, 80.))) * .9;
  }
  return min(g, 1.);
}
vec3 art(vec2 q){
  vec3 c = vec3(.012, .014, .018); float p = uP, on = online(p);
  vec2 gr = abs(fract(q * 5. - .5) - .5) / 5.;                       // registration dots
  c += COLD * .22 * fill(length(gr) - .008);
  // wave on the ground when the line returns
  vec2 f = onPlane(q, 0.); float r = length(f * vec2(1., .62)), wv = (p - .66) / .2;
  if (wv > 0. && wv < 1.) c += RED * smoothstep(.05, .0, abs(r - wv * 2.6)) * (1. - wv) * .8;
  for (int i = 0; i < 6 + uNil; i++) {
    vec2 a, b, e; station(i, a, b, e); float fi = float(i);
    float l1 = length(b - a), l2 = length(e - b), len = l1 + l2;
    float d1 = seg(q, a, b), d2 = seg(q, b, e), d = min(d1, d2);
    float s = d1 < d2 ? clamp(dot(q - a, (b - a) / l1), 0., l1) : l1 + clamp(dot(q - b, (e - b) / l2), 0., l2);   // distance along the line
    float dash = step(.5, fract(s * 9.));
    c = max(c, COLD * ink(d, .009) * mix(.40 * dash, .75, on));
    float hold = p > .66 && p < .84 ? 1. : 0.;
    float u = fract(p * (4. + mod(fi, 2.)) + fi * .37); if (mod(fi, 2.) < .5) u = 1. - u;
    float head = smoothstep(.13, .0, abs(s - u * len)) * on * (1. - hold);
    c += COLD * head * smoothstep(.030, .012, d);
    float burst = (p - .68 - .012 * fi) / .10;                       // everything that waited, leaving
    c = mix(c, RED * 1.15, smoothstep(.34, .0, abs(s - (1. - burst) * len)) * step(0., burst) * step(burst, 1.35) * smoothstep(.036, .018, d));
    vec2 v = q - a; c *= 1. - fill(box(v, vec2(.23), .0));
    float got = span(p, .76 + .012 * fi, .93, .03);
    c += mix(COLD * mix(.5, 1., on), RED, got) * gauge(i, v, on > .5 ? p : .40);
  }
  float z = sep(p);
  for (int k = 0; k < 4 + uNil; k++) c = layer(c, q, float(k) * z - .20, k, p);
  for (int k = 0; k < 4 + uNil; k++) {                                       // corner guides
    vec2 o = vec2(k < 2 ? -1. : 1., (k == 0 || k == 2) ? -1. : 1.) * (D - .03);
    float d = seg(q, toScreen(vec3(o, -.20)), toScreen(vec3(o, 3. * z - .20)));
    if (!(k == 0)) c = max(c, COLD * .5 * ink(d, .005) * step(.5, fract(q.y * 14.)));
  }
  vec3 t = letters(q); c *= 1. - .9 * smoothstep(2.16, 2.32, q.y);
  c = mix(c, COLD * .84, t.r);
  c = mix(c, COLD * .7, t.g * (1. - on) * step(.3, fract(p * 24.)));     // out of range
  c = mix(c, RED, t.b * span(p, .67, .93, .02));                       // in step
  return c;
}`,
  letter(p, name) {
    p.fit(name.toUpperCase(), 0.2, 2.84, 2.78, 0.5);
    p.text("圏外", 3.8, 2.8, 0.3, { layer: "b", face: "jp", weight: 700, align: "right" });
    p.text("同期", 3.8, 2.8, 0.3, { layer: "c", face: "jp", weight: 700, align: "right" });
  },
};
export default venturers;
