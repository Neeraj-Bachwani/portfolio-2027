import { BufferAttribute, BufferGeometry, type InterleavedBufferAttribute } from "three";
import type { Plates, Surface } from "./plateCut";

/** The attribute's numbers as they lie in memory, four to a vertex (how the GLB stores them). */
function raw<T>(geometry: BufferGeometry, name: string): T {
  const a = geometry.getAttribute(name) as InterleavedBufferAttribute;
  if (!a.isInterleavedBufferAttribute || a.data.stride !== 4 || a.offset) throw new Error(`plates: unexpected layout of ${name}`);
  return a.data.array as T;
}

/** Cuts the bust in a worker (or here, where there are none). */
export async function makePlates(bust: BufferGeometry) {
  const surface: Surface = { position: raw(bust, "position"), normal: raw(bust, "normal"), index: bust.index!.array as Uint32Array };
  const p = await new Promise<Plates>((done, fail) => {
    const w = new Worker(new URL("./plates.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Plates>) => {
      w.terminate();
      done(e.data);
    };
    w.onerror = (e) => {
      w.terminate();
      fail(e);
    };
    w.postMessage(surface);
  }).catch(async () => (await import("./plateCut")).cutPlates(surface));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(p.position, 4, true));
  geometry.setAttribute("normal", new BufferAttribute(p.normal, 4, true));
  geometry.setAttribute("_shard", new BufferAttribute(p.shard, 3));
  geometry.setIndex(new BufferAttribute(p.index, 1));
  return { geometry, centers: p.centers };
}
