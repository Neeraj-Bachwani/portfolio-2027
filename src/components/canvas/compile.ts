import type { Camera, Material, Mesh, Object3D, Scene, WebGLRenderer } from "three";

/**
 * Shader programs, made ready before anything is drawn with them.
 *
 * three makes a program at its first draw and waits for the driver right there
 * (WebGLProgram.onFirstUse), so a new scene with thirty of them stalls thirty
 * times in a row. compileAsync() helps with a scene's own materials only: not
 * with effect passes, reflection maps or cube cameras, and for materials that
 * will be drawn into a buffer it makes the wrong variant, because a program
 * depends on where it is drawn to.
 *
 * So: `dry()` runs the real drawing code once with the draw call itself
 * replaced by "make the program for this, here". Nothing waits, so the driver
 * works on all of them at the same time. `linked()` says when it is done.
 */
type Program = { isReady?: () => boolean };

export function dry(gl: WebGLRenderer, draw: () => void) {
  const real = gl.renderBufferDirect;
  gl.renderBufferDirect = (camera: Camera, scene: Scene, _: unknown, material: Material, object: Object3D) => {
    const o = object as Mesh;
    const own = o.material;
    o.material = material; // a pass may draw an object with another material
    gl.compile(o, camera, scene);
    o.material = own;
  };
  try {
    draw();
  } finally {
    gl.renderBufferDirect = real;
  }
}

/** Resolves once the driver has finished every program made so far. `onStep` hears how many are left. */
export function linked(gl: WebGLRenderer, onStep?: (ready: number, all: number) => void) {
  const left = new Set((gl.info.programs ?? []) as Program[]);
  const all = left.size;
  return new Promise<void>((done) => {
    const look = () => {
      // Asked only while the context lives; a lost one never answers.
      if (!gl.getContext().isContextLost()) for (const p of left) if (p.isReady?.() !== false) left.delete(p);
      onStep?.(all - left.size, all);
      if (left.size && !gl.getContext().isContextLost()) setTimeout(look, 8);
      else done();
    };
    look();
  });
}
