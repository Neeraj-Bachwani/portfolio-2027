import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** Decodes off the main thread. Single-channel maps go up as R8 (a quarter of the memory). */
export async function decodeMap(file: ArrayBuffer, grey: boolean, anisotropy: number) {
  const bmp = await createImageBitmap(new Blob([file], { type: "image/avif" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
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

export type Model = { scene: THREE.Object3D; parts: Record<string, THREE.Mesh> };

const { useWorkers: hire } = MeshoptDecoder;
let busy = 0;
/** The geometry is unpacked by workers, which exist for as long as there is something to unpack. */
export async function decodeModel(file: ArrayBuffer): Promise<Model> {
  if (!busy++) hire(2);
  try {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file, "");
    const parts: Model["parts"] = {};
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) parts[o.name.split("_")[0]] = o;
    });
    return { scene, parts };
  } finally {
    if (!--busy) hire(0);
  }
}
