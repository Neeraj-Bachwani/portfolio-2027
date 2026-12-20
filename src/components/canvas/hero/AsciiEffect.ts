import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import * as THREE from "three";

/**
 * Full-screen chrome -> ASCII transition (one GPU pass, cost independent of
 * scene complexity, no CPU readback).
 *
 * The screen is cut into cells. Each cell samples the rendered scene at its
 * centre, picks a glyph from a density ramp by luminance, and tints it with
 * the cell's own hue (so the crimson band stays crimson as glyphs).
 *
 *   uFront     0 -> 1  top-down front: cells above it become glyphs; cells at
 *                      the front flicker through random glyphs in red
 *   uDissolve  0 -> 1  glyph cells drop out in random order
 *   uFade      0 -> 1  plain fade to the background (reduced motion / safety)
 *
 * Glyphs come from a small atlas drawn at runtime in the site's Doto face.
 */

const RAMP = " .:-=+*#%@";

const fragment = /* glsl */ `
  uniform sampler2D uGlyphs;
  uniform float uCount;
  uniform float uCell;
  uniform float uFront;
  uniform float uDissolve;
  uniform float uFade;
  uniform float uTime;
  uniform vec3 uBg;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    if (uFront <= 0.0 && uFade <= 0.0) { outputColor = inputColor; return; }
    vec3 col = inputColor.rgb;

    if (uFront > 0.0) {
      vec2 px = uv * resolution;
      vec2 cell = floor(px / uCell);
      vec2 cuv = (cell + 0.5) * uCell / resolution;
      float n = hash(cell);
      // Ragged top-down front (uv.y is bottom-up).
      float k = (1.0 - cuv.y) + (n - 0.5) * 0.12;
      float edge = uFront * 1.3 - 0.15;

      if (k < edge) {
        vec3 c = texture2D(inputBuffer, cuv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float level = clamp(pow(lum * 1.6, 0.75), 0.0, 1.0);
        float g = floor(level * (uCount - 1.0) + 0.5);

        // Front: a band of fast-flickering red glyphs (sparse over empty space).
        bool atFront = edge - k < 0.07 && (lum > 0.01 || n < 0.22);
        if (atFront) g = 1.0 + floor(hash(cell + floor(uTime * 24.0)) * (uCount - 1.0));

        // Dissolve: cells drop out in random order.
        float drop = step(hash(cell * 1.73 + 3.1), uDissolve * 1.1 - 0.05);

        vec2 local = fract(px / uCell);
        float m = texture2D(uGlyphs, vec2((g + local.x) / uCount, local.y)).r;

        vec3 hue = c / max(max(c.r, max(c.g, c.b)), 1e-4);
        vec3 glyph = hue * clamp(lum * 2.2 + 0.18, 0.0, 1.6);
        if (atFront) glyph = mix(glyph, vec3(1.0, 0.07, 0.1) * 1.4, 0.75);

        col = mix(uBg, glyph, m * (1.0 - drop));
      }
    }

    outputColor = vec4(mix(col, uBg, uFade), inputColor.a);
  }
`;

/** A glyph-ramp atlas texture in the site's Doto face (redrawn once fonts load). */
export function createGlyphTexture() {
  const canvas = document.createElement("canvas");
  drawGlyphs(canvas);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  document.fonts?.ready.then(() => {
    drawGlyphs(canvas);
    texture.needsUpdate = true;
  });
  return { texture, count: RAMP.length };
}

function drawGlyphs(canvas: HTMLCanvasElement) {
  const size = 64;
  canvas.width = size * RAMP.length;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-mono") || "monospace";
  ctx.font = `800 ${size * 0.9}px ${family}`;
  for (let i = 0; i < RAMP.length; i++) ctx.fillText(RAMP[i], size * (i + 0.5), size * 0.54);
}

export class AsciiEffect extends Effect {
  private glyphs: THREE.CanvasTexture;

  constructor() {
    const canvas = document.createElement("canvas");
    drawGlyphs(canvas);
    const glyphs = new THREE.CanvasTexture(canvas);
    glyphs.minFilter = THREE.LinearFilter;
    glyphs.generateMipmaps = false;

    super("AsciiEffect", fragment, {
      blendFunction: BlendFunction.SRC,
      // Samples the scene at other UVs, so it needs its own pass.
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([
        ["uGlyphs", new THREE.Uniform(glyphs)],
        ["uCount", new THREE.Uniform(RAMP.length)],
        ["uCell", new THREE.Uniform(10)],
        ["uFront", new THREE.Uniform(0)],
        ["uDissolve", new THREE.Uniform(0)],
        ["uFade", new THREE.Uniform(0)],
        ["uTime", new THREE.Uniform(0)],
        ["uBg", new THREE.Uniform(new THREE.Color("#050505"))],
      ]),
    });
    this.glyphs = glyphs;

    // Redraw once the Doto face is ready (the first draw may use a fallback).
    document.fonts?.ready.then(() => {
      drawGlyphs(canvas);
      glyphs.needsUpdate = true;
    });
  }

  set(values: { cell: number; front: number; dissolve: number; fade: number; time: number }) {
    const u = this.uniforms;
    u.get("uCell")!.value = values.cell;
    u.get("uFront")!.value = values.front;
    u.get("uDissolve")!.value = values.dissolve;
    u.get("uFade")!.value = values.fade;
    u.get("uTime")!.value = values.time;
  }

  dispose() {
    this.glyphs.dispose();
    super.dispose();
  }
}
