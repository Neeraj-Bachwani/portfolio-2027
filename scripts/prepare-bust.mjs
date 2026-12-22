/**
 * Converts the raw bust scan (binary STL, ~1M tris) into a web-ready GLB.
 *
 *   node scripts/prepare-bust.mjs "<path to Bearded Man.stl>" [targetTris] [name]
 *   … 140000 bust       what a desktop gets
 *   … 60000 bust-lo     what a phone gets
 *
 * Steps: parse STL -> orient upright, face +Z -> centre + normalise height -> weld ->
 * simplify (meshoptimizer) -> smooth normals -> quantise + meshopt compress.
 * Output: public/models/<name>.glb
 *
 * Source: "Portrait of a Man", marble, ca. 150 BC. Scan by Three D Scans
 * (threedscans.com), free to use without copyright restrictions.
 */
import fs from "node:fs";
import path from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { weld, simplify, quantize, meshopt, dedup, prune } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";

const [, , input, targetArg, name = "bust"] = process.argv;
if (!input) throw new Error("Usage: node scripts/prepare-bust.mjs <file.stl> [targetTris] [name]");
const TARGET_TRIS = Number(targetArg ?? 140_000);
const OUT = path.resolve(`public/models/${name}.glb`);

// ---- 1. Parse binary STL ----
const buf = fs.readFileSync(input);
const triCount = buf.readUInt32LE(80);
if (84 + triCount * 50 !== buf.length) throw new Error("Not a binary STL (size mismatch)");
const pos = new Float32Array(triCount * 9);
for (let i = 0; i < triCount; i++) {
  const o = 84 + i * 50 + 12; // skip facet normal
  for (let k = 0; k < 9; k++) pos[i * 9 + k] = buf.readFloatLE(o + k * 4);
}
console.log(`STL: ${triCount.toLocaleString()} triangles`);

// ---- 2. Orient, centre and normalise height to 2 units ----
// The scan is stored upside down and rolled. Found visually: flip on X, turn
// the face to +Z, then level the head. Applied as Rz * Ry * Rx.
const ORIENT = new THREE.Matrix4()
  .makeRotationZ(-0.32)
  .multiply(new THREE.Matrix4().makeRotationY(-1.35))
  .multiply(new THREE.Matrix4().makeRotationX(Math.PI));
const tmp = new THREE.Vector3();
const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < pos.length; i += 3) {
  tmp.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(ORIENT);
  pos[i] = tmp.x; pos[i + 1] = tmp.y; pos[i + 2] = tmp.z;
  for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], pos[i + a]);
    max[a] = Math.max(max[a], pos[i + a]);
  }
}
const size = max.map((v, a) => v - min[a]);
const scale = 2 / size[1];
const centre = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
for (let i = 0; i < pos.length; i += 3) {
  for (let a = 0; a < 3; a++) pos[i + a] = (pos[i + a] - centre[a]) * scale;
}
console.log(`bbox (source units, oriented): ${size.map((s) => s.toFixed(1)).join(" x ")}`);

// ---- 3. Build glTF document ----
const doc = new Document();
const buffer = doc.createBuffer();
const accessor = doc.createAccessor().setType("VEC3").setArray(pos).setBuffer(buffer);
const material = doc.createMaterial("Chrome").setMetallicFactor(1).setRoughnessFactor(0.1);
const prim = doc.createPrimitive().setAttribute("POSITION", accessor).setMaterial(material);
const mesh = doc.createMesh("Bust").addPrimitive(prim);
const node = doc.createNode("Bust").setMesh(mesh);
doc.createScene("Scene").addChild(node);

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

const log = (label) => (d) => {
  const p = d.getRoot().listMeshes()[0]?.listPrimitives()[0];
  console.log(label, p ? `${(p.getIndices()?.getCount() ?? 0) / 3} tris, ${p.getAttribute("POSITION").getCount()} verts` : "no primitive");
};
await doc.transform(weld(), log("weld:"));
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: TARGET_TRIS / triCount, error: 0.0008 }), log("simplify:"));
// Smooth, area-weighted vertex normals (gltf-transform's normals() is flat-shaded).
{
  const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const P = p.getAttribute("POSITION").getArray();
  const I = p.getIndices().getArray();
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) { N[v] += n[0]; N[v + 1] += n[1]; N[v + 2] += n[2]; }
  }
  for (let v = 0; v < N.length; v += 3) {
    const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1;
    N[v] /= l; N[v + 1] /= l; N[v + 2] /= l;
  }
  p.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(N).setBuffer(buffer));
}
log("normals:")(doc);
await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10 }), log("quantize:"));
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "high" }), log("meshopt:"));

const finalPrim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const finalTris = finalPrim.getIndices().getCount() / 3;
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
});
await io.write(OUT, doc);
console.log(`GLB: ${finalTris.toLocaleString()} triangles, ${(fs.statSync(OUT).size / 1e6).toFixed(2)} MB -> ${OUT}`);
