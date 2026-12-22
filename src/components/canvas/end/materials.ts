import * as THREE from "three";
import { LIGHT, NOISE, VERT } from "../built/materials";

/** Floor of the white room as GLSL sees it. */
const ROOM_H = "34.";
/** Own uniforms: this world lives in another WebGL context than the shrine. */
export const BONE = new THREE.Color().setRGB(0.91, 0.902, 0.882, THREE.SRGBColorSpace);
export const shared = {
  uBone: { value: BONE },
  /** 0 → 1: the market comes out of the dark under the room, brightest things first. */
  uShow: { value: 1 },
  /** How far ahead the room's light is looked up. */
  uReach: { value: 1.2 },
  uTime: { value: 0 },
  uMotion: { value: 1 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uMirror: { value: null as THREE.Texture | null },
  uMirrorOn: { value: 1 },
  /** The market's own light, 1 → 0 at the very end. */
  uLight: { value: 1 },
  /** 0 → 1: the lanterns go out one by one. */
  uOut: { value: 0 },
  uFog: { value: new THREE.Color(0.0075, 0.0021, 0.0017) },
  uFogD: { value: 0.026 },
  /** Half a pixel at one metre: nothing thin gets thinner than this. */
  uPx: { value: 0.001 },
};

/** How much of the white is left at a height: all of it above the floor, none a few metres under it. */
const FADE = /* glsl */ `
float left(float y){ return exp(-pow(max(0., ${ROOM_H} - y) / 3.1, 1.5)); }`;

const FOG = FADE + /* glsl */ `
uniform vec3 uFog, uBone; uniform float uFogD, uLight, uShow, uReach;
vec3 finish(vec3 c, vec3 wp){
  vec3 v = wp - cameraPosition; float d = length(v); c = mix(c, uFog, 1. - exp(-d * uFogD)) * uLight;
  if (uShow < 1.) c = mix(uBone * left(cameraPosition.y + v.y / d * uReach), c, smoothstep(0., 1., clamp(uShow * (1. + .6 * smoothstep(.05, .6, c.r)), 0., 1.)));
  return clamp(c, 0., 60.);
}`;

const base = (uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false, ...extra });
const tex = (t: THREE.Texture) => ({ value: t });

export const baked = (l: THREE.Texture, c: THREE.Texture) =>
  base({ tL: tex(l), tC: tex(c) }, VERT, /* glsl */ `uniform sampler2D tL, tC; varying vec2 vUv; varying vec3 vW; ${LIGHT}${FOG} void main(){
  vec3 c = decode(tL, tC, vUv, 8.); c *= 1. + 1.5 * exp(-dot(c, vec3(.4, .5, .1)) * 60.);
  float up = smoothstep(4., 7., vW.y); c *= mix(1., smoothstep(5.2, 2.9, abs(vW.x)) * smoothstep(26., 15., vW.y) * smoothstep(-1.6, 0., vW.z + .6), up);
  gl_FragColor = vec4(finish(c, vW), 1.);
}`);

