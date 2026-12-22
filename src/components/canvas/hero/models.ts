import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * Parses a meshopt-compressed GLB from bytes fetched by lib/heroAssets (which
 * reports their progress), once per URL. Components read the result with
 * React's use(). The promise is tagged with its outcome as React's own
 * thenables are, so a component mounting after parsing has finished reads it
 * synchronously instead of suspending (a suspended boundary is revealed with
 * React's ~300 ms throttle, which delayed the hero by that much).
 */
type Tracked<T> = Promise<T> & { status?: "pending" | "fulfilled" | "rejected"; value?: T; reason?: unknown };

function track<T>(p: Promise<T>): Tracked<T> {
  const t = p as Tracked<T>;
  t.status = "pending";
  p.then(
    (value) => Object.assign(t, { status: "fulfilled", value }),
    (reason) => Object.assign(t, { status: "rejected", reason }),
  );
  return t;
}

const parsed = new Map<string, Promise<THREE.Mesh>>();

export function loadMesh(url: string, name: string, getBuffer: () => Promise<ArrayBuffer>) {
  let p = parsed.get(url);
  if (!p) {
    p = track(getBuffer()
      .then((buf) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, ""))
      .then((gltf) => {
        const mesh = gltf.scene.getObjectByName(name);
        if (!(mesh instanceof THREE.Mesh)) throw new Error(`${url}: no mesh named ${name}`);
        return mesh;
      }));
    parsed.set(url, p);
    p.catch(() => parsed.delete(url));
  }
  return p;
}
