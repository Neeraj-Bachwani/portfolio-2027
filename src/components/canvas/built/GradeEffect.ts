import { Effect, BlendFunction } from "postprocessing";
import { Uniform } from "three";

/**
 * The film print of the approved renders (scripts/shrine_core.py, grade()):
 * exposure, slight dye crosstalk, filmic toe, lifted base, grain, vignette.
 */
export class GradeEffect extends Effect {
  constructor() {
    super(
      "BuiltGrade",
      /* glsl */ `
uniform float uWhite, uDark, uGrain, uSeed;
float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void mainImage(const in vec4 src, const in vec2 uv, out vec4 dst){
  vec3 a = clamp(src.rgb * 1.2746, 0., 60.);
  float L = dot(a, vec3(.3, .55, .15)); a = max(vec3(0.), L + (a - L) * 1.05);
  a += a.gbr * .012 + a.brg * .012;
  vec2 q = (uv - .5) * vec2(1.25, 1.1); a *= 1. - .5 * clamp(dot(q, q) * 1.9, 0., 1.);
  a *= 1. - uDark;
  vec3 t = pow(a, vec3(1.12)) * .72;
  vec3 f = clamp(t * (2.51 * t + .03) / (t * (2.43 * t + .59) + .14), 0., 1.);
  f = pow(f, vec3(1. / 2.2));
  vec2 px = floor(uv * resolution) + uSeed * 61.; float n = gh(px) + gh(px + 19.7) - 1.; float l = dot(f, vec3(.333));
  f += n * uGrain * (.35 + 1.2 * sqrt(clamp(l * (1. - l), 0., 1.))) + vec3(.010, .009, .013) * (1. - uDark);
  f = mix(f, vec3(.910, .902, .882), uWhite);
  dst = sRGBToLinear(vec4(clamp(f, 0., 1.), 1.));
}`,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, Uniform>([
          ["uWhite", new Uniform(0)],
          ["uDark", new Uniform(1)],
          ["uGrain", new Uniform(0.02)],
          ["uSeed", new Uniform(0)],
        ]),
      },
    );
  }

  set(v: { white: number; dark: number; seed: number }) {
    this.uniforms.get("uWhite")!.value = v.white;
    this.uniforms.get("uDark")!.value = v.dark;
    this.uniforms.get("uSeed")!.value = v.seed;
  }
}