export const vertexLit = () =>
  base({}, /* glsl */ `attribute vec4 color; varying vec3 vC, vW; void main(){ vC = color.rgb; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, /* glsl */ `varying vec3 vC, vW; ${LIGHT}${FOG}${NOISE} void main(){ float d = distance(cameraPosition, vW); if (d < 2.6 && h2(gl_FragCoord.xy) > smoothstep(1., 2.6, d)) discard; gl_FragColor = vec4(finish(vlight(vC), vW), 1.); }`);

/** Signs, curtains and paper notices: picture × baked light, moved by the draught of the lane. */
export const sign = (atlas: THREE.Texture) =>
  base(
    { tP: tex(atlas) },
    /* glsl */ `attribute vec4 color; attribute vec2 uv1; uniform float uTime, uMotion; varying vec2 vUv; varying vec3 vC, vW;
void main(){
  vUv = uv; vC = color.rgb; vec4 w = modelMatrix * vec4(position, 1.);
  float h = uv1.x, p = uv1.y * 6.283, t = uTime * uMotion;
  float gust = .4 + .6 * smoothstep(-.4, 1., sin(t * .19 + w.x * .5) * sin(t * .071 + 1.3));
  float fold = sin(w.x * 7. + t * 1.1 + p) * .5 + sin(w.x * 13. - t * 1.7) * .25;
  w.z += (sin(t * .83 + p) + .4 * sin(t * 1.9 + p * 2.3 + h * 4.) + fold) * gust * uMotion * h * h * .13;
  w.x += (sin(t * .61 + p * 1.7) + .3 * sin(t * 2.3 + p)) * gust * uMotion * h * h * .035;
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `uniform sampler2D tP; varying vec2 vUv; varying vec3 vC, vW; ${LIGHT}${FOG} void main(){ vec3 p = pow(texture2D(tP, vUv).rgb, vec3(2.2)); gl_FragColor = vec4(finish(vlight(vC) * (p * 1.1 + .008), vW), 1.); }`,
  );

/** The lane after rain. */
export const floor = (l: THREE.Texture, c: THREE.Texture, r: THREE.Texture) =>
  base(
    { tL: tex(l), tC: tex(c), tR: tex(r) },
    VERT,
    /* glsl */ `uniform sampler2D tL, tC, tR, uMirror; uniform vec2 uRes; uniform float uMirrorOn, uTime, uMotion; varying vec2 vUv; varying vec3 vW; ${LIGHT}${FOG}${NOISE}
void main(){
  vec3 col = decode(tL, tC, vUv, .08);
  float r = texture2D(tR, vUv).r, d = distance(cameraPosition, vW);
  vec3 V = normalize(cameraPosition - vW);
  float F = .035 + .965 * pow(1. - clamp(V.y, 0., 1.), 5.), dry = smoothstep(.10, .80, r);
  float t = uTime * uMotion;
  vec2 n = vec2(vn(vW.xz * 7. + t * .35) - .5, vn(vW.xz * 7. + 17. - t * .3) - .5);
  vec2 g = vec2(vn(vW.xz * 60.) - .5, vn(vW.xz * 60. + 9.) - .5);
  vec2 suv = gl_FragCoord.xy / uRes + (n * mix(.0035, .010, dry) + g * dry * .012) / (1. + d * .12);
  float lod = mix(.3, 5., dry), s = .006 + .035 * dry;
  vec3 m = textureLod(uMirror, suv, lod).rgb * .5 + textureLod(uMirror, suv + vec2(0., s), lod + .7).rgb * .28 + textureLod(uMirror, suv - vec2(0., s), lod + .7).rgb * .22;
  col += min(m, vec3(5.)) * F * mix(1.7, 1.25, dry) * uMirrorOn;
  gl_FragColor = vec4(finish(col, vW), 1.);
}`,
  );

/** Instanced paper lanterns: body, caps and string in one geometry, each hanging from its own nail. */
export const lantern = (atlas: THREE.Texture, ivory: boolean) =>
  base(
    { tP: tex(atlas) },
    /* glsl */ `attribute vec3 iPos; attribute vec4 iSet; attribute float aPart; uniform float uTime, uMotion, uOut; varying vec2 vUv; varying vec3 vW, vN; varying float vPart, vGlow;
void main(){
  float s = iSet.x, cord = iSet.y, turn = iSet.z, ph = iSet.w, t = uTime * uMotion;
  vec3 p = position; if (aPart > 1.5) p.y = mix(.0, 1., p.y) * (cord / s - .2) + .2;
  p *= s;
  float ct = cos(turn + .25 * uMotion * sin(t * (.21 + .13 * fract(ph * 7.)) + ph * 40.)), st = sin(turn + .25 * uMotion * sin(t * (.21 + .13 * fract(ph * 7.)) + ph * 40.));
  p.xz = mat2(ct, -st, st, ct) * p.xz; vec3 n = normal; n.xz = mat2(ct, -st, st, ct) * n.xz;
  float f = 1.05 + .7 * fract(ph * 13.), gust = .5 + .5 * sin(t * .17 + ph * 9.);
  float a = (.035 * sin(t * f + ph * 30.) + .018 * sin(t * f * 1.73 + ph * 11.)) * (.4 + gust) * uMotion, b = .03 * sin(t * f * .87 + ph * 17.) * (.4 + gust) * uMotion;
  p.y -= cord; p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy; p.zy = mat2(cos(b), sin(b), -sin(b), cos(b)) * p.zy; p.y += cord;
  vec4 w = vec4(iPos + p, 1.); vW = w.xyz; vN = n; vUv = uv; vPart = aPart;
  float fl = 1. + uMotion * (.035 * sin(t * 9. + ph * 80.) + .05 * sin(t * 2.7 + ph * 50.) * sin(t * 6.1 + ph * 20.));
  if (fract(ph * 5.3) > .86) fl *= 1. - .55 * uMotion * step(.93, fract(sin(floor(t * 14.) * 12.9 + ph) * 43758.5)) * step(.6, sin(t * .5 + ph * 8.));
  vGlow = fl * (1. - smoothstep(ph * .8, ph * .8 + .05, uOut));
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `uniform sampler2D tP; varying vec2 vUv; varying vec3 vW, vN; varying float vPart, vGlow; ${FOG}${NOISE}
void main(){
  vec3 V = normalize(cameraPosition - vW); float ndv = abs(dot(normalize(vN), V));
  vec3 lamp = ${ivory ? "vec3(1., .56, .24)" : "vec3(1., .045, .018)"};
  vec3 c = lamp * .004 + vec3(.0012);
  if (vPart < .5) {
    float ink = pow(texture2D(tP, vec2(fract(vUv.x + .25), 1. - vUv.y)).${ivory ? "g" : "r"}, 2.2);
    float hot = pow(max(0., 1. - abs(vUv.y - .42)), 3.);
    float paper = .72 + .5 * vn(vUv * vec2(40., 26.)) * vn(vUv * vec2(9., 70.));
    float rib = .84 + .16 * smoothstep(0., .5, abs(fract(vUv.y * 30.) - .5) * 2.);
    vec3 body = lamp * (.06 + .94 * ink) * hot * paper * rib * mix(.62, 1.12, ndv) * ${ivory ? "2.6" : "4.4"};
    c = body * (.012 + vGlow);
    c += vec3(.9, .45, .22) * pow(ndv, 7.) * hot * ink * vGlow * ${ivory ? ".9" : ".75"}; // the bulb behind the paper
  } else c += lamp * .02 * vGlow * step(vPart, 1.5);
  gl_FragColor = vec4(finish(c, vW), 1.);
}`,
  );

/** A coiled cable along moving control points. Every ring of the tube is placed on the GPU. */
export const CORD_N = 32;
export function cord(turnsPerMetre: number) {
  return base(
    {
      uP: { value: Array.from({ length: CORD_N }, () => new THREE.Vector4()) },
      uR: { value: 0.0085 },
      uT: { value: 0.0027 },
      uTurns: { value: turnsPerMetre },
      uAmb: { value: new THREE.Color(1, 1, 1) },
      uKey: { value: new THREE.Color(1, 1, 1) },
      uKeyDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
      uMist: { value: new THREE.Color(1, 1, 1) },
      uMistD: { value: 0 },
      /** Height above which the cord is lost in the dark. */
      uGone: { value: 1e3 },
    },
    /* glsl */ `attribute vec2 aTA; uniform vec4 uP[${CORD_N}]; uniform float uR, uT, uTurns, uPx; varying vec3 vN, vW; varying float vThin;
vec4 cr(float t){ float x = clamp(t, 0., .99999) * float(${CORD_N - 1}); int i = int(x); float f = x - float(i);
  vec4 a = uP[max(i - 1, 0)], b = uP[i], c = uP[i + 1], d = uP[min(i + 2, ${CORD_N - 1})];
  vec4 m0 = (c - a) * .5, m1 = (d - b) * .5; float f2 = f * f, f3 = f2 * f;
  return (2.*f3 - 3.*f2 + 1.) * b + (f3 - 2.*f2 + f) * m0 + (3.*f2 - 2.*f3) * c + (f3 - f2) * m1; }
vec3 coil(float t, out vec3 T, out vec4 c){
  c = cr(t); vec3 q = cr(t + .0015).xyz - cr(t - .0015).xyz; T = normalize(q + vec3(1e-6, 2e-6, 0.));
  vec3 u = normalize(cross(T, vec3(.13, .21, .97))), v = cross(T, u); float a = c.w * uTurns * 6.28318;
  float e = min(1., min(t, 1. - t) * 60.);
  return c.xyz + uR * e * (u * cos(a) + v * sin(a)); }
void main(){
  vec3 T, T2; vec4 c, c2; vec3 p = coil(aTA.x, T, c), q = coil(aTA.x + .00012, T2, c2);
  vec3 t = normalize(q - p + T * 1e-6), o = normalize(p - c.xyz + cross(t, vec3(.3, .9, .1)) * 1e-5), b = normalize(cross(t, o)); o = cross(b, t);
  vN = o * cos(aTA.y) + b * sin(aTA.y);
  float d = distance(cameraPosition, p), r = max(uT, d * uPx); vThin = uT / r;
  vW = p + vN * r; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`,
    /* glsl */ `uniform vec3 uAmb, uKey, uKeyDir, uMist; uniform float uMistD, uLight, uGone; varying vec3 vN, vW; varying float vThin;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), Hv = normalize(uKeyDir + V);
  float k = max(0., dot(N, uKeyDir)), s = pow(clamp(dot(N, Hv), 1e-4, 1.), 60.);
  vec3 c = vec3(.42, .006, .008) * (uAmb * (.55 + .45 * N.y) + uKey * k) + uKey * s * .35 + uAmb * .035 * pow(clamp(1. - abs(dot(N, V)), 0., 1.), 4.);
  float f = 1. - exp(-pow(distance(cameraPosition, vW) * uMistD, 2.));
  c = mix(c, uMist, f) * mix(.6, 1., vThin) * (1. - smoothstep(uGone - 7., uGone, vW.y)); gl_FragColor = vec4(c.r >= 0. ? clamp(c, 0., 20.) : vec3(0.), 1.);
}`,
  );
}

/** Paper white, up to the line where it stops. */
export const roomFloor = (map: THREE.Texture, ped: THREE.Vector3, brink: number) =>
  base(
    { tM: tex(map), uPed: { value: ped }, uBrink: { value: brink } },
    VERT,
    /* glsl */ `uniform sampler2D tM; uniform vec3 uPed, uBone; uniform float uBrink; varying vec3 vW;
void main(){
  if (vW.z < uBrink) discard;
  if (!gl_FrontFacing) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  vec2 q = vW.xz - uPed.xz; vec2 uv = vec2((q.x + 4.) / 12., (7. + q.y) / 12.);
  vec2 e = min(uv, 1. - uv); float in_ = smoothstep(0., .06, min(e.x, e.y));
  vec3 m = mix(vec3(1.), pow(texture2D(tM, clamp(uv, 0., 1.)).rgb, vec3(2.2)), in_);
  float u = (q.x - .26) / 6.5, c0 = .02 + .38 * sin(u * 5.2) * min(1., u * 5.) - .9 * u * u * u; // the shadow of the line cord: same curve as EndWorld.wire()
  float cs = exp(-pow((q.y - c0 - .012) / .024, 2.)) * smoothstep(-.01, .02, u) * .42;
  float far = distance(cameraPosition.xz, vW.xz), r = length(q);
  vec3 c = uBone * (1. + .055 * exp(-r * r * .06)) * mix(vec3(.050, .045, .046), vec3(1.), m.r * (1. - cs));
  c = mix(c, uBone, 1. - exp(-pow(far * .055, 2.4)));
  gl_FragColor = vec4(c, 1.);
}`,
  );

/** The wall under the brink: cast in lifts, like concrete, and going out with depth. */
export const roomWall = () =>
  base({ uPedX: { value: 0 } }, VERT, /* glsl */ `uniform vec3 uBone; uniform float uPedX; varying vec3 vW; ${NOISE}${FADE}
void main(){
  float d = ${ROOM_H} - vW.y, x = vW.x - uPedX;
  float w = max(fwidth(d), .0016), wx = max(fwidth(x), .0016);
  float seam = 1. - smoothstep(0., w * 1.4 + .003, abs(fract(d / .9 + .5) - .5) * .9);
  float joint = 1. - smoothstep(0., wx * 1.4 + .003, abs(fract((x + .9) / 1.8) - .5) * 1.8);
  vec2 g = vec2(fract((x + .9) / .9) - .5, fract(d / .9) - .5) * .9;
  float tie = 1. - smoothstep(.014, .014 + max(w, wx) * 1.5, length(g));
  float near = exp(-d * .35);
  float plaster = .94 + .06 * vn(vW.xy * 3.1) + .035 * vn(vW.xy * 41.);
  vec3 c = uBone * .70 * plaster * (1. - (.22 * seam + .16 * joint + .5 * tie) * near) * left(vW.y);
  c *= 1. - .35 * exp(-max(0., abs(x) - .18) * 9.); // the pillar keeps some light off it
  c += uBone * .25 * exp(-d * 90.);
  gl_FragColor = vec4(c, 1.);
}`, { side: THREE.FrontSide });

/** What the pedestal turns out to be the top of. */
export const pillar = () =>
  base({}, `varying vec3 vN; ${VERT.replace("void main(){", "void main(){ vN = normal;")}`, /* glsl */ `uniform vec3 uBone; varying vec3 vW, vN; ${NOISE}${FADE}
void main(){ vec3 V = normalize(cameraPosition - vW); float l = left(vW.y);
  float g = .9 + .2 * vn(vW.xy * 90.) * vn(vW.yz * 13.);
  gl_FragColor = vec4((vec3(.0125, .0122, .0121) * g + uBone * .16 * pow(clamp(1. - abs(dot(normalize(vN), V)), 0., 1.), 4.)) * l, 1.); }`, { side: THREE.FrontSide });

/** Light without a source. It has a floor: lower down there is less of it, and then none. */
export const roomSky = () =>
  base({}, VERT, /* glsl */ `uniform vec3 uBone; uniform float uReach; varying vec3 vW; ${FADE}${NOISE}
void main(){ vec3 d = normalize(vW - cameraPosition); float l = left(cameraPosition.y + d.y * uReach); l += (h2(gl_FragCoord.xy) - .5) * .006 * step(.002, l) * step(l, .998); gl_FragColor = vec4(uBone * max(0., l), 1.); }`, { side: THREE.BackSide, depthWrite: false });

export const pedestal = (top: THREE.Texture) =>
  base(
    { tM: tex(top), uPhone: { value: 1 } },
    /* glsl */ `varying vec3 vW, vN, vP; void main(){ vP = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    /* glsl */ `uniform sampler2D tM; uniform float uPhone; uniform vec3 uBone; varying vec3 vW, vN, vP; ${NOISE}
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float h = vP.y + .475;
  float g = .9 + .2 * vn(vP.xy * 90. + vP.z * 70.) * vn(vP.zy * 13.);
  float side = N.x < -.5 ? 1.35 : N.x > .5 ? .55 : 1.;
  vec3 c = vec3(.0125, .0122, .0121) * side * g * (.75 + .5 * exp(-h * 3.5));
  c += uBone * .05 * exp(-h * 7.) * .35;
  if (N.y > .5) { float s = mix(1., pow(texture2D(tM, vec2(vP.x / .36 + .5, vP.z / .36 + .5)).r, 2.2), uPhone); c = vec3(.040, .0395, .039) * g * mix(.16, 1., s); }
  c += uBone * .14 * pow(clamp(1. - abs(dot(N, V)), 0., 1.), 5.);
  vec2 q = abs(vP.xz) - .18; float edge = max(smoothstep(-.0035, 0., q.x) * smoothstep(-.0035, 0., q.y), smoothstep(.4715, .475, vP.y) * step(N.y, .5)); c += vec3(.05) * edge;
  c = mix(c, uBone, 1. - exp(-pow(distance(cameraPosition, vW) * .038, 2.4)));
  gl_FragColor = vec4(c, 1.);
}`,
  );

const sprite = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}) => base(uniforms, vertexShader, fragmentShader, { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });

