import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { PORTRAIT, type Artwork } from "./artworkAssets";

/**
 * Procedural supporting artwork for the magazine (no licensing, no stock):
 *
 *   chrome       an organic chrome sculpture, printed: monochrome halftone
 *                with a crimson core
 *   portraitDots a halftone plate of the portrait (dots only)
 *
 * Not loaded on the live site: the output is baked to
 * public/images/about/{chrome-print,portrait-halftone}.webp (lossless).
 * To regenerate after changing this file or the portrait, run the dev server,
 * open /?bake-artwork, and save the two data-URL images it renders as lossless
 * WebP under those names.
 */

const W = 720;
const H = 960;
const INK = [18, 18, 18];
const PAPER = [233, 230, 223];

const breathe = () =>
  new Promise<void>((r) => ("requestIdleCallback" in window ? requestIdleCallback(() => r(), { timeout: 400 }) : setTimeout(r, 16)));

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function canvas(w = W, h = H) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function grab(src: HTMLCanvasElement) {
  const c = canvas(src.width, src.height);
  c.getContext("2d")!.drawImage(src, 0, 0);
  return c;
}

const pixels = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;

function lumOf(c: HTMLCanvasElement) {
  const d = pixels(c);
  const L = new Float32Array(c.width * c.height);
  for (let i = 0; i < L.length; i++) L[i] = (d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722) / 255;
  return L;
}

const isRed = (r: number, g: number, b: number) => r > 70 && r > g * 1.7 && r > b * 1.5;

/** Printed chrome: fine 45° halftone in ink, crimson kept as a second plate. */
function toChromePrint(lit: HTMLCanvasElement) {
  const d = pixels(lit);
  const c = canvas(lit.width, lit.height);
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  const cell = 4.2, cos = Math.cos(0.785), sin = Math.sin(0.785);
  const rnd = rng(3);
  for (let i = 0; i < c.width * c.height; i++) {
    const px = i % c.width, py = Math.floor(i / c.width);
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
    const red = isRed(R, G, B);
    let t = (R * 0.2126 + G * 0.7152 + B * 0.0722) / 255;
    t = Math.min(1, Math.max(0, (t - 0.5) * 1.35 + 0.55 + (rnd() - 0.5) * 0.12));
    const u = px * cos - py * sin, v = px * sin + py * cos;
    const du = u / cell - Math.round(u / cell), dv = v / cell - Math.round(v / cell);
    const ink = Math.hypot(du, dv) < (1 - (red ? Math.min(t, 0.55) : t)) * 0.72;
    // Unprinted paper is left transparent: the sculpture sits on the page, not in a box.
    if (ink) img.data.set([...(red ? [214, 28, 40] : INK), 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

/** Halftone print plate of the portrait (dots only; no change to the photo). */
async function portraitDots(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = 768, h = 1024;
  const s = canvas(w, h);
  s.getContext("2d")!.drawImage(img, 0, 0, w, h);
  const L = lumOf(s);
  const c = canvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = `rgb(${PAPER.join(",")})`;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = `rgb(${INK.join(",")})`;
  const cell = 8, a = 0.26, cos = Math.cos(a), sin = Math.sin(a);
  for (let v = -h; v < h * 2; v += cell) {
    for (let u = -w; u < w * 2; u += cell) {
      const x = u * cos - v * sin, y = u * sin + v * cos;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const rad = (1 - Math.pow(L[(y | 0) * w + (x | 0)], 0.9)) * cell * 0.62;
      if (rad < 0.4) continue;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c.toDataURL("image/png");
}

function sculpture() {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd6d7da, metalness: 1, roughness: 0.14 });
  [
    new THREE.TorusKnotGeometry(1, 0.17, 260, 28, 2, 3),
    new THREE.TorusKnotGeometry(1.12, 0.09, 220, 18, 3, 2),
    new THREE.TorusKnotGeometry(0.86, 0.06, 200, 14, 1, 4),
  ].forEach((geo, i) => {
    const m = new THREE.Mesh(geo, chrome);
    m.rotation.set(i * 0.9, i * 1.3, 0);
    g.add(m);
  });
  g.add(
    new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color: 0x400008, emissive: 0xff1f2d, emissiveIntensity: 1.6, flatShading: true }),
    ),
  );
  g.rotation.set(0.35, 0.6, 0.1);
  return g;
}

function dispose(scene: THREE.Scene) {
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    }
  });
}

async function generate(portrait: string): Promise<Artwork> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  await breathe();

  // Chrome sculpture on paper, studio reflections.
  const studio = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  studio.environment = env;
  studio.background = new THREE.Color(0xf2f0ea);
  studio.add(sculpture());
  const scam = new THREE.PerspectiveCamera(32, W / H, 0.1, 50);
  scam.position.set(0, 0, 6.2);
  renderer.render(studio, scam);
  const chromeLit = grab(renderer.domElement);
  dispose(studio);
  env.dispose();
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  await breathe();
  const chrome = toChromePrint(chromeLit);
  await breathe();
  await document.fonts.ready;

  return { chrome, portraitDots: await portraitDots(portrait) };
}

let pending: Promise<Artwork> | null = null;

/** Generated once per page; later callers share the same result. */
export function getArtwork(portrait = PORTRAIT) {
  pending ??= generate(portrait);
  return pending;
}
