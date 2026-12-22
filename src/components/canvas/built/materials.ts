import * as THREE from "three";

/** Uniforms every surface shares (one object, so one write updates them all). */
export const shared = {
  uTime: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uMirror: { value: null as THREE.Texture | null },
  uMirrorOn: { value: 0 },
  /** 0 → 1: the televisions of the cairn warm up as the visitor arrives. */
  uPower: { value: 0 },
  uHover: { value: [0, 0, 0, 0, 0] },
  uAnyHover: { value: 0 },
  uMotion: { value: 1 },
  /** 0 → 1 while the camera leans in to one screen: the room steps back into the dark. */
  uLean: { value: 0 },
  /** 1 → 0 just after a channel change. */
  uTune: { value: 0 },
};

export const LIGHT = /* glsl */ `
vec3 decode(sampler2D l, sampler2D c, vec2 uv, float range){
  float y = pow(texture2D(l, uv).r, 2.6) * range;
  return y * pow(texture2D(c, uv).rgb, vec3(2.2));
}
// multisampling can extrapolate a varying just below zero, where pow() is NaN
vec3 vlight(vec3 c){ return pow(max(c, 0.), vec3(2.6)) * 8.; }`;

const FOG = /* glsl */ `
uniform vec3 uFog; uniform float uFogD; uniform float uReveal; uniform float uLean;
vec3 finish(vec3 c, vec3 wp){
  float d = distance(wp, cameraPosition);
  float f = 1. - exp(-d * uFogD);
  return clamp(mix(c, uFog, f) * uReveal * (1. - .62 * uLean), 0., 60.);
}`;

export const NOISE = /* glsl */ `
float h1(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }`;

export type ZoneFog = { uFog: { value: THREE.Color }; uFogD: { value: number }; uReveal: { value: number } };

const base = (fog: ZoneFog, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ uniforms: { ...shared, ...fog, ...uniforms }, vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false, ...extra });

export const VERT = /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Everything solid: Cycles light, read from the atlas. */
export function bakedMaterial(fog: ZoneFog, l: THREE.Texture, c: THREE.Texture, screen?: THREE.Texture, gain = 1) {
  return base(
    fog,
    { tL: { value: l }, tC: { value: c }, tS: { value: screen ?? null } },
    VERT,
    /* glsl */ `
uniform sampler2D tL, tC; varying vec2 vUv; varying vec3 vW;
${screen ? "uniform sampler2D tS; uniform float uPower, uTime, uMotion;" : ""}
${LIGHT}${FOG}
void main(){
  vec3 c = decode(tL, tC, vUv, ${(8 * gain).toFixed(2)});
  ${screen ? `// the share of light that comes from the televisions rises, and breathes, with them
  vec3 s = pow(texture2D(tS, vUv).r, 2.6) * 2. * vec3(.92, .98, 1.);
  float hum = 1. + uMotion * (.05 * sin(uTime * 7.3) * sin(uTime * 2.1) + .03 * sin(uTime * 23.));
  c = max(c - s * (1. - uPower * hum), c * .12);` : ""}
  gl_FragColor = vec4(finish(c, vW), 1.);
}`,
  );
}

