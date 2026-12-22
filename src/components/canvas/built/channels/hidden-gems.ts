import type { Channel } from "./channel";

/**
 * Channel 5. A survey instrument sweeping unmapped ground. The phosphor
 * remembers the contours for a while; on its second pass the beam finds the
 * places nobody marked.
 */
const hiddenGems: Channel = {
  loop: 12,
  fps: 24,
  hold: 0.92,
  grain: 0.06,
  art: /* glsl */ `
const vec2 C = vec2(2.58, 1.38);
float land(vec2 q){ vec2 p = q * .82 + 11.3; p += .5 * vec2(vn(p * .9 + 4.), vn(p * .9 + 17.)); return vn(p) * .62 + vn(p * 2.03 + 5.) * .27 + vn(p * 4.1 + 9.) * .11; }
const vec2 G[5] = vec2[5](vec2(3.12, .74), vec2(1.62, .92), vec2(3.34, 1.98), vec2(2.12, 1.98), vec2(2.62, .52));
float since(float a, float beam){ return mod(beam - a, TAU) / TAU; }      // 0 just swept, 1 a full turn ago
vec3 art(vec2 q){
  float p = uP, beam = mod(p * 2., 1.) * TAU; q.x += .0012 * sin(q.y * 40. + p * TAU * 6.);
  vec2 v = q - C; float r = length(v), a = atan(v.y, v.x) + 3.14159265, age = since(a, beam);
  float glow = exp(-age * 3.2), disc = smoothstep(1.90, 1.84, r);
  vec3 c = vec3(.010, .012, .015);
  float h = land(q), n = 15.;
  float lv = h * n - p * 4., e = max(fwidth(h) * n, .0001), dl = abs(fract(lv + .5) - .5) / e;
  float major = step(mod(floor(lv + .5), 4.), .5);   // four lines pass in one loop, so every fourth can be heavy
  float ct = smoothstep(1.9, .7, dl), heavy = smoothstep(3.4, 1.8, dl) * major;
  float cr = 0.; vec3 marks = vec3(0.);
  for (int i = 0; i < 5 + uNil; i++) {
    vec2 g = G[i], w = g - C; float ga = atan(w.y, w.x) + 3.14159265, at = ga / TAU * .5, second = at + .5;   // when the beam reaches it
    vec2 d = q - g; float l = length(d);
    float blip = p > at ? exp(-(p - at) * 11.) : 0.;
    float found = smoothstep(second, second + .012, p) * (1. - smoothstep(.955, .995, p));
    float t = sat((p - second) / .10);
    marks += RED * fill(l - .035) * blip;
    marks += RED * (fill(l - mix(.12, .055, t)) + ink(l - .13, .011) + ink(l - .13 - .42 * t, .010) * (1. - t) * step(.001, t)) * found;
    vec2 ad = abs(d); marks += RED * found * ink(min(ad.x, ad.y), .006) * step(.13, max(ad.x, ad.y)) * step(max(ad.x, ad.y), .23);
    cr = max(cr, found * smoothstep(.52, .10, l));
  }
  vec3 tint = mix(COLD, RED, cr);
  c += tint * (ct * .55 + heavy * .55) * (.16 + 1.0 * glow) * mix(.30, 1., disc);
  float tone = sat((h - .42) * 2.2); c += tint * .30 * dots(q, 24., .78, tone * (.12 + .75 * glow)) * disc;
  // instrument
  c += COLD * .34 * (ink(r - .62, .004) + ink(r - 1.24, .004)) + COLD * .75 * ink(r - 1.86, .008);
  c += COLD * .30 * ink(min(abs(v.x), abs(v.y)), .003) * disc;
  c += COLD * disc * (smoothstep(.012, .0, age * r) * step(.02, r) * .9 + .12 * exp(-age * 26.));
  c = max(c, marks);
  vec3 t = letters(q); float foot = smoothstep(1.34, 1.05, q.x - (q.y - 2.1) * .6) * smoothstep(1.62, 1.95, q.y);
  c *= 1. - .92 * foot;
  c = mix(c, vec3(.01), smoothstep(.04, .3, dot(textureLod(uT, q / vec2(4., 3.), 3.6).rgb, vec3(1., 1., span(p, .56, .975, .01)))));
  c = mix(c, COLD * .84, t.r); c = mix(c, COLD * .62, t.g);
  c = mix(c, RED, t.b * span(p, .56, .975, .01));
  return c;
}`,
  letter(p, name) {
    name.toUpperCase().split(" ").forEach((w, i, all) => p.text(w, 0.2, 2.8 - (all.length - 1 - i) * 0.54, 0.44, { weight: 900 }));
    // 35.6 N 139.7 E: ruled along the edge of the sheet
    ["35°41′", "35°40′", "35°39′"].forEach((t, i) => p.text(t, 0.2, 0.36 + i * 0.36, 0.105, { layer: "b", face: "sans", weight: 600 }));
    p.upright("発見", 3.76, 2.22, 0.23, { layer: "c", weight: 700 });
  },
};
export default hiddenGems;
