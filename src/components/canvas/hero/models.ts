import { useEffect, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { loadBustBuffer } from "@/lib/heroAssets";
import { persist } from "@/lib/persist";

let bust: Promise<THREE.BufferGeometry> | undefined;

/** The bust, parsed once, from bytes fetched by lib/heroAssets (which reports their progress). */
export function loadBust() {
  return (bust ??= loadBustBuffer()
    .then((buf) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, ""))
    .then((gltf) => {
      const mesh = gltf.scene.getObjectByName("Bust");
      if (!(mesh instanceof THREE.Mesh)) throw new Error("bust: no mesh in the file");
      return mesh.geometry as THREE.BufferGeometry;
    })
    .catch((e) => {
      bust = undefined; // a later call starts over
      throw e;
    }));
}

/**
 * The bust, or null until it is there. Deliberately plain state and not React's
 * use(): a suspended boundary is only revealed 300 ms after its fallback was,
 * and the hero has no fallback to show for those 300 ms.
 * If it doesn't come, the hero shows its still and this keeps trying.
 */
export function useBust() {
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  useEffect(() => persist(loadBust, setGeometry), []);
  return geometry;
}