/** Cables, ropes, lattices: lit per vertex. */
export function vertexLitMaterial(fog: ZoneFog) {
  return base(
    fog,
    {},
    /* glsl */ `attribute vec4 color; varying vec3 vC; varying vec3 vW; void main(){ vC = color.rgb; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    /* glsl */ `varying vec3 vC, vW; ${LIGHT}${FOG} void main(){ gl_FragColor = vec4(finish(vlight(vC), vW), 1.); }`,
  );
}

/** Prints, shide and film strips: picture × baked light, moved by a slow draught. */
export function printMaterial(fog: ZoneFog, atlas: THREE.Texture, tint = new THREE.Color(1, 1, 1)) {
  return base(
    fog,
    { tP: { value: atlas }, uTint: { value: tint } },
    /* glsl */ `
attribute vec4 color; attribute vec2 uv1; uniform float uTime, uMotion; varying vec2 vUv; varying vec3 vC, vW;
void main(){
  vUv = uv; vC = color.rgb; vec4 w = modelMatrix * vec4(position, 1.);
  float h = uv1.x, p = uv1.y * 6.283;                       // distance below the peg, phase
  float gust = .55 + .45 * sin(uTime * .23 + w.x * .35 + w.z * .22);
  float a = (sin(uTime * .9 + p) + .45 * sin(uTime * 2.1 + p * 2.3 + h * 5.)) * gust * uMotion;
  w.x += a * h * h * .085 + a * h * .010; w.z += (sin(uTime * .7 + p * 1.7) + .4 * sin(uTime * 1.9 + h * 6. + p)) * gust * uMotion * h * h * .10;
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
uniform sampler2D tP; uniform vec3 uTint; varying vec2 vUv; varying vec3 vC, vW; ${LIGHT}${FOG}
void main(){
  float p = pow(texture2D(tP, vUv).r, 2.2);
  vec3 c = vlight(vC) * uTint * (p * 1.12 + .012);
  gl_FragColor = vec4(finish(c, vW), 1.);
}`,
  );
}

/** The wet floor: baked diffuse light plus a live, roughness-blurred reflection. */
export function floorMaterial(fog: ZoneFog, l: THREE.Texture, c: THREE.Texture, rough: THREE.Texture, live: boolean) {
  return base(
    fog,
    { tL: { value: l }, tC: { value: c }, tR: { value: rough } },
    VERT,
    /* glsl */ `
uniform sampler2D tL, tC, tR, uMirror; uniform vec2 uRes; uniform float uMirrorOn, uTime; varying vec2 vUv; varying vec3 vW;
${LIGHT}${FOG}${NOISE}
void main(){
  vec3 col = decode(tL, tC, vUv, 1.);
  ${live ? `
  float r = texture2D(tR, vUv).r;
  vec3 V = normalize(cameraPosition - vW);
  float d = distance(cameraPosition, vW);
  float F = .035 + .965 * pow(1. - clamp(V.y, 0., 1.), 5.);
  float dry = smoothstep(.04, .62, r);
  vec2 n = vec2(vn(vW.xz * 9.) - .5, vn(vW.xz * 9. + 17.) - .5);
  vec2 suv = gl_FragCoord.xy / uRes + n * mix(.002, .016, dry) / (1. + d * .15);
  float lod = mix(.4, 5.2, dry);
  vec3 m = textureLod(uMirror, suv, lod).rgb * .5 + textureLod(uMirror, suv + vec2(0., .006 + .03 * dry), lod + .7).rgb * .3 + textureLod(uMirror, suv - vec2(0., .006 + .03 * dry), lod + .7).rgb * .2;
  col += min(m, vec3(6.)) * F * mix(1.1, .55, dry) * uMirrorOn;` : ""}
  gl_FragColor = vec4(finish(col, vW), 1.);
}`,
  );
}

/** Translucent paper wall of the hall. */
export const paperMaterial = (fog: ZoneFog, l: THREE.Texture, c: THREE.Texture) =>
  base(fog, { tL: { value: l }, tC: { value: c } }, VERT, /* glsl */ `uniform sampler2D tL, tC; varying vec2 vUv; varying vec3 vW; ${LIGHT}${FOG} void main(){ gl_FragColor = vec4(finish(decode(tL, tC, vUv, 8.), vW), 1.); }`);

/** One shader for every live television. */
export function tubeMaterial(fog: ZoneFog, screens: THREE.Texture, projects: THREE.Texture, cairn: boolean) {
  return base(
    fog,
    { tS: { value: screens }, tP: { value: projects } },
    /* glsl */ `
attribute vec2 uv1, uv2; uniform float uHover[5]; varying vec2 vUv; varying vec3 vW, vN; flat varying float vPic, vSeed, vPrim, vE, vHov;
void main(){ vUv = uv; vPic = floor(uv1.x * 64.); vSeed = uv1.y; vPrim = floor(uv2.x * 8. + .5) - 1.; vE = uv2.y * 8.;
  vHov = 0.; for (int i = 0; i < 5; i++) if (int(vPrim) == i) vHov = uHover[i];
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    /* glsl */ `
uniform sampler2D tS, tP; uniform float uTime, uPower, uMotion, uAnyHover, uTune;
varying vec2 vUv; varying vec3 vW, vN; flat varying float vPic, vSeed, vPrim, vE, vHov;
${FOG}${NOISE}
vec3 pic(vec2 uv){
  uv = clamp(uv, .004, .996);
  vec2 dx = dFdx(vUv), dy = dFdy(vUv), g = vec2(3., 2.); // the undisturbed gradient: glitches never sample a blurred level
  vec3 a = textureGrad(tP, (vec2(mod(vPrim, 3.), floor(vPrim / 3.)) + uv) / g, dx / g, dy / g).rgb;
  vec3 b = textureGrad(tS, (vec2(mod(vPic, 5.), floor(vPic / 5.)) + uv) / 5., dx / 5., dy / 5.).rgb;
  return vPrim > -.5 ? a : b;
}
void main(){
  float s = vSeed, t = uTime * uMotion, prim = step(-.5, vPrim), hov = vHov;
  vec2 uv = vUv;
  // reception: a slow roll of hum, and now and then one line block slips. Projects hold still.
  float calm = mix(1., .22, prim) * (1. - hov);
  float slot = floor(t * (.16 + .1 * s) + s * 40.), ph = fract(t * (.16 + .1 * s) + s * 40.);
  float hit = step(.72, h1(slot + s * 9.)) * smoothstep(0., .01, ph) * smoothstep(.05, .03, ph);
  float band = smoothstep(.16, .0, abs(uv.y - h1(slot * 1.7 + s)));
  uv.x += calm * (hit * band * .07 * sin(uv.y * 90.) + .0016 * sin(uv.y * 34. + t * 3. + s * 50.));
  if (vPic == 18. && prim < .5) uv = fract(uv * vec2(.9, .8) + vec2(h1(floor(t * 18.) + s), h1(floor(t * 18.) * 1.3 + s)));
  if (vPic == 23. && prim < .5) uv.y = fract(uv.y - t * (.05 + .05 * s));
  // changing channel: the watched set loses its hold for a moment. The programme itself is untouched.
  float lost = uTune * hov * prim, tick = floor(uTime * 24.);
  uv.x += lost * .34 * (h1(floor(uv.y * 46.) + tick * 3.1) - .5) * step(.25, h1(floor(uv.y * 9.) + tick));
  uv.y = mix(uv.y, fract(uv.y + lost * .3), step(.001, lost));
  float ca = mix(.0022, .0008, prim) + hit * band * .006 * calm;
  vec3 c = vec3(pic(uv + vec2(ca, 0.)).r, pic(uv).g, pic(uv - vec2(ca, 0.)).b);
  c = pow(c, vec3(2.2));
  c = mix(c, vec3(.55, .6, .64) * pow(h1(dot(floor(vUv * vec2(300., 220.)), vec2(1., 57.)) + tick * 7.7), 3.), lost * .7);
  // scan lines dissolve before they can alias
  float n = 240., fw = fwidth(vUv.y) * n;
  c *= mix(1., .80 + .40 * smoothstep(.15, .75, abs(fract(vUv.y * n) - .5) * 2.), 1. - smoothstep(.25, .6, fw));
  float hum = fract(vUv.y * .8 + t * .11 + s);
  c *= 1. + .10 * smoothstep(.0, .25, hum) * smoothstep(.5, .25, hum) * calm;
  float fl = 1. + uMotion * mix(1., .4, prim) * (.035 * sin(uTime * 37. + s * 60.) + .05 * (h1(floor(uTime * 11.) + s * 77.) - .5));
  vec2 q = vUv - .5; float edge = 1. - dot(q, q) * .75;
  float e = vE * mix(.70, .64, prim); // programmes carry real greys, so they are driven softer
  ${cairn ? `float on = smoothstep(s * .55, s * .55 + .22, uPower);
  float flash = smoothstep(.0, .35, on) * smoothstep(1., .45, on);
  float open = mix(.012, .75, smoothstep(.12, .62, on));
  c = mix(vec3(.9, .97, 1.) * .5 * smoothstep(open, open * .4, abs(q.y)), c, smoothstep(.4, .95, on));
  e *= on * (1. + flash * .8) * mix(1., mix(.42, 1.28, hov), uAnyHover * mix(.6, 1., prim)) * mix(1., mix(mix(.10, .035, prim), 1.25, hov), uLean);` : ""}
  vec3 col = c * e * fl * edge;
  // glass: red room on the curve, plus the grey of the phosphor
  vec3 V = normalize(cameraPosition - vW); float fr = pow(clamp(1. - abs(dot(normalize(vN), V)), 0., 1.), 3.);
  col += vec3(.010, .011, .012) + vec3(.16, .018, .009) * fr;
  gl_FragColor = vec4(finish(col, vW), 1.);
}`,
  );
}

/** Soft additive glow in the haze around a lamp. */
export function haloMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: /* glsl */ `attribute vec3 iPos; attribute vec4 iCol; varying vec2 vUv; varying vec4 vC;
void main(){ vUv = uv * 2. - 1.; vec4 v = viewMatrix * vec4(iPos, 1.); vC = iCol; float d = -v.z; vC.rgb *= smoothstep(.5, 2.4, d) * exp(-d * .035); v.xy += (uv - .5) * iCol.a; gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec4 vC; void main(){ float r = length(vUv); float g = pow(max(0., 1. - r), 2.6); gl_FragColor = vec4(vC.rgb * g, 1.); }`,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
}

/** Weather behind a room: a soft disc of light in fog. Used for the sky and the white beyond the gate. */
export function skyMaterial(fog: ZoneFog, core: THREE.Color, rim: THREE.Color, sharp: number) {
  return base(
    fog,
    { uCore: { value: core }, uRim: { value: rim } },
    VERT,
    /* glsl */ `uniform vec3 uCore, uRim; varying vec2 vUv; varying vec3 vW; ${FOG}${NOISE}
void main(){ vec2 q = (vUv - vec2(.5, .42)) * vec2(1.15, 1.); float r = length(q) * 2.; float g = exp(-r * r * ${sharp.toFixed(1)}); g += (vn(vUv * 6.) - .5) * .06 * g; gl_FragColor = vec4(mix(uRim, uCore, g) * uReveal, 1.); }`,
    { depthWrite: false },
  );
}

/** Dust and lint drifting through the beam of the visitor's eye. */
export function dustMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uTint: { value: new THREE.Color(1, 0.3, 0.2) }, uSize: { value: 1 }, uBox: { value: 7 } },
    vertexShader: /* glsl */ `attribute float aS; uniform float uTime, uSize, uBox, uMotion; varying float vA;
void main(){
  vec3 p = position * uBox; float t = uTime * uMotion;
  p += vec3(.05 * t * (aS - .3) + .3 * sin(t * .13 + aS * 40.), -.022 * t * (.4 + aS), .04 * t * (.5 - aS));
  p = mod(p - cameraPosition + uBox * .5, uBox) - uBox * .5 + cameraPosition;
  vec4 v = viewMatrix * vec4(p, 1.); float d = -v.z;
  vA = smoothstep(.35, 1.1, d) * smoothstep(uBox * .5, uBox * .25, d) * (.35 + .65 * sin(t * (.4 + aS) + aS * 90.) * .5 + .3) * step(.03, p.y);
  gl_Position = projectionMatrix * v; gl_PointSize = uSize * (.5 + aS * 1.4) / d;
}`,
    fragmentShader: /* glsl */ `uniform vec3 uTint; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .1, r) * vA; if (a < .004) discard; gl_FragColor = vec4(uTint * a, 1.); }`,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
}
