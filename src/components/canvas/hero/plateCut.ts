/**
 * Cuts the bust into large, thick chrome plates for the DE_CONSTRUCT exit.
 *
 * The plates used to be a second model of 1.4 MB. Everything in it follows from
 * the bust the visitor already has, so it is made on their device instead, in a
 * worker (plates.worker.ts), in less time than it took to download.
 *
 * - The outer surface is the bust's own vertices, number for number, so the
 *   plates look exactly like the bust until they move (seamless swap).
 * - Triangles are grouped into Voronoi cells (warped, so cuts wander instead of
 *   being planar). Each cell gets an inner (offset) surface and side walls, so
 *   the pieces read as solid plates rather than paper-thin shells.
 * - `shard`, per vertex: x = cell, y = side (0 outer, 1 inner, 2 wall), z = seam
 *   (outer/inner: distance to the nearest cut, which lights the seams; wall:
 *   0 at the outer edge, 1 at the inner).
 */
export type Surface = {
  /** Fractions of the unit cube as 16-bit integers, four to a vertex (the fourth is padding). */
  position: Int16Array;
  /** Unit vectors as 8-bit integers, four to a vertex. */
  normal: Int8Array;
  index: Uint16Array | Uint32Array;
};
export type Plates = { position: Int16Array; normal: Int8Array; shard: Float32Array; index: Uint32Array; centers: Float32Array };

/** Plate thickness (the bust is 2 units high). */
const THICK = 0.045;
/** One point in the middle of each plate: farthest-point samples of the scan, picked once so every device breaks it the same way. */
const SEEDS = [
  [0.000478, -0.758005, -0.241478], [0.063604, 0.547761, 0.701244], [0.067703, 0.779233, -0.55541], [-0.496533, -0.386086, 0.515657],
  [0.402702, 0.126726, 0.006072], [-0.352207, 0.104173, -0.175889], [0.159642, -0.07181, -0.620867], [0.148459, -0.497672, 0.374869],
  [0.155905, 0.890711, 0.099855], [0.53569, -0.478945, -0.3001], [-0.37802, 0.300138, 0.379658], [-0.299868, -0.385988, -0.554839],
  [0.506126, 0.441201, -0.452465], [-0.383728, -0.483763, 0.030649],
];

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = ease(x - i), v = ease(y - j), w = ease(z - k);
  return mix(
    mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
    mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v),
    w,
  );
}

