declare module "n8ao" {
  import type { Pass } from "postprocessing";
  import type { Camera, Color, Scene } from "three";
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    readonly configuration: {
      aoSamples: number;
      aoRadius: number;
      denoiseSamples: number;
      distanceFalloff: number;
      intensity: number;
      color: Color;
      halfRes: boolean;
    };
  }
}
