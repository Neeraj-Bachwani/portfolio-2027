import type { Channel } from "./channel";

/**
 * Channel 3. A plan is drawn, formwork rises from it, concrete fills the
 * formwork from the ground up, and the building is taken back to lines. Real
 * solids, traced per dot: the shadows are cast, not painted.
 */
const brick: Channel = {
  loop: 14,
  fps: 12,
  hold: 0.55,
  grain: 0.09,
  art: /* glsl */ `
const int N = 11;
// centre of the foot, half size (x, height, z)
const vec3 F[N] = vec3[N](vec3(0.,0.,0.), vec3(-.50,.12,-.30), vec3(.28,.12,-.34), vec3(.30,.62,-.10), vec3(-.50,.78,.10), vec3(.36,1.00,.02), vec3(-.42,1.34,-.22), vec3(.62,.12,.52), vec3(-.78,.12,.52), vec3(.10,.12,.60), vec3(.30,1.38,-.40));
const vec3 B[N] = vec3[N](vec3(1.12,.06,.92), vec3(.34,.33,.34), vec3(.50,.25,.36), vec3(.78,.19,.58), vec3(.52,.28,.70), vec3(.64,.19,.60), vec3(.26,.36,.30), vec3(.07,.25,.07), vec3(.07,.33,.07), vec3(.07,.25,.07), vec3(.20,.16,.20));
float up(int i, float p){ float d = float(i) * .013; return ease((p - .09 - d) / .13) * (1. - ease((p - .86 + d * .5) / .11)); }        // formwork
float pour(int i, float p){ float d = float(i) * .020; return ease((p - .24 - d) / .10) * (1. - ease((p - .68 - (.20 - d) * .5) / .10)); }  // concrete
vec2 slab(vec3 o, vec3 iv, vec3 c, vec3 b){ vec3 a = (c - b - o) * iv, z = (c + b - o) * iv, l = min(a, z), h = max(a, z); return vec2(max(max(l.x, l.y), l.z), min(min(h.x, h.y), h.z)); }
float mid3(vec3 e){ return e.x + e.y + e.z - min(e.x, min(e.y, e.z)) - max(e.x, max(e.y, e.z)); }
vec3 art(vec2 q){
  float p = uP, az = .72 + .42 * sin(TAU * p - .8), el = .46;
  vec3 f = -vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el)), r = vec3(cos(az), 0., -sin(az)), u = cross(r, f);
  vec2 s = vec2(q.x - 1.80, 2.13 - q.y) * 1.42; vec3 o = r * s.x + u * s.y - f * 6. + vec3(0., .84, 0.), iv = 1. / f;
  vec3 c = vec3(.012, .013, .016);
  // the drawing on the ground
  float tg = -o.y / f.y; vec3 g = o + f * tg; float w = uPx * 1.4;
  float field = smoothstep(2.3, 1.2, max(abs(g.x), abs(g.z)));
  vec2 gd = abs(fract(g.xz * 2.5 + .5) - .5) / 2.5; float grid = smoothstep(w * 1.6, 0., min(gd.x, gd.y));
  c += COLD * grid * .20 * field;
  float plan = ease(p / .10) * (1. - ease((p - .95) / .05));
  for (int i = 0; i < N + uNil; i++) { vec2 e = abs(g.xz - F[i].xz) - B[i].xz; float d = max(e.x, e.y); float a = atan(g.z - F[i].z, g.x - F[i].x) / TAU + .5; c = max(c, COLD * smoothstep(w, -w, abs(d) - .008) * .55 * step(a, plan) * step(.001, plan)); }
  vec2 ax = abs(g.xz); c = max(c, RED * .8 * smoothstep(w, -w, min(ax.x, ax.y) - .004) * step(1.25, max(ax.x, ax.y)) * step(max(ax.x, ax.y), 1.65) * step(min(ax.x, ax.y), .3));
  // nearest concrete
  float t = 1e5; int hit = -1; vec3 hc, hb;
  for (int i = 0; i < N + uNil; i++) { float k = pour(i, p); if (k < .004) continue; vec3 b = B[i]; b.y *= k; vec3 cc = F[i] + vec3(0., b.y, 0.); vec2 h = slab(o, iv, cc, b); if (h.x < h.y && h.x < t) { t = h.x; hit = i; hc = cc; hb = b; } }
  vec3 L = normalize(vec3(-.55, .78, .62)), il = 1. / L;
  if (hit >= 0) {
    vec3 x = o + f * t, l = x - hc, e = hb - abs(l), n; 
    if (e.x < e.y && e.x < e.z) n = vec3(sign(l.x), 0., 0.); else if (e.y < e.z) n = vec3(0., sign(l.y), 0.); else n = vec3(0., 0., sign(l.z));
    float along = abs(n.x) > .5 ? x.z : x.x, dark = 0., open = 0.;
    vec3 y = x + n * .002; for (int i = 0; i < N + uNil; i++) { float k = pour(i, p); if (k < .02) continue; vec3 b = B[i]; b.y *= k; vec2 h = slab(y, il, F[i] + vec3(0., b.y, 0.), b); if (h.x < h.y && h.y > .003 && h.x > -.001) dark = 1.; }
    float tone = .10 + max(dot(n, L), 0.) * .82 * (1. - dark);
    tone += .10 * (vn(x.xz * 3. + x.y * 5.) - .5);
    if (abs(n.y) < .5) {                                                 // board marks, then deep openings
      tone *= 1. - .30 * smoothstep(.006 + w, .006, abs(fract(x.y * 9.) - .5) / 9.);
      vec2 cell = vec2(along * 5.5, (x.y - F[hit].y) * 5.2); vec2 id = floor(cell), fr = fract(cell);
      if (hit > 2 && hit < 7 && hb.y * 2. > .3 && x.y > F[hit].y + .06 && x.y < F[hit].y + B[hit].y * 2. - .06 && fr.x > .24 && fr.y > .28 && fr.y < .86) { open = 1.; tone *= .10 + .25 * step(.84, fr.x); if (h2(id + float(hit) * 3.) > .90) tone = -1.; }
    }
    vec2 s2 = q; float a = sat(tone * 1.05);
    vec3 col = tone < 0. ? RED : COLD * mix(dots(s2, 34., .6, a * .95), a, .52);
    float em = min(mid3(e), .1); col = max(col, COLD * smoothstep(w * 1.2, 0., em) * (.35 + .4 * a));
    float front = pour(hit, p); if (n.y > .5 && front < .97 && hb.y > .01) col = RED * mix(.62, .95, dots(q, 30., .6, .5));    // the wet level
    c = col;
  } else {                                                               // cast shadow on the drawing
    float dark = 0.; for (int i = 0; i < N + uNil; i++) { float k = pour(i, p); if (k < .02) continue; vec3 b = B[i]; b.y *= k; vec2 h = slab(g + vec3(0., .001, 0.), il, F[i] + vec3(0., b.y, 0.), b); if (h.x < h.y && h.y > 0.) dark = 1.; }
    c = mix(c, c * .35 + COLD * .16 * rules(q, 30., .8, .45), dark * field);
  }
  // formwork, seen through and in front
  for (int i = 0; i < N + uNil; i++) {
    float k = up(i, p), m = pour(i, p); if (k < .004) continue; vec3 b = B[i]; b.y *= k; vec3 cc = F[i] * vec3(1., ease((p - .09) / .16) * (1. - ease((p - .86) / .13)), 1.) + vec3(0., b.y, 0.);
    vec2 h = slab(o, iv, cc, b); if (h.x > h.y) continue; float vis = 1. - .92 * m;
    float a = smoothstep(w, -w, mid3(b - abs(o + f * h.x - cc)) - .007) * step(h.x, t + .01), z = smoothstep(w, -w, mid3(b - abs(o + f * h.y - cc)) - .005) * step(h.y, t + .01);
    c = max(c, COLD * max(a * .95, z * .42) * vis);
  }
  vec3 l = letters(q); 
  c = mix(c, COLD * .84, l.r);
  float building = step(.10, p) * step(p, .60), taking = step(.66, p) * step(p, .97);
  c = mix(c, RED, l.b * building); c = mix(c, COLD * .75, l.g * taking);
  return c;
}`,
  letter(p, name) {
    // each word is justified to the full width, like courses in a wall
    const words = name.toUpperCase().split(" ");
    const long = words[words.length - 1];
    p.text(words.slice(0, -1).join(" ") || long, 0.2, 0.55, 0.36, { weight: 900 });
    if (words.length > 1) p.text(long, 0.2, 0.98, 0.33, { weight: 900, width: 3.6 });
    p.upright("組立", 3.58, 1.22, 0.34, { layer: "c", weight: 700 });
    p.upright("解体", 3.58, 1.22, 0.34, { layer: "b", weight: 700 });
  },
};
export default brick;
