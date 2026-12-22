import type { Channel } from "./channel";

/**
 * Channel 4. Two people, printed in different screens (dots and engraved
 * lines), walk through each other and stop back to back: one body, two
 * outlooks. Where they overlap a crimson house opens, and in it they are the
 * negative space.
 */
const rinder: Channel = {
  loop: 14,
  fps: 12,
  hold: 0.5,
  grain: 0.12,
  art: /* glsl */ `
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float ell(vec3 p, vec3 r){ float k = length(p / r); return (k - 1.) * min(r.x, min(r.y, r.z)) * mix(1., k, .0); }
float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 e = b - a, v = p - a; return length(v - e * clamp(dot(v, e) / dot(e, e), 0., 1.)) - r; }
// faces +x. who: 0 cropped hair, 1 hair tied up
float person(vec3 p, float who){
  float d = ell(p - vec3(-.03, .10, 0.), vec3(.375, .36, .29));
  d = smin(d, ell(p - vec3(.10, -.17, 0.), vec3(.235, .27, .20)), .16);
  d = smin(d, cap(p, vec3(.29, .06, 0.), vec3(.385, -.075, 0.), .035), .09);        // nose
  d = smin(d, ell(p - vec3(.285, -.20, 0.), vec3(.065, .035, .09)), .05);           // lips
  d = smin(d, ell(p - vec3(.265, -.345, 0.), vec3(.075, .065, .09)), .07);          // chin
  d = smin(d, ell(p - vec3(.27, .135, 0.), vec3(.07, .04, .18)), .06);              // brow
  d = smin(d, cap(p, vec3(-.10, -.20, 0.), vec3(-.16, -.80, 0.), mix(.165, .135, who)), .13);
  d = smin(d, cap(p, vec3(-.16, -1.10, -.55), vec3(-.16, -1.10, .55), .27), .26);
  d = smin(d, ell(p - vec3(-.12, -1.55, 0.), vec3(.38, .62, .60)), .2);
  d = smin(d, ell(p - vec3(-.05, .0, .27), vec3(.05, .085, .03)), .03);
  if (who > .5) { d = smin(d, ell(p - vec3(-.12, .17, 0.), vec3(.37, .335, .315)), .03); d = smin(d, ell(p - vec3(-.47, .33, 0.), vec3(.165, .16, .16)), .05); }
  else d = smin(d, ell(p - vec3(-.09, .20, 0.), vec3(.385, .29, .305)), .025);
  return d * .8;
}
// tone (x) and coverage (y) of one figure standing at c, turned by yaw
vec2 figure(vec2 q, vec2 c, float side, float yaw, float who, float sc){
  vec2 s = (q - c) / sc; s.x *= side; s.y = -s.y; if (abs(s.x) > 1.15 || s.y > .75) return vec2(0.);
  float cy = cos(yaw), sy = sin(yaw), t = 0., d = 1.; vec3 o = vec3(s, 2.), x; float near = 9.;
  #define TURN(v) vec3(cy * (v).x - sy * (v).z, (v).y, sy * (v).x + cy * (v).z)
  for (int i = 0; i < 36 + uNil; i++) { x = o - vec3(0., 0., t); d = person(TURN(x), who); near = min(near, d); if (d < .004 || t > 4.) break; t += d; }
  float cover = smoothstep(uPx / sc * 1.2, .003, near); if (d > .02) return vec2(0., cover * 0.);
  vec3 n = vec3(0.);                                                                  // slope from four taps
  for (int i = 0; i < 4 + uNil; i++) { vec3 e = vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) * 2. - 1.; n += e * person(TURN(x + e * .010), who); }
  n = normalize(n);
  float key = max(dot(n, normalize(vec3(.85, .30, .38))), 0.), rim = pow(max(dot(n, normalize(vec3(-.95, .35, -.12))), 0.), 1.6);
  float hair = smoothstep(.02, .10, TURN(x).y - .10 + TURN(x).x * .55) * step(TURN(x).x, .30);
  float tone = pow(key, .85) * mix(1., .34 + .3 * step(.5, fract(atan(TURN(x).y, TURN(x).x + .2) * 9.)), hair) + rim * .55 + .035;
  return vec2(tone * (1. - .55 * smoothstep(-.7, -1.5, s.y)), 1.);
}
vec3 art(vec2 q){
  float p = uP, near = ease((p - .02) / .36) * (1. - ease((p - .70) / .28)), breathe = .02 * sin(TAU * p * 2.);
  float gap = mix(1.30, -.36, near);                                                      // they pass through each other
  vec2 a = figure(q, vec2(2. - gap, 1.30 + breathe), 1., -.42 + .22 * near, 0., .98);
  vec2 b = figure(q, vec2(2. + gap, 1.56 - breathe), -1., -.34 + .16 * near, 1., .94);
  vec3 c = vec3(.012, .012, .015);
  c += COLD * .10 * dots(q, 13., .0, .16 + .12 * sin(q.x * 1.5 + TAU * p));               // the paper
  float da = dots(q, 25., .50, a.x * 1.1), db = rules(q, 27., -.62, b.x * 1.05);
  c = mix(c, COLD * da, a.y); c = mix(c, COLD * db, b.y * (1. - a.y));
  // the shared room grows out of the overlap
  float both = a.y * b.y, k = ease((p - .20) / .22) * (1. - ease((p - .70) / .14));
  vec2 h = q - vec2(2., 1.36); vec2 hs = vec2(1.46, 1.02) * k;
  float house = max(max(abs(h.x) - hs.x, h.y - hs.y * .92), dot(vec2(abs(h.x), -h.y), normalize(vec2(.62, 1.))) - hs.y * .98);
  float room = k > .002 ? fill(house) : 0.;
  float skin = max(both, room);
  vec3 inside = RED * .92;
  // one-point perspective
  vec2 v = h - vec2(0., .10 * k); float bw = box(v, vec2(.40, .27) * k, 0.), ln_ = ink(bw, .008);
  if (bw > 0.) { vec2 r = abs(v) / max(hs, .001); ln_ = max(ln_, smoothstep(.022, .010, abs(r.x * .86 - r.y * .92))); if (v.y > 0.) { float dp = v.y / (.27 * k + 1e-4), ang = v.x / max(v.y, .001); ln_ = max(ln_, smoothstep(.06, .03, abs(fract(3. / dp + .5) - .5)) * .7 * step(abs(ang), 1.5)); } }
  inside = mix(inside, RED * .30, ln_ * room * .8);
  float neg = max(a.y, b.y) * room * (1. - both);                                    // people become the dark of the room
  inside = mix(inside, vec3(.02) + COLD * .55 * max(da * a.y, db * b.y * (1. - a.y)), neg);
  inside = mix(inside, RED * (.62 + .38 * dots(q, 25., .5, max(a.x, b.x))), both);
  c = mix(c, inside, skin);
  vec3 t = letters(q); c *= 1. - .90 * smoothstep(1.95, 2.5, q.y);
  c = mix(c, COLD * .84, t.r);
  c = mix(c, vec3(.02), t.b * room * ease((p - .42) / .05));
  return c;
}`,
  letter(p, name) {
    p.fit(name, 2, 2.82, 3.5, 0.56, { align: "center", weight: 900, tracking: 0.04 });
    p.text("間", 2, 0.80, 0.25, { layer: "c", face: "jp", weight: 700, align: "center" });
  },
};
export default rinder;