export const halo = () =>
  sprite(
    /* glsl */ `attribute vec3 iPos; attribute vec4 iCol; attribute float iPh; uniform float uOut, uShow; varying vec2 vUv; varying vec3 vC;
void main(){ vUv = uv * 2. - 1.; vec4 v = viewMatrix * vec4(iPos, 1.); float d = -v.z; vC = iCol.rgb * uShow * smoothstep(.5, 2.6, d) * exp(-d * .03) * (1. - smoothstep(iPh * .8, iPh * .8 + .05, uOut)); v.xy += (uv - .5) * iCol.a; gl_Position = projectionMatrix * v; }`,
    /* glsl */ `uniform float uLight; varying vec2 vUv; varying vec3 vC; void main(){ float g = pow(max(0., 1. - length(vUv)), 2.6); gl_FragColor = vec4(vC * g * uLight, 1.); }`,
  );

/** Breath of the tea, breath of the drains. */
export const steam = () =>
  sprite(
    /* glsl */ `attribute vec3 iPos; attribute vec4 iSet; attribute vec3 iTint; varying vec2 vUv; varying vec4 vS; varying vec3 vT;
void main(){ vUv = uv; vS = iSet; vT = iTint; vec3 r = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0])); vec3 p = iPos + r * (uv.x - .5) * iSet.x + vec3(0., uv.y * iSet.y, 0.); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    /* glsl */ `uniform float uTime, uMotion, uLight; varying vec2 vUv; varying vec4 vS; varying vec3 vT; ${NOISE}
void main(){
  float t = uTime * uMotion * vS.z + vS.w * 30.; vec2 q = vec2((vUv.x - .5) * vS.x, vUv.y * vS.y) / vS.x;
  q.x += (vn(vec2(q.y * 2.2 - t, vS.w * 9.)) - .5) * .5 * vUv.y;
  float w = mix(.06, .42, pow(clamp(vUv.y, 0., 1.), .7)), b = smoothstep(w, 0., abs(q.x));
  float n = vn(q * vec2(5., 2.6) - vec2(0., t * 1.6)) * .65 + vn(q * vec2(11., 5.) - vec2(t * .3, t * 2.3)) * .35;
  float a = b * smoothstep(.34, .85, n) * smoothstep(0., .1, vUv.y) * pow(clamp(1. - vUv.y, 0., 1.), 1.3);
  gl_FragColor = vec4(vT * a * uLight, 1.);
}`,
  );

export const dust = () =>
  sprite(
    /* glsl */ `attribute float aS; uniform float uTime, uSize, uMotion, uShow; varying float vA; const float B = 8.;
void main(){
  vec3 p = position * B; float t = uTime * uMotion;
  p += vec3(.05 * t * (aS - .3) + .3 * sin(t * .13 + aS * 40.), -.03 * t * (.4 + aS), .04 * t * (.5 - aS));
  p = mod(p - cameraPosition + B * .5, B) - B * .5 + cameraPosition;
  vec4 v = viewMatrix * vec4(p, 1.); float d = -v.z;
  vA = smoothstep(.35, 1.1, d) * smoothstep(B * .5, B * .25, d) * (.3 + .7 * aS) * step(.03, p.y) * step(p.y, 33.5) * uShow;
  gl_Position = projectionMatrix * v; gl_PointSize = uSize * (.5 + aS * 1.4) / d;
}`,
    /* glsl */ `uniform vec3 uTint; uniform float uLight; varying float vA; void main(){ float a = smoothstep(1., .1, length(gl_PointCoord - .5) * 2.) * vA; if (a < .004) discard; gl_FragColor = vec4(uTint * a * uLight, 1.); }`,
    { uSize: { value: 1 }, uTint: { value: new THREE.Color(0.3, 0.08, 0.04) } },
  );
