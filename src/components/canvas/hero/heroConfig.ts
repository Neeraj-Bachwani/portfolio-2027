/**
 * Tunable values for the hero sculpture. Model space: bust height = 2 units,
 * centred at the origin, face pointing +Z after FRONT_YAW is applied.
 */
export const HERO = {
  model: "/models/bust.glb",
  /** Same surface cut into thick plates (scripts/prepare-shards.mjs). */
  shards: "/models/bust-shards.glb",
  /** File sizes, for byte progress when the response is compressed (no Content-Length). */
  bytes: { model: 594_556, shards: 1_842_488 },

  /** Yaw (radians) applied to the raw scan so the face looks down +Z. */
  frontYaw: 0,

  /** Ocular light band (model-space Y of the eye line, half-height). */
  band: { y: 0.09, width: 0.042 },

  /** Interaction limits (radians) so the sculpture can't spin freely. */
  limits: { yaw: 1.05, pitch: 0.32 },

  camera: { position: [0, 0.05, 6.4] as [number, number, number], fov: 30 },

  /** Points on the sculpture that HTML annotations track (model space). */
  anchors: {
    core: [0, 0.08, 0] as [number, number, number],
    band: [0.22, 0.09, 0.6] as [number, number, number],
    fracture: [0.42, -0.12, 0.45] as [number, number, number],
    liquid: [-0.05, -0.62, 0.45] as [number, number, number],
  },

  /**
   * Exit choreography (DE_CONSTRUCT), as ranges of hero scroll progress (0..1):
   * face the viewer + camera push-in, the ocular band scans the head and the
   * cut lines ignite behind it, the head breaks into plates, and the plates
   * dissolve into ASCII and then nothing.
   * The bust is swapped for the (identical) plate mesh at scan[0].
   */
  exit: {
    face: [0.0, 0.2] as [number, number],
    /** Yaw that squares the (slightly three-quarter) face to the camera. */
    faceYaw: -0.2,
    scan: [0.18, 0.32] as [number, number],
    fracture: [0.3, 0.56] as [number, number],
    /** Plates turn into ASCII glyphs, then the glyphs drop out to nothing. */
    ascii: [0.44, 0.8] as [number, number],
    /** Temporary end state until the flatten/About handoff is built. */
    fade: [0.9, 1.0] as [number, number],
  },
} as const;

export type AnchorId = keyof typeof HERO.anchors;

export const RED = "#ff1f2d";