export function cutPlates({ position: P, normal: N, index: I }: Surface): Plates {
  const verts = P.length / 4;
  const tris = I.length / 3;
  const cells = SEEDS.length;

  // ---- which plate a point belongs to, and how far it is from the next one ----
  let edge = 0;
  const cellAt = (x: number, y: number, z: number) => {
    let a = Infinity, b = Infinity, cell = 0;
    for (let s = 0; s < cells; s++) {
      const q = SEEDS[s];
      // Vertical distances count a little less, so plates come out slightly tall.
      const d = (x - q[0]) ** 2 + ((y - q[1]) * 0.8) ** 2 + (z - q[2]) ** 2;
      if (d < a) {
        b = a;
        a = d;
        cell = s;
      } else if (d < b) b = d;
    }
    edge = Math.sqrt(b) - Math.sqrt(a);
    return cell;
  };
  const W = new Float32Array(verts * 3);
  const seam = new Float32Array(verts);
  for (let v = 0; v < verts; v++) {
    const x = P[v * 4] / 32767, y = P[v * 4 + 1] / 32767, z = P[v * 4 + 2] / 32767;
    W[v * 3] = x + (noise(x * 2.4, y * 2.4, z * 2.4) - 0.5) * 0.22;
    W[v * 3 + 1] = y + (noise(x * 2.4 + 17, y * 2.4, z * 2.4) - 0.5) * 0.22;
    W[v * 3 + 2] = z + (noise(x * 2.4, y * 2.4 + 31, z * 2.4) - 0.5) * 0.22;
    cellAt(W[v * 3], W[v * 3 + 1], W[v * 3 + 2]);
    seam[v] = edge;
  }
  const cell = new Uint8Array(tris);
  const count = new Uint32Array(cells + 1);
  for (let t = 0; t < tris; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    cell[t] = cellAt((W[a] + W[b] + W[c]) / 3, (W[a + 1] + W[b + 1] + W[c + 1]) / 3, (W[a + 2] + W[b + 2] + W[c + 2]) / 3);
    count[cell[t] + 1]++;
  }
  for (let c = 0; c < cells; c++) count[c + 1] += count[c];
  const order = new Uint32Array(tris);
  const fill = count.slice();
  for (let t = 0; t < tris; t++) order[fill[cell[t]]++] = t;

  // ---- edges: the triangle on the other side of each (a hash table; -1 where the scan is open) ----
  const slots = 1 << Math.ceil(Math.log2(tris * 3 + 1));
  const table = new Int32Array(slots).fill(-1);
  const twin = new Int32Array(tris * 3).fill(-1);
  const from = (h: number) => I[h];
  const to = (h: number) => I[h % 3 === 2 ? h - 2 : h + 1];
  for (let h = 0; h < tris * 3; h++) {
    const a = from(h), b = to(h), lo = Math.min(a, b), hi = Math.max(a, b);
    let s = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & (slots - 1);
    for (;;) {
      const o = table[s];
      if (o < 0) {
        table[s] = h;
        break;
      }
      const c = from(o), d = to(o);
      if (Math.min(c, d) === lo && Math.max(c, d) === hi) {
        if (twin[o] < 0) {
          twin[o] = h;
          twin[h] = o;
        }
        break;
      }
      s = (s + 1) & (slots - 1);
    }
  }
  const cut = (h: number) => twin[h] < 0 || cell[(twin[h] / 3) | 0] !== cell[(h / 3) | 0];
  let walls = 0;
  for (let h = 0; h < tris * 3; h++) if (cut(h)) walls++;

  // ---- plates: the outer surface, the inner one (turned round), the walls between them ----
  const room = 2 * (verts + 2 * walls) + 4 * walls;
  const position = new Int16Array(room * 4);
  const normal = new Int8Array(room * 4);
  const shard = new Float32Array(room * 3);
  const index = new Uint32Array(tris * 6 + walls * 6);
  const centers = new Float64Array(cells * 3);
  const centers3 = new Float32Array(cells * 3);
  let n = 0, k = 0;
  const unit = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  const inner = new Float32Array(3);
  const inside = (v: number) => {
    for (let a = 0; a < 3; a++) inner[a] = P[v * 4 + a] / 32767 - (N[v * 4 + a] / 127) * THICK;
    return inner;
  };
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: number, side: number, s: number) => {
    position[n * 4] = x; position[n * 4 + 1] = y; position[n * 4 + 2] = z;
    normal[n * 4] = nx; normal[n * 4 + 1] = ny; normal[n * 4 + 2] = nz;
    shard[n * 3] = c; shard[n * 3 + 1] = side; shard[n * 3 + 2] = s;
    return n++;
  };
  const outerOf = new Int32Array(verts), seenIn = new Int8Array(verts).fill(-1);
  for (let c = 0; c < cells; c++) {
    let size = 0;
    const copy = (v: number) => {
      if (seenIn[v] !== c) {
        seenIn[v] = c;
        size++;
        for (let a = 0; a < 3; a++) centers[c * 3 + a] += P[v * 4 + a] / 32767;
        outerOf[v] = put(P[v * 4], P[v * 4 + 1], P[v * 4 + 2], N[v * 4], N[v * 4 + 1], N[v * 4 + 2], c, 0, seam[v]);
        const q = inside(v);
        put(unit(q[0]), unit(q[1]), unit(q[2]), -N[v * 4], -N[v * 4 + 1], -N[v * 4 + 2], c, 1, seam[v]); // always the outer's neighbour
      }
      return outerOf[v];
    };
    for (let o = count[c]; o < count[c + 1]; o++) {
      const t = order[o];
      const a = copy(I[t * 3]), b = copy(I[t * 3 + 1]), d = copy(I[t * 3 + 2]);
      index[k++] = a; index[k++] = b; index[k++] = d;
      index[k++] = a + 1; index[k++] = d + 1; index[k++] = b + 1;
    }
    for (let o = count[c]; o < count[c + 1]; o++)
      for (let h = order[o] * 3, e = h + 3; h < e; h++) {
        if (!cut(h)) continue;
        const a = from(h), b = to(h);
        const ia = inside(a).slice(), ib = inside(b).slice();
        const bx = P[b * 4] / 32767, by = P[b * 4 + 1] / 32767, bz = P[b * 4 + 2] / 32767;
        const ux = P[a * 4] / 32767 - bx, uy = P[a * 4 + 1] / 32767 - by, uz = P[a * 4 + 2] / 32767 - bz;
        const vx = ia[0] - bx, vy = ia[1] - by, vz = ia[2] - bz;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = 127 / (Math.hypot(nx, ny, nz) || 1);
        nx = Math.round(nx * l); ny = Math.round(ny * l); nz = Math.round(nz * l);
        const pb = put(P[b * 4], P[b * 4 + 1], P[b * 4 + 2], nx, ny, nz, c, 2, 0);
        const pa = put(P[a * 4], P[a * 4 + 1], P[a * 4 + 2], nx, ny, nz, c, 2, 0);
        const qa = put(unit(ia[0]), unit(ia[1]), unit(ia[2]), nx, ny, nz, c, 2, 1);
        const qb = put(unit(ib[0]), unit(ib[1]), unit(ib[2]), nx, ny, nz, c, 2, 1);
        index[k++] = pb; index[k++] = pa; index[k++] = qa;
        index[k++] = pb; index[k++] = qa; index[k++] = qb;
      }
    for (let a = 0; a < 3; a++) centers3[c * 3 + a] = centers[c * 3 + a] / Math.max(1, size);
  }
  return { position: position.slice(0, n * 4), normal: normal.slice(0, n * 4), shard: shard.slice(0, n * 3), index: index.slice(0, k), centers: centers3 };
}
