import { Color, CubeCamera, DoubleSide, HalfFloatType, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Scene, WebGLCubeRenderTarget, type WebGLRenderer } from "three";
import { RED } from "./heroConfig";

type Lamp = { ring?: true; intensity: number; color?: string; at: [number, number, number]; size: [number, number] };

/**
 * Chrome is only as good as what it reflects. Instead of a downloaded HDRI this
 * is a studio: softboxes, strip lights and crimson panels facing the middle of
 * the room, photographed once into the cube map that becomes the reflections.
 */
const LAMPS: Lamp[] = [
  // Key softbox overhead
  { intensity: 1.6, at: [0, 5, 1], size: [8, 2.5] },
  // Tall strips left and right: long vertical highlights down the face
  { intensity: 1.1, at: [-5, 1, 2], size: [1.2, 9] },
  { intensity: 0.55, at: [5, 0.5, 2.5], size: [0.6, 8] },
  // Crimson rim panels behind
  { intensity: 0.8, color: RED, at: [4, 0, -4], size: [1.4, 10] },
  { intensity: 0.6, color: RED, at: [-4.5, -1, -3], size: [0.8, 7] },
  // Large dim front fill: gives the chrome its silver body (camera-side reflection)
  { intensity: 0.45, at: [0, 0.5, 6], size: [12, 7] },
  { intensity: 0.25, at: [-6, 0, -1], size: [6, 8] },
  // Faint floor bounce so the underside isn't dead black
  { intensity: 0.15, at: [0, -5, 1], size: [10, 2] },
  // A thin ring for a sharp, technical specular
  { ring: true, intensity: 1.2, at: [2, 3, 4], size: [1.2, 1.2] },
];

export class Studio {
  private target = new WebGLCubeRenderTarget(512, { type: HalfFloatType });
  private eye = new CubeCamera(0.1, 1000, this.target);
  private room = new Scene();

  constructor() {
    this.room.background = new Color("#020202");
    for (const { ring, intensity, color = "white", at, size } of LAMPS) {
      const lamp = new Mesh(ring ? new RingGeometry(0.25, 0.5, 64) : new PlaneGeometry(1, 1), new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }));
      (lamp.material as MeshBasicMaterial).color.set(color).multiplyScalar(intensity);
      lamp.position.set(...at);
      lamp.scale.set(...size, ring ? 1.2 : 1);
      lamp.lookAt(0, 0, 0);
      this.room.add(lamp);
    }
  }

  get texture() {
    return this.target.texture;
  }

  /** Takes the photograph. three makes its reflection map from it at the next draw. */
  draw(gl: WebGLRenderer) {
    const autoClear = gl.autoClear;
    gl.autoClear = true;
    this.eye.update(gl, this.room);
    gl.autoClear = autoClear;
  }

  dispose() {
    this.target.dispose();
    this.room.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      o.material.dispose();
    });
  }
}
