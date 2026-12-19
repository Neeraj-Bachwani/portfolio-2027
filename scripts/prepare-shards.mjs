/**
 * Cuts the web bust (public/models/bust.glb) into large, thick chrome plates
 * for the DE_CONSTRUCT transition.
 *
 *   node scripts/prepare-shards.mjs [cells]
 *
 * - The outer surface keeps the exact positions + normals of bust.glb, so the
 *   shard mesh renders identically to the bust until it breaks (seamless swap).
 * - Triangles are grouped into Voronoi cells (warped, so cuts are irregular,
 *   not planar). Each cell gets an inner (offset) surface and side walls, so
 *   the pieces read as solid plates rather than paper-thin shells.
 * - Extra attribute _SHARD (vec3): x = cell id, y = side (0 outer, 1 inner,
 *   2 wall), z = seam field (outer/inner: distance-like value to the nearest
 *   cut, used to light the seams; wall: 0 at the outer edge, 1 at the inner).
 *
 * Output: public/models/bust-shards.glb
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dequantize, quantize, meshopt } from "@gltf-transform/functions";
import { Document } from "@gltf-transform/core";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const CELLS = Number(process.argv[2] ?? 14);
const THICK = 0.045; // plate thickness (model units; bust height = 2)
const IN = path.resolve("public/models/bust.glb");
const OUT = path.resolve("public/models/bust-shards.glb");

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

// ---- 1. Read the bust exactly as the site renders it ----
const src = await io.read(IN);
await src.transform(dequantize());
const prim = src.getRoot().listMeshes()[0].listPrimitives()[0];
const P = prim.getAttribute("POSITION").getArray();
const N = prim.getAttribute("NORMAL").getArray();
const I = prim.getIndices().getArray();
const vCount = P.length / 3;
console.log(`bust: ${I.length / 3} tris, ${vCount} verts`);

// ---- 2. Deterministic noise + warp (cuts wander instead of being planar) ----
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const vnoise = (x, y, z) => {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const fx = f(x - xi), fy = f(y - yi), fz = f(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const h = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy),
    l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy),
    fz,
  );
};
const W = new Float32Array(P.length);
for (let i = 0; i < P.length; i += 3) {
  const x = P[i], y = P[i + 1], z = P[i + 2];
  const s = 2.4, a = 0.11;
  W[i] = x + (vnoise(x * s, y * s, z * s) - 0.5) * a * 2;
  W[i + 1] = y + (vnoise(x * s + 17, y * s, z * s) - 0.5) * a * 2;
  W[i + 2] = z + (vnoise(x * s, y * s + 31, z * s) - 0.5) * a * 2;
}

// ---- 3. Seeds: farthest-point sampling on the warped surface ----
// Vertical distances count a little less, so plates come out slightly tall.
const dist2 = (ax, ay, az, bx, by, bz) => (ax - bx) ** 2 + ((ay - by) * 0.8) ** 2 + (az - bz) ** 2;
const seeds = [];
{
  let first = Math.floor(rand() * vCount);
  seeds.push([W[first * 3], W[first * 3 + 1], W[first * 3 + 2]]);
  const best = new Float32Array(vCount).fill(Infinity);
  while (seeds.length < CELLS) {
    const [sx, sy, sz] = seeds[seeds.length - 1];
    let far = 0, farI = 0;
    for (let v = 0; v < vCount; v++) {
      const d = dist2(W[v * 3], W[v * 3 + 1], W[v * 3 + 2], sx, sy, sz);
      if (d < best[v]) best[v] = d;
      if (best[v] > far) { far = best[v]; farI = v; }
    }
    seeds.push([W[farI * 3], W[farI * 3 + 1], W[farI * 3 + 2]]);
  }
}
const nearest2 = (x, y, z) => {
  let d1 = Infinity, d2 = Infinity, c = 0;
  for (let s = 0; s < seeds.length; s++) {
    const d = Math.sqrt(dist2(x, y, z, ...seeds[s]));
    if (d < d1) { d2 = d1; d1 = d; c = s; } else if (d < d2) d2 = d;
  }
  return { c, edge: d2 - d1 };
};

// Per-vertex seam field, per-triangle cell.
const seam = new Float32Array(vCount);
for (let v = 0; v < vCount; v++) seam[v] = nearest2(W[v * 3], W[v * 3 + 1], W[v * 3 + 2]).edge;
const triCell = new Uint16Array(I.length / 3);
for (let t = 0; t < I.length / 3; t++) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  triCell[t] = nearest2((W[a] + W[b] + W[c]) / 3, (W[a + 1] + W[b + 1] + W[c + 1]) / 3, (W[a + 2] + W[b + 2] + W[c + 2]) / 3).c;
}

// ---- 4. Build plates: outer copy, inner offset (flipped), side walls ----
const pos = [], nor = [], shard = [], idx = [];
const push = (x, y, z, nx, ny, nz, c, side, s) => {
  pos.push(x, y, z); nor.push(nx, ny, nz); shard.push(c, side, s);
  return pos.length / 3 - 1;
};
let walls = 0;
for (let c = 0; c < CELLS; c++) {
  const outer = new Map(), inner = new Map();
  const getOuter = (v) => {
    if (!outer.has(v)) outer.set(v, push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2], c, 0, seam[v]));
    return outer.get(v);
  };
  const innerPos = (v) => [P[v * 3] - N[v * 3] * THICK, P[v * 3 + 1] - N[v * 3 + 1] * THICK, P[v * 3 + 2] - N[v * 3 + 2] * THICK];
  const getInner = (v) => {
    if (!inner.has(v)) inner.set(v, push(...innerPos(v), -N[v * 3], -N[v * 3 + 1], -N[v * 3 + 2], c, 1, seam[v]));
    return inner.get(v);
  };
  const edges = new Map(); // "a,b" directed edge -> count of the undirected edge
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  const directed = [];
  for (let t = 0; t < triCell.length; t++) {
    if (triCell[t] !== c) continue;
    const a = I[t * 3], b = I[t * 3 + 1], d = I[t * 3 + 2];
    idx.push(getOuter(a), getOuter(b), getOuter(d));
    idx.push(getInner(a), getInner(d), getInner(b)); // flipped winding
    for (const [u, w] of [[a, b], [b, d], [d, a]]) {
      edges.set(key(u, w), (edges.get(key(u, w)) ?? 0) + 1);
      directed.push([u, w]);
    }
  }
  // Boundary edges of the cell (incl. open edges of the scan) get a wall quad.
  for (const [a, b] of directed) {
    if (edges.get(key(a, b)) !== 1) continue;
    const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]];
    const ia = innerPos(a), ib = innerPos(b);
    // Flat outward normal: (a - b) x (ia - b).
    const e1 = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]];
    const e2 = [ia[0] - pb[0], ia[1] - pb[1], ia[2] - pb[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((x) => x / l);
    const vb = push(...pb, ...n, c, 2, 0), va = push(...pa, ...n, c, 2, 0);
    const via = push(...ia, ...n, c, 2, 1), vib = push(...ib, ...n, c, 2, 1);
    idx.push(vb, va, via, vb, via, vib);
    walls++;
  }
}
console.log(`cells: ${CELLS}, wall quads: ${walls}, verts: ${pos.length / 3}, tris: ${idx.length / 3}`);

// ---- 5. Write GLB (positions/normals quantised like bust.glb; _SHARD stays float) ----
const doc = new Document();
const buffer = doc.createBuffer();
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
const p2 = doc
  .createPrimitive()
  .setAttribute("POSITION", acc("VEC3", new Float32Array(pos)))
  .setAttribute("NORMAL", acc("VEC3", new Float32Array(nor)))
  .setAttribute("_SHARD", acc("VEC3", new Float32Array(shard)))
  .setIndices(acc("SCALAR", new Uint32Array(idx)))
  .setMaterial(doc.createMaterial("Chrome").setMetallicFactor(1).setRoughnessFactor(0.1));
doc.createScene("Scene").addChild(doc.createNode("Shards").setMesh(doc.createMesh("Shards").addPrimitive(p2)));
await doc.transform(
  quantize({ pattern: /^(POSITION|NORMAL)$/, quantizePosition: 14, quantizeNormal: 10 }),
  meshopt({ encoder: MeshoptEncoder, level: "high" }),
);
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
await io.write(OUT, doc);
console.log(`GLB: ${(fs.statSync(OUT).size / 1e6).toFixed(2)} MB -> ${OUT}`);
