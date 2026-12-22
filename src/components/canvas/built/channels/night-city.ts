import type { Channel } from "./channel";

/**
 * Channel 2. A low-resolution night: 192 x 144 dots, ten pictures a second.
 * A red moon behind the towers, a train in each direction, rain when the
 * weather report says so.
 */
const nightCity: Channel = {
  loop: 16,
  fps: 10,
  hold: 0.3,
  grain: 0.03,
  art: /* glsl */ `
float bayer(vec2 g){ vec2 a = mod(g, 2.), b = mod(floor(g / 2.), 2.); float x = a.x * 2. + a.y * 3. - 4. * a.x * a.y, y = b.x * 2. + b.y * 3. - 4. * b.x * b.y; return (x * 4. + y + .5) / 16.; }
float lit(vec2 id, float p, float rate){ float r = h2(id * 1.31 + 5.); float k = 1. + floor(h2(id + 40.) * 2.); return step(1. - rate, r) * step(-.72, sin(TAU * (p * k + h2(id + 9.)))); }
// a row of buildings: rgb, and 1 where there is a wall
vec4 row(vec2 g, float wide, float base, float tall, float seed, float rate, float tone, float p){
  float n = floor(g.x / wide), r = h1(n + seed), x = g.x - n * wide, y = g.y;
  float top = floor(base - tall * (.25 + .75 * r * r));
  float notch = step(.55, h1(n * 3.1 + seed)); top += notch * step(wide * .6, x) * 5.;
  float mast = step(.7, h1(n * 5.3 + seed)) * step(abs(x - floor(wide * .4)), .5) * step(top - 8., y);
  float wall = max(step(top, y), mast); if (wall < .5) return vec4(0.);
  vec2 w = vec2(x - 1., y - top - 2.), id = floor(w / vec2(3., 4.)), f = mod(w, vec2(3., 4.));
  float win = step(0., w.y) * step(0., w.x) * step(x, wide - 2.) * step(f.x, 1.5) * step(f.y, 1.5) * (1. - mast);
  float on = lit(id + vec2(n * 7., seed), p, rate);
  vec3 c = vec3(tone) * COLD * (x < 1. ? 1.9 : 1.);
  vec3 lamp = h2(id + n + seed) > .93 ? RED : COLD * (.55 + .4 * h2(id + n));
  return vec4(mix(c, lamp, win * on), 1.);
}
vec3 city(vec2 g, float p){
  // sky, dithered
  float tone = .02 + .17 * smoothstep(0., 100., g.y); vec3 c = COLD * floor(tone * 7. + bayer(g)) / 7. * .42;
  float st = step(.9965, h2(g + 3.)) * step(g.y, 60.); c += COLD * st * step(-.2, sin(TAU * (p * 3. + h2(g))));
  // moon
  vec2 m = g - vec2(137., 50.); float d = length(m);
  float cr = vn(m * .16 + 20.) * .75 + vn(m * .4) * .25;
  if (d < 33.) c = RED * (floor((.62 + .5 * cr - .25 * smoothstep(8., 33., length(m + vec2(9., 9.)))) * 5. + bayer(g)) / 5.) * step(d, 32.5);
  else c += RED * .30 * step(bayer(g), exp(-(d - 33.) * .10) * .75);
  // two banks of cloud
  for (int i = 0; i < 2; i++) { float fi = float(i); float x = g.x + (fi < .5 ? 1. : -1.) * floor(p * 192.); float n = vn(vec2(mod(x, 192.) * .0417, fi * 9.)) ; float x2 = mod(x, 192.); n = mix(n, vn(vec2((x2 - 192.) * .0417, fi * 9.)), smoothstep(150., 192., x2)); float y = 58. - fi * 22., th = floor(n * 15. - 4.); if (abs(g.y - y - floor(n * 4.)) < th * .5) c = mix(c, vec3(.05, .05, .065), step(bayer(g), .9)); }
  vec4 b = row(g + vec2(3., 0.), 9., 118., 74., 11., .16, .085, p); c = mix(c, b.rgb * .8, b.a);
  // broadcasting tower
  float ty = g.y - 46., tw = 1. + 13. * pow(sat(ty / 72.), 2.), tx = abs(g.x - 88.);
  if (ty > 0. && tx < tw + .5) { float lat = step(tw - 1.5, tx) + step(mod(ty + tx * 1.5, 9.), 1.) + step(mod(ty, 24.), 1.5); c = mix(c, lat > 0. ? RED * .72 : c * .5, 1.); }
  if (abs(g.x - 88.) < 1. && ty > -9. && ty <= 0.) c = COLD * .55;
  if (abs(g.x - 88.) < 1.5 && abs(ty + 9.) < 1.5) c = mix(c, vec3(1., .35, .38), step(.5, fract(p * 8.)));
  b = row(g + vec2(8., 0.), 17., 118., abs(g.x - 88.) < 20. ? 24. : 52., 31., .34, .04, p); c = mix(c, b.rgb, b.a);
  return c;
}
vec3 art(vec2 q){
  float p = uP; vec2 g = floor(q * 48.);           // 192 x 144
  vec2 s = g; float below = step(118., g.y);
  if (below > .5) { s.y = 235. - g.y * 1. ; s.x += floor(sin(g.y * 1.7 + floor(p * 40.) * TAU / 5.) * (1. + (g.y - 118.) * .12) + .5); }  // canal
  vec3 c = city(s, p);
  // elevated line
  float t1 = 232. - (p - .06) * 1050., t2 = -190. + (p - .56) * 1050.;
  float x = s.x - (p < .5 ? t1 : t2), car = mod(x, 37.);
  if (s.y > 95. && s.y < 106. && x > 0. && x < 184. && car < 35.) {
    float w = step(97., s.y) * step(s.y, 101.) * step(mod(car, 6.), 4.) * step(1., car);
    c = mix(COLD * .30, COLD * 1., w); if (s.y > 102.5 && s.y < 104.) c = RED * .9;
    if (w > .5 && h2(floor(vec2(x / 6., 1.))) > .45 && s.y > 98. && mod(car, 6.) < 3.) c = COLD * .35;
  } else if (s.y >= 106. && s.y < 110.) c = COLD * (s.y < 107. ? .42 : .10);
  else if (s.y >= 110. && s.y < 118. && mod(s.x + 6., 38.) < 5.) c = COLD * .09;
  else if (s.y >= 110. && s.y < 118.) c *= .55;
  if (abs(s.y - 90. - floor(3. * pow(abs(fract((s.x + 10.) / 76.) - .5) * 2., 2.) * -1. + 3.)) < .5) c = COLD * .16;
  if (mod(s.x + 10., 76.) < 1.5 && s.y > 84. && s.y < 106.) c = COLD * .16;
  if (below > .5) { float k = (g.y - 118.) / 26.; c = c * (.50 - .30 * k) * (mod(g.y, 2.) < 1. ? 1. : .55); if (g.y < 119.) c = COLD * .18; }
  // rain with the report
  float wet = span(p, .40, .94, .05), col = h1(g.x * 1.7 + floor(g.y / 144.)), fall = mod(g.y - floor(p * 160.) * (6. + floor(col * 3.) * 3.) + col * 144., 48.);
  if (below < .5) c += COLD * .30 * step(.80, col) * step(fall, 5.) * wet;
  // lettering on the same dots
  vec2 qq = (g + .5) / 48.; vec3 t = letters(qq);
  float title = step(.5, t.r), sh = step(.5, letters(qq - vec2(1., 1.) / 48.).r);
  c = mix(c, vec3(.01), max(sh, title)); c = mix(c, COLD * .84, title);
  vec2 q2 = (floor(q * 96.) + .5) / 96.; vec3 u = letters(q2);          // the report is set twice as fine
  float rep = span(p, .42, .92, .01), typed = step(q2.x, .2 + (p - .42) * 40.);
  if (q2.y > 2.44 && rep > .5) { if (q2.x < 2.42) c *= mix(1., .18, step(q2.x, .2 + (p - .42) * 40.)); c = mix(c, mix(COLD, RED, step(1.52, q2.x)), step(.42, u.g) * typed); }
  return c;
}`,
  letter(p, name) {
    const words = name.toUpperCase().split(" ");
    words.forEach((w, i) => p.text(w, 0.17, 0.76 + i * 0.66, 0.54, { weight: 900, tracking: 0.02 }));
    p.text("東京", 0.2, 2.8, 0.23, { layer: "b", face: "jp", weight: 700 });
    p.text("08°C", 0.8, 2.8, 0.2, { layer: "b", face: "sans", weight: 700 });
    p.text("雨", 1.6, 2.8, 0.23, { layer: "b", face: "jp", weight: 700 });
    p.text("80%", 1.92, 2.8, 0.2, { layer: "b", face: "sans", weight: 700 });
  },
};
export default nightCity;
