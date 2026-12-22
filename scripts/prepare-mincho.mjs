/**
 * Cuts the Japanese book face down to the characters this site prints.
 *
 *   node scripts/prepare-mincho.mjs <folder or font files of Shippori Mincho>
 *
 * Google serves this family as ~120 pieces per weight. Asking next/font for it
 * put 244 @font-face rules (66 KB compressed) in front of the first paint and
 * fetched 17 pieces (210 KB) while the sculpture was loading, for a few dozen
 * characters in the last section. Two small files replace all of that:
 *
 *   src/fonts/shippori-800-jp.woff2      every Japanese character found in src/, merged
 *   src/fonts/shippori-500-latin.woff2   the Latin piece, as served (opening words of a transmission)
 *
 * Run it again when a new Japanese character is used somewhere; until then that
 * character shows in the system's own Japanese face. Sources: the .woff2 pieces,
 * or the .ttf files of ExtraBold and Medium from fonts.google.com/specimen/Shippori+Mincho.
 * Licence: SIL Open Font License 1.1, (c) 2021 The Shippori Mincho Project Authors.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const open = createRequire(import.meta.url)("next/dist/compiled/@next/font/dist/fontkit").default;
const files = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((n) => files(path.join(p, n))) : [p]);

const fonts = process.argv
  .slice(2)
  .flatMap(files)
  .filter((f) => /\.(woff2|ttf)$/.test(f))
  .map((file) => ({ file, font: open(fs.readFileSync(file)) }))
  .filter(({ font }) => /Shippori Mincho/.test(font.familyName));
if (!fonts.length) throw new Error("Usage: node scripts/prepare-mincho.mjs <folder or files of Shippori Mincho (.woff2 or .ttf)>");
const bold = fonts.filter(({ font }) => /Extra ?Bold/i.test(font.fullName + font.subfamilyName));
const medium = fonts.filter(({ font }) => /Medium/i.test(font.fullName + font.subfamilyName));

// ---- which characters ----
const text = files("src").filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("");
const chars = [...new Set(text.match(/[\u3001-\u30ff\u3400-\u9fff\uff01-\uff9f]/g))].sort();

// ---- their outlines, as TrueType points ----
/** Contours of [x, y, on the curve]. Points a reader puts back by itself (halfway between two control points) are left out. */
function outline(glyph) {
  const contours = [];
  let c = [];
  for (const { command, args } of glyph.path.commands) {
    if (command === "moveTo") contours.push((c = [[...args, true]]));
    else if (command === "lineTo") c.push([...args, true]);
    else if (command === "quadraticCurveTo") c.push([args[0], args[1], false], [args[2], args[3], true]);
    else if (command !== "closePath") throw new Error(`${command}: only TrueType outlines`);
  }
  return contours.map((points) => {
    const same = (a, b) => a[0] === b[0] && a[1] === b[1];
    if (points.length > 1 && same(points[0], points.at(-1)) && points[0][2] && points.at(-1)[2]) points.pop();
    return points
      .filter((p, i, all) => {
        const a = all.at(i - 1);
        const b = all[(i + 1) % all.length];
        return !(p[2] && !a[2] && !b[2] && Math.abs((a[0] + b[0]) / 2 - p[0]) < 0.6 && Math.abs((a[1] + b[1]) / 2 - p[1]) < 0.6);
      })
      .map(([x, y, on]) => [Math.round(x), Math.round(y), on]);
  });
}
function glyf(contours) {
  if (!contours.length) return Buffer.alloc(0);
  const points = contours.flat();
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const head = Buffer.alloc(10 + contours.length * 2 + 2);
  [contours.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) => head.writeInt16BE(v, i * 2));
  let end = -1;
  contours.forEach((c, i) => head.writeUInt16BE((end += c.length), 10 + i * 2));
  const flags = [], dx = [], dy = [];
  let px = 0, py = 0;
  const step = (d, out, short, same) => {
    if (d === 0) return same;
    if (Math.abs(d) < 256) return out.push(Math.abs(d)), short | (d > 0 ? same : 0);
    out.push((d >> 8) & 255, d & 255);
    return 0;
  };
  for (const [x, y, on] of points) {
    flags.push((on ? 1 : 0) | step(x - px, dx, 2, 16) | step(y - py, dy, 4, 32));
    [px, py] = [x, y];
  }
  const body = Buffer.concat([head, Buffer.from([...flags, ...dx, ...dy])]);
  return body.length % 4 ? Buffer.concat([body, Buffer.alloc(4 - (body.length % 4))]) : body;
}

