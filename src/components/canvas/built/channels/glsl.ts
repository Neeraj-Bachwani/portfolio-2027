/** Shared by every programme. Colours are display values; the tube shader linearises them. */
export const HEAD = /* glsl */ `
uniform float uP, uF, uPx;   // position in the loop 0..1, picture number, size of one pixel
uniform int uNil;            // always 0. Written into loop bounds, it stops drivers unrolling them (seconds of compile time)
uniform sampler2D uT;        // lettering: three layers
varying vec2 vUv;
const vec3 RED = vec3(1., .10, .16), COLD = vec3(.86, .93, 1.);
const float TAU = 6.2831853;
float sat(float x){ return clamp(x, 0., 1.); }
float h1(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float fill(float d){ return smoothstep(uPx, -uPx, d); }
float ink(float d, float w){ return smoothstep(uPx, -uPx, abs(d) - w); }
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float seg(vec2 p, vec2 a, vec2 b){ vec2 e = b - a, v = p - a; return length(v - e * clamp(dot(v, e) / dot(e, e), 0., 1.)); }
float span(float x, float a, float b, float s){ return smoothstep(a, a + s, x) * (1. - smoothstep(b - s, b, x)); }
float ease(float x){ x = sat(x); return x * x * (3. - 2. * x); }
vec3 letters(vec2 q){ return texture2D(uT, q / vec2(4., 3.)).rgb; }
/** Printed dots: v is the tone, n the dots per unit. */
float dots(vec2 q, float n, float a, float v){ vec2 g = fract(rot(a) * q * n) - .5; float r = sqrt(sat(v)) * .74, w = uPx * n; return smoothstep(r + w, r - w, length(g)) * step(.012, v); }
/** Engraved lines. */
float rules(vec2 q, float n, float a, float v){ float g = abs(fract((rot(a) * q).y * n) - .5) * 2., w = uPx * n * 2.; return smoothstep(v + w, v - w, g) * step(.012, v); }
`;

export const TAIL = /* glsl */ `
uniform float uGrain;
void main(){
  vec3 c = art(vUv * vec2(4., 3.));
  float g = h2(floor(vUv * vec2(512., 384.)) + mod(uF, 61.) * 17.3) - .5;
  float l = clamp(dot(c, vec3(.333)), 0., 1.);
  c += g * uGrain * (.35 + 1.3 * sqrt(l * (1. - l)));
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;
