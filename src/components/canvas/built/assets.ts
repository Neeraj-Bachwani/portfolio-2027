import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export type Tier = "high" | "low";
export type ZoneId = "T" | "P" | "H" | "C" | "R";

const suffix = (t: Tier) => (t === "low" ? "-lo" : "");

/** Mobile connections drop requests: try again twice before giving up on a room. */
async function get(url: string, signal: AbortSignal) {
  for (let n = 0; ; n++) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return await res.arrayBuffer(); // read here, so a connection lost mid-file is retried too
    } catch (err) {
      if (signal.aborted || n >= 2) throw err;
      await new Promise((r) => setTimeout(r, 600 * (n + 1)));
    }
  }
}

/** Decodes off the main thread. Single-channel maps go up as R8 (a quarter of the memory). */
export async function loadMap(name: string, tier: Tier, grey: boolean, signal: AbortSignal, anisotropy = 8, dir = "built") {
  const blob = new Blob([await get(`/textures/${dir}/${name}${suffix(tier)}.avif`, signal)], { type: "image/avif" });
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const t = new THREE.Texture(bmp);
  t.format = grey ? THREE.RedFormat : THREE.RGBAFormat;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = anisotropy;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  // The decoded copy is several times the size of the texture; phones need that memory back.
  t.onUpdate = () => bmp.close();
  return t;
}

export async function loadZone(z: string, tier: Tier, signal: AbortSignal, dir = "built") {
  const file = await get(`/models/${dir}/${z}${suffix(tier)}.glb`, signal);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file, "");
  const parts: Record<string, THREE.Mesh> = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) parts[o.name.split("_")[0]] = o;
  });
  return { scene: gltf.scene, parts };
}