const src = bold[0].font;
const blank = { contours: [], width: 1000, height: 1000, top: 0, char: null };
const set = [blank, ...chars.map((char) => {
  const from = bold.find(({ font }) => font.hasGlyphForCodePoint(char.codePointAt(0)));
  if (!from) throw new Error(`No ExtraBold outline for ${char}`);
  const g = from.font.glyphForCodePoint(char.codePointAt(0));
  const contours = outline(g);
  const high = Math.max(...contours.flat().map((p) => p[1]));
  const v = from.font.vmtx?.metrics.get(Math.min(g.id, from.font.vhea.numberOfMetrics - 1));
  return { contours, width: g.advanceWidth, height: v?.advance ?? 1000, top: v?.bearing ?? src["OS/2"].typoAscender - high, char };
})];

// ---- the tables of a font ----
const table = (n, write) => (write((b = Buffer.alloc(n))), b);
let b;
const i16 = (list) => table(list.length * 2, (o) => list.forEach((v, i) => o.writeInt16BE(v > 32767 ? v - 65536 : v, i * 2)));
const outlines = set.map((g) => glyf(g.contours));
const points = set.flatMap((g) => g.contours.flat());
const [x0, y0, x1, y1] = [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
const left = (g) => (g.contours.length ? Math.min(...g.contours.flat().map((p) => p[0])) : 0);
const os = src["OS/2"];

const cmap = (() => {
  const codes = chars.map((c) => c.charCodeAt(0));
  const seg = [...codes.map((c, i) => ({ c, d: i + 1 - c })), { c: 0xffff, d: 1 }];
  const n = seg.length;
  const pow = 2 ** Math.floor(Math.log2(n));
  const sub = i16([4, 16 + n * 8, 0, n * 2, pow * 2, Math.log2(pow), n * 2 - pow * 2, ...seg.map((s) => s.c), 0, ...seg.map((s) => s.c), ...seg.map((s) => ((s.d % 65536) + 65536) % 65536), ...seg.map(() => 0)]);
  return Buffer.concat([i16([0, 2, 0, 3, 0, 20, 3, 1, 0, 20]), sub]);
})();
const name = (() => {
  const list = [[0, src.copyright], [1, "Shippori Mincho"], [2, "Regular"], [4, "Shippori Mincho ExtraBold"], [6, "ShipporiMincho-ExtraBold"], [13, "This Font Software is licensed under the SIL Open Font License, Version 1.1."], [14, "https://openfontlicense.org"]].map(([id, s]) => [id, Buffer.from(s, "utf16le").swap16()]);
  let at = 0;
  return Buffer.concat([i16([0, list.length, 6 + list.length * 12, ...list.flatMap(([id, s]) => [3, 1, 0x409, id, s.length, (at += s.length) - s.length])]), ...list.map((l) => l[1])]);
})();
const head = table(54, (o) => {
  o.writeUInt32BE(0x00010000, 0);
  o.writeUInt32BE(0x00010000, 4);
  o.writeUInt32BE(0x5f0f3cf5, 12);
  o.writeUInt16BE(0b1011, 16);
  o.writeUInt16BE(src.unitsPerEm, 18);
  o.writeUInt32BE(3786912000, 24);
  o.writeUInt32BE(3786912000, 32);
  [x0, y0, x1, y1].forEach((v, i) => o.writeInt16BE(v, 36 + i * 2));
  o.writeUInt16BE(6, 46);
  o.writeInt16BE(2, 48);
  o.writeInt16BE(1, 50);
});
const count = set.length;
const wide = Math.max(...set.map((g) => g.width));
const hhea = i16([1, 0, src.hhea.ascent, src.hhea.descent, src.hhea.lineGap, wide, Math.min(...set.map(left)), 0, x1, 1, 0, 0, 0, 0, 0, 0, 0, count]);
const vhea = i16([1, 0, 500, -500, 0, 1000, 0, 0, 1000, 0, 1, 0, 0, 0, 0, 0, 0, count]);
const maxp = i16([1, 0, count, Math.max(...set.map((g) => g.contours.flat().length)), Math.max(...set.map((g) => g.contours.length)), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
const os2 = table(96, (o) => {
  const codes = chars.map((c) => c.charCodeAt(0));
  [4, wide, 800, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 260, 0].forEach((v, i) => o.writeInt16BE(v, i * 2));
  o.writeUInt32BE((1 << 28) | 0, 42 + 4); // CJK symbols
  o.writeUInt32BE(((1 << 17) | (1 << 18) | (1 << 27)) >>> 0, 46); // hiragana, katakana, ideographs
  o.write("NB  ", 58);
  o.writeUInt16BE(0x40, 62);
  o.writeUInt16BE(codes[0], 64);
  o.writeUInt16BE(codes.at(-1), 66);
  [os.typoAscender, os.typoDescender, os.typoLineGap, os.winAscent, os.winDescent].forEach((v, i) => o.writeInt16BE(v, 68 + i * 2));
  o.writeUInt32BE(1 << 17, 78); // Japanese
  [os.xHeight ?? 500, os.capHeight ?? 700, 0, 32, 1].forEach((v, i) => o.writeInt16BE(v, 86 + i * 2));
});
const loca = table((count + 1) * 4, (o) => {
  let at = 0;
  outlines.forEach((g, i) => (o.writeUInt32BE(at, i * 4), (at += g.length)));
  o.writeUInt32BE(at, count * 4);
});
const post = table(32, (o) => (o.writeUInt32BE(0x00030000, 0), o.writeInt16BE(-100, 8), o.writeInt16BE(50, 10)));

/** Tags WOFF2 knows by number. */
const TAG = { cmap: 0, head: 1, hhea: 2, hmtx: 3, maxp: 4, name: 5, "OS/2": 6, post: 7, glyf: 10, loca: 11, vhea: 23, vmtx: 24 };
const tables = {
  "OS/2": os2, cmap, glyf: Buffer.concat(outlines), head, hhea,
  hmtx: i16(set.flatMap((g) => [g.width, left(g)])), loca, maxp, name, post, vhea,
  vmtx: i16(set.flatMap((g) => [g.height, g.top])),
};

// ---- the checksum of the whole (some readers look at it) ----
const names = Object.keys(tables).sort((a, z) => (a < z ? -1 : 1));
const pad = (t) => (t.length % 4 ? Buffer.concat([t, Buffer.alloc(4 - (t.length % 4))]) : t);
const sum = (t) => { let s = 0; for (let i = 0; i < t.length; i += 4) s = (s + t.readUInt32BE(i)) >>> 0; return s; };
const sfnt = (() => {
  const pow = 2 ** Math.floor(Math.log2(names.length));
  const dir = Buffer.alloc(12 + names.length * 16);
  dir.writeUInt32BE(0x00010000, 0);
  [names.length, pow * 16, Math.log2(pow), names.length * 16 - pow * 16].forEach((v, i) => dir.writeUInt16BE(v, 4 + i * 2));
  let at = dir.length;
  names.forEach((n, i) => {
    dir.write(n, 12 + i * 16);
    [sum(pad(tables[n])), at, tables[n].length].forEach((v, k) => dir.writeUInt32BE(v, 16 + i * 16 + k * 4));
    at += pad(tables[n]).length;
  });
  return Buffer.concat([dir, ...names.map((n) => pad(tables[n]))]);
})();
head.writeUInt32BE((0xb1b0afba - sum(sfnt)) >>> 0, 8);

// ---- WOFF2: every table as it is, in one Brotli stream ----
const varint = (v) => {
  const out = [v & 127];
  while ((v = Math.floor(v / 128))) out.unshift((v & 127) | 128);
  return Buffer.from(out);
};
const list = Buffer.concat(names.flatMap((n) => [Buffer.from([TAG[n] | (n === "glyf" || n === "loca" ? 3 << 6 : 0)]), varint(tables[n].length)]));
const packed = zlib.brotliCompressSync(Buffer.concat(names.map((n) => tables[n])), { params: { [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT, [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
const woff2 = Buffer.concat([Buffer.alloc(48), list, packed]);
const file = woff2.length % 4 ? Buffer.concat([woff2, Buffer.alloc(4 - (woff2.length % 4))]) : woff2;
file.write("wOF2", 0);
file.writeUInt32BE(0x00010000, 4);
file.writeUInt32BE(file.length, 8);
file.writeUInt16BE(names.length, 12);
file.writeUInt32BE(sfnt.length, 16);
file.writeUInt32BE(packed.length, 20);
file.writeUInt16BE(1, 24);

fs.mkdirSync("src/fonts", { recursive: true });
fs.writeFileSync("src/fonts/shippori-800-jp.woff2", file);
const latin = medium.find(({ font }) => font.hasGlyphForCodePoint(0x41) && font.hasGlyphForCodePoint(0x7a));
if (!latin) throw new Error("No Medium file with Latin letters");
fs.copyFileSync(latin.file, "src/fonts/shippori-500-latin.woff2");
console.log(`${chars.length} characters: ${chars.join("")}`);
for (const n of ["800-jp", "500-latin"]) console.log(`src/fonts/shippori-${n}.woff2`, (fs.statSync(`src/fonts/shippori-${n}.woff2`).size / 1024).toFixed(1), "KB");
