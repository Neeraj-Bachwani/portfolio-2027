import { Effect, BlendFunction } from "postprocessing";
import { Uniform } from "three";

/**
 * Two film stocks. The white room is printed straight, so its paper white is
 * exactly the page's; the market uses the shrine's print (built/GradeEffect).
 * Long jumps blank to white upstairs and to black downstairs.
 */
export class EndGrade extends Effect {
  constructor() {
    super(
      "EndGrade",
      /* glsl */ `
uniform float uRoom, uDark, uGrain, uSeed;
float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void mainImage(const in vec4 src, const in vec2 uv, out vec4 dst){
  vec3 s = clamp(src.rgb, 0., 60.);
  vec3 a = s * 1.42;
  float L = dot(a, vec3(.3, .55, .15)); a = max(vec3(0.), L + (a - L) * 1.04);
  a += a.gbr * .012 + a.brg * .012;
  vec2 q = (uv - .5) * vec2(1.25, 1.1); a *= 1. - .42 * clamp(dot(q, q) * 1.9, 0., 1.);
  a *= 1. - uDark;
  vec3 t = pow(a, vec3(1.10)) * .74;
  vec3 f = clamp(t * (2.51 * t + .03) / (t * (2.43 * t + .59) + .14), 0., 1.);
  f = pow(f, vec3(1. / 2.2)) + vec3(.010, .009, .013) * (1. - uDark);
  float hi = max(s.r, max(s.g, s.b)), sat = (hi - min(s.r, min(s.g, s.b))) / (hi + .001), Lr = dot(s, vec3(.3, .55, .15));
  s = max(vec3(0.), Lr + (s - Lr) * (1. + .30 * smoothstep(.25, .9, sat))) * mix(1., .93, smoothstep(.3, .9, sat)); // deeper lacquer, untouched paper
  vec3 r = mix(s, .82 + .18 * (1. - exp(-(s - .82) / .18)), step(.82, s));
  r = mix(1.055 * pow(max(r, 0.), vec3(1. / 2.4)) - .055, 12.92 * r, step(r, vec3(.0031308)));
  r = mix(r, vec3(.910, .902, .882), uDark);
  f = mix(f, r, uRoom);
  vec2 px = floor(uv * resolution) + uSeed * 61.; float n = gh(px) + gh(px + 19.7) - 1.; float l = dot(f, vec3(.333));
  f += n * uGrain * (.35 * (1. - uRoom) + 1.2 * sqrt(clamp(l * (1. - l), 0., 1.))) * (1. - uDark);
  dst = sRGBToLinear(vec4(clamp(f, 0., 1.), 1.));
}`,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, Uniform>([
          ["uRoom", new Uniform(1)],
          ["uDark", new Uniform(1)],
          ["uGrain", new Uniform(0.02)],
          ["uSeed", new Uniform(0)],
        ]),
      },
    );
  }
  set(v: { room: number; dark: number; seed: number; grain: number }) {
    this.uniforms.get("uRoom")!.value = v.room;
    this.uniforms.get("uDark")!.value = v.dark;
    this.uniforms.get("uSeed")!.value = v.seed;
    this.uniforms.get("uGrain")!.value = v.grain;
  }
}
