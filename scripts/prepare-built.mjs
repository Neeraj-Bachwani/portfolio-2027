/**
 * Web assets for THE_BUILT // 03 from the Blender bakes in ../the-built-lab/world.
 *
 *   node scripts/prepare-built.mjs [zones] [geo|tex|all]      (default: TPHCR all)
 *
 * Geometry: one GLB per zone (meshopt + quantized), plus a simplified "-lo" twin.
 * Light:    AVIF pairs per zone: luma at full size (uploaded as R8) and chroma at
 *           a quarter (RGBA8). That costs about as much GPU memory as BC7 without
 *           its block artefacts in near-black reds.
 * Pictures: one print atlas (R8), one television atlas. What the five project sets show
 *           is not made here: see src/content/projects.ts.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, quantize, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const LAB = path.resolve("../the-built-lab");
const BAKE = `${LAB}/world/bake`;
const MODELS = "public/models/built";
const TEX = "public/textures/built";
const zones = (process.argv[2] ?? "TPHCR").split("");
const what = process.argv[3] ?? "all";

// ---- shared picture order (cell numbers are written into the geometry) ----
const SCREENS = ["bars", "cloud", "code", "dither", "eye", "eyes", "graph", "kana", "leader", "low", "moon", "mouth", "peaks", "profile", "sea", "seatop", "signal", "stairs", "static", "three", "title", "topo", "wireui", "raster", "uke"];
const PRINTS = ["film", "paperw", "code", "contact", "d01", "d02", "d03", "g01", "g02", "g03", "g04", "g05", "half", "l01", "l02", "l03", "l04", "p01", "p02", "p03", "p04", "p05", "p06", "p07", "p08", "p09", "p10", "type1", "type2", "type3"];
// names of the project sets in the lab scene; the order is the tube number (canvas/built/televisions.ts)
const PROJECT_SETS = ["venturers", "night-city", "hidden-gems", "brick-developments", "rinder"];
const PRINT_GRID = [8, 4];

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

const sizes = {};
const kb = (f) => (sizes[path.basename(f)] = fs.statSync(f).size);

async function geometry(z) {
  const info = JSON.parse(fs.readFileSync(`${BAKE}/${z}.json`, "utf8"));
  for (const tier of ["", "-lo"]) {
    const doc = await io.read(`${BAKE}/${z}_raw.glb`);
    for (const mesh of doc.getRoot().listMeshes()) {
      const kind = mesh.getName().split(/[_.]/).find((s) => ["tex", "vc", "print", "paper", "floor", "tube"].includes(s)) ?? "";
      const name = doc.getRoot().listNodes().find((n) => n.getMesh() === mesh)?.getName().split("_")[0] ?? kind;
      mesh.setName(name);
      for (const p of mesh.listPrimitives()) {
        const uv = p.getAttribute("TEXCOORD_0")?.getArray();
        const uv1 = p.getAttribute("TEXCOORD_1");
        const uv2 = p.getAttribute("TEXCOORD_2");
        if (name !== "tube") p.setAttribute("NORMAL", null);
        if (name === "print") {
          const pic = uv2.getArray();
          for (let i = 0; i < pic.length; i += 2) {
            const id = info.prints[Math.floor(pic[i] * 64)].replace("prt_", "");
            const cell = PRINTS.indexOf(id);
            if (cell < 0) throw new Error(`print ${id}`);
            let u = Math.min(0.996, Math.max(0.004, uv[i]));
            let v = Math.min(0.996, Math.max(0.004, uv[i + 1]));
            if (/^l\d/.test(id)) [u, v] = [1 - v, u]; // landscape prints lie on their side in the atlas
            uv[i] = ((cell % PRINT_GRID[0]) + u) / PRINT_GRID[0];
            uv[i + 1] = (Math.floor(cell / PRINT_GRID[0]) + v) / PRINT_GRID[1];
          }
          p.getAttribute("TEXCOORD_0").setArray(uv);
          p.setAttribute("TEXCOORD_2", null);
        }
        if (name === "tube") {
          const pic = uv1.getArray();
          const k = uv2.getArray();
          for (let i = 0; i < pic.length; i += 2) {
            const id = info.tubes[Math.floor(pic[i] * 64)];
            const cell = PROJECT_SETS.includes(id) ? 0 : SCREENS.indexOf(id); // these read the live sheet
            if (cell < 0) throw new Error(`screen ${id}`);
            pic[i] = (cell + 0.5) / 64;
            k[i + 1] = 1 - k[i + 1];
          }
          uv1.setArray(pic);
          uv2.setArray(k);
        }
        const col = p.getAttribute("COLOR_0");
        if (col && name === "tex") p.setAttribute("COLOR_0", null);
      }
    }
    const before = tris(doc);
    await doc.transform(weld(), dedup(), prune({ keepAttributes: true }));
    for (const mesh of doc.getRoot().listMeshes()) if (["tube", "print", "paper"].includes(mesh.getName())) mesh.setExtras({ keep: 1 });
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tier ? 0.3 : 0.55, error: tier ? 0.0009 : 0.00022, lockBorder: false }));
    await doc.transform(quantize({ quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 8, quantizeColor: 8, quantizationVolume: "mesh" }), meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 16, quantizeTexcoord: 16, quantizeNormal: 8, quantizeColor: 8 }));
    const out = `${MODELS}/${z}${tier}.glb`;
    await io.write(out, doc);
    console.log(z + tier, before, "->", tris(doc), "tris", (kb(out) / 1024).toFixed(0), "KB");
  }
}
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);

const avif = async (img, out, q, opts = {}) => {
  await img.avif({ quality: q, effort: 5, chromaSubsampling: "4:4:4", ...opts }).toFile(out);
  kb(out);
};
async function light(z) {
  for (const f of fs.readdirSync(BAKE).filter((f) => f.startsWith(z + "_") && f.endsWith(".png"))) {
    const n = f.replace(".png", "");
    const { width: w, height: h } = await sharp(`${BAKE}/${f}`).metadata();
    const grey = !n.endsWith("_c");
    for (const [tier, k] of [["", 1], ["-lo", 0.5]]) {
      let im = sharp(`${BAKE}/${f}`).removeAlpha().resize(Math.round(w * k), Math.round(h * k), { kernel: "lanczos3" });
      if (grey) im = im.greyscale().toColourspace("b-w");
      await avif(im, `${TEX}/${n}${tier}.avif`, grey ? (n.includes("rough") ? 50 : 74) : 66);
    }
  }
}

async function pictures() {
  // prints
  const [cols, rows] = PRINT_GRID;
  const cw = 512, ch = 664;
  const film = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="100%" height="100%" fill="#1a1a1a"/>${Array.from({ length: 13 }, (_, i) => `<rect x="0" y="${i * 51 + 5}" width="${cw}" height="41" fill="rgb(${[90, 40, 130, 60, 30, 105, 70][i % 7]},0,0)" style="filter:grayscale(1)"/>`).join("")}</svg>`);
  const cells = await Promise.all(PRINTS.map(async (p, i) => {
    let im = p === "film" ? sharp(film) : p === "paperw" ? sharp({ create: { width: cw, height: ch, channels: 3, background: "#d9d6cf" } }) : sharp(`${LAB}/textures/prints/${p}.jpg`);
    if (/^l\d/.test(p)) im = sharp(await im.rotate(90).toBuffer());
    return { input: await im.resize(cw, ch, { fit: "fill" }).png().toBuffer(), left: (i % cols) * cw, top: Math.floor(i / cols) * ch };
  }));
  const sheet = await sharp({ create: { width: cols * cw, height: rows * ch, channels: 3, background: "#111" } }).composite(cells).png().toBuffer();
  for (const [t, k] of [["", 1], ["-lo", 0.5]]) await avif(sharp(sheet).resize(cols * cw * k, rows * ch * k).greyscale().toColourspace("b-w"), `${TEX}/prints${t}.avif`, 58);
  // televisions
  const sw = 480, sh = 360;
  const find = (s) => [`${LAB}/textures/screens/${s}.jpg`, `${LAB}/world/textures/${s}.jpg`].find((f) => fs.existsSync(f));
  const tv = await Promise.all(SCREENS.map(async (s, i) => ({ input: await sharp(find(s)).resize(sw, sh).png().toBuffer(), left: (i % 5) * sw, top: Math.floor(i / 5) * sh })));
  const tvs = await sharp({ create: { width: 5 * sw, height: 5 * sh, channels: 3, background: "#000" } }).composite(tv).png().toBuffer();
  for (const [t, k] of [["", 1], ["-lo", 0.5]]) await avif(sharp(tvs).resize(5 * sw * k, 5 * sh * k), `${TEX}/screens${t}.avif`, 56);
}

fs.mkdirSync(MODELS, { recursive: true });
fs.mkdirSync(TEX, { recursive: true });
if (what !== "tex") for (const z of zones) await geometry(z);
if (what !== "geo") await Promise.all([...zones.map(light), pictures()]);
const all = [...fs.readdirSync(MODELS).map((f) => [f, fs.statSync(`${MODELS}/${f}`).size]), ...fs.readdirSync(TEX).map((f) => [f, fs.statSync(`${TEX}/${f}`).size])];
const sum = (lo) => (all.filter(([f]) => f.includes("-lo.") === lo).reduce((n, [, s]) => n + s, 0) / 1048576).toFixed(2);
console.log("desktop", sum(false), "MB  mobile", sum(true), "MB");
