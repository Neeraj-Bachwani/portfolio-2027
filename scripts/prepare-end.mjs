/**
 * Web assets for THE_OTHER_END // 04 from the Blender bakes in ../the-other-end-lab/web.
 *
 *   node scripts/prepare-end.mjs [geo|tex|all]
 *
 * S (street and shop) and V (the well of roofs): one GLB each, light as AVIF pairs
 * (luma at full size, chroma at a quarter), the same scheme as prepare-built.mjs.
 * Plus the telephone, one atlas of shop signs, the lantern lettering and the white room's shadows.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, quantize, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const LAB = path.resolve("../the-other-end-lab");
const WEB = `${LAB}/web`;
const MODELS = "public/models/end";
const TEX = "public/textures/end";
const what = process.argv[2] ?? "all";
const SIGNS = ["noren1", "noren2", "board", "denwa", "open", "back", "take", "plate", "strip1", "strip2", "strip3", "strip4", "post1", "kanamono", "kissa", "kusuri", "shashin", "kashihon", "tokei", "kasa", "kagi", "shichi", "kori", "yu"];
const GRID = [6, 4];

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);

async function geometry(z, ratios) {
  const phone = z === "phone";
  const info = phone ? null : JSON.parse(fs.readFileSync(`${WEB}/${z}.json`, "utf8"));
  for (const tier of ["", "-lo"]) {
    const doc = await io.read(`${WEB}/${z}_raw.glb`);
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const name = phone ? node.getName() : node.getName().split("_")[0];
      node.setName(name);
      mesh.setName(name);
      for (const p of mesh.listPrimitives()) {
        if (!phone) p.setAttribute("NORMAL", null);
        if (phone) p.setAttribute("TEXCOORD_0", null);
        if (name === "tex") p.setAttribute("COLOR_0", null);
        if (name === "sign") {
          const uv = p.getAttribute("TEXCOORD_0");
          const a = uv.getArray();
          const id = p.getAttribute("TEXCOORD_2").getArray();
          const sway = p.getAttribute("TEXCOORD_1").getArray();
          for (let i = 0; i < a.length; i += 2) {
            const n = info.signs[Math.floor(id[i] * 64)].replace("sg_", "");
            const cell = SIGNS.indexOf(n);
            if (cell < 0) throw new Error(`sign ${n}`);
            a[i] = ((cell % GRID[0]) + 0.004 + 0.992 * a[i]) / GRID[0];
            a[i + 1] = (Math.floor(cell / GRID[0]) + 0.004 + 0.992 * a[i + 1]) / GRID[1];
            sway[i + 1] = 1 - sway[i + 1]; // glTF flips v
            if (sway[i] < 0.001) sway[i] = 0;
          }
          uv.setArray(a);
          p.getAttribute("TEXCOORD_1").setArray(sway);
          p.setAttribute("TEXCOORD_2", null);
        }
      }
    }
    const before = tris(doc);
    await doc.transform(weld(), dedup(), prune({ keepAttributes: true }));
    const [r, e] = ratios[tier ? 1 : 0];
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: r, error: e, lockBorder: false }));
    const q = { quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 10, quantizeColor: 8 };
    await doc.transform(quantize({ ...q, quantizationVolume: "mesh" }), meshopt({ encoder: MeshoptEncoder, level: "high", ...q }));
    const out = `${MODELS}/${z}${tier}.glb`;
    await io.write(out, doc);
    console.log(z + tier, before, "->", tris(doc), "tris", (fs.statSync(out).size / 1024).toFixed(0), "KB");
  }
}

const both = async (make, w, h, name, q, grey) => {
  for (const [t, k] of [["", 1], ["-lo", 0.5]]) {
    let im = make().resize(Math.round(w * k), Math.round(h * k), { kernel: "lanczos3", fit: "fill" });
    if (grey) im = im.greyscale().toColourspace("b-w");
    await im.avif({ quality: q, effort: 5, chromaSubsampling: "4:4:4" }).toFile(`${TEX}/${name}${t}.avif`);
  }
};
async function light() {
  await Promise.all(["S_tex_l", "S_tex_c", "S_floor_l", "S_floor_c", "S_rough", "V_tex_l", "V_tex_c", "room_floor", "room_top"].map(async (n) => {
    const f = `${WEB}/${n}.png`;
    const { width, height } = await sharp(f).metadata();
    const colour = n.endsWith("_c") || n.startsWith("room");
    await both(() => sharp(f).removeAlpha(), width, height, n, n === "S_rough" ? 50 : n.startsWith("room") ? 80 : colour ? 66 : 74, !colour);
  }));
}
async function pictures() {
  const S = 512;
  const cells = await Promise.all(SIGNS.map(async (s, i) => ({ input: await sharp(`${LAB}/signs/${s}.png`).resize(S, S, { fit: "fill" }).png().toBuffer(), left: (i % GRID[0]) * S, top: Math.floor(i / GRID[0]) * S })));
  const sheet = await sharp({ create: { width: GRID[0] * S, height: GRID[1] * S, channels: 3, background: "#111" } }).composite(cells).png().toBuffer();
  await both(() => sharp(sheet), GRID[0] * S, GRID[1] * S, "signs", 62);
  const [r, g] = await Promise.all(["lanR", "lanI"].map((n) => sharp(`${LAB}/signs/${n}.png`).greyscale().toColourspace("b-w").raw().toBuffer()));
  const px = Buffer.alloc(1024 * 512 * 3);
  for (let i = 0; i < 1024 * 512; i++) [px[i * 3], px[i * 3 + 1]] = [r[i], g[i]];
  await both(() => sharp(px, { raw: { width: 1024, height: 512, channels: 3 } }), 1024, 512, "lanterns", 70);
}
fs.mkdirSync(MODELS, { recursive: true });
fs.mkdirSync(TEX, { recursive: true });
if (what !== "tex") await Promise.all([geometry("S", [[0.6, 0.00015], [0.32, 0.0008]]), geometry("V", [[0.5, 0.00025], [0.26, 0.001]]), geometry("phone", [[0.95, 0.0002], [0.45, 0.001]])]);
if (what !== "geo") await Promise.all([light(), pictures()]);
const all = [MODELS, TEX].flatMap((d) => fs.readdirSync(d).map((f) => [f, fs.statSync(`${d}/${f}`).size]));
const sum = (lo) => (all.filter(([f]) => f.includes("-lo.") === lo).reduce((n, [, s]) => n + s, 0) / 1048576).toFixed(2);
console.log("desktop", sum(false), "MB  mobile", sum(true), "MB");
