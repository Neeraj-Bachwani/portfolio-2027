import { DepthTexture, FloatType, HalfFloatType, LinearFilter, NoToneMapping, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from "three";
import { Pass } from "postprocessing";
import { dry } from "./compile";

/**
 * Draws a scene and runs it through its film: the passes of the `postprocessing`
 * library in the given order, the last one onto the page.
 *
 * It replaces that library's EffectComposer (and its React wrapper). The picture
 * is the same; the difference is in the buffers. The stock composer multisamples
 * every buffer it hands around, although a pass is one triangle over the whole
 * screen with no edges to smooth. Here only the scene itself is multisampled.
 */
export class Post {
  /** What the scene is drawn into. Compile a material for this target if it is going to be drawn by it. */
  readonly target: WebGLRenderTarget;
  private spare: WebGLRenderTarget[];
  private size = new Vector2();
  private now = new Vector2();

  constructor(
    private gl: WebGLRenderer,
    private scene: Scene,
    private camera: Camera,
    readonly passes: Pass[],
    samples: number,
  ) {
    const buffer = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter };
    gl.toneMapping = NoToneMapping; // the last pass does it, if any
    gl.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    this.target = new WebGLRenderTarget(x, y, { ...buffer, samples: Math.min(samples, gl.capabilities.maxSamples) });
    this.spare = passes.slice(1, 3).map(() => new WebGLRenderTarget(x, y, { ...buffer, depthBuffer: false }));

    const alpha = gl.getContext().getContextAttributes()?.alpha ?? false;
    passes.forEach((p, i) => {
      p.setRenderer(gl);
      p.setSize(x, y);
      p.initialize(gl, alpha, HalfFloatType);
      p.renderToScreen = i === passes.length - 1;
    });
    if (passes.some((p) => p.needsDepthTexture)) {
      this.target.depthTexture = new DepthTexture(x, y, FloatType);
      passes.forEach((p) => p.setDepthTexture(this.target.depthTexture!));
    }
  }

  render(dt: number) {
    this.fit(this.gl.getDrawingBufferSize(this.now));
    this.run(dt);
  }

  /** Makes every program the passes need. At a few pixels: the real buffers aren't needed for that. */
  compile() {
    this.fit(this.now.set(16, 16));
    dry(this.gl, () => this.run(0));
  }
  /** Runs once at that size, so the driver has seen all of it. What comes out isn't meant to be looked at. */
  rehearse() {
    this.fit(this.now.set(16, 16));
    this.run(0);
  }

  private fit(size: Vector2) {
    if (size.equals(this.size)) return;
    const { x, y } = this.size.copy(size);
    [this.target, ...this.spare].forEach((t) => t.setSize(x, y));
    this.passes.forEach((p) => p.setSize(x, y));
  }

  private run(dt: number) {
    const { gl } = this;
    const autoClear = gl.autoClear;
    gl.autoClear = true;
    gl.setRenderTarget(this.target);
    gl.render(this.scene, this.camera);
    let from = this.target;
    this.passes.forEach((p, i) => {
      const to = this.spare[i % 2] ?? from;
      p.render(gl, from, to, dt);
      from = to;
    });
    gl.autoClear = autoClear;
  }

  /** Gives the graphics memory of every buffer back; the next render() takes it again. */
  release() {
    const seen = new Set<object>();
    const walk = (v: unknown, depth: number) => {
      if (!v || typeof v !== "object" || seen.has(v)) return;
      seen.add(v);
      if (v instanceof WebGLRenderTarget) v.dispose();
      else if (Array.isArray(v)) v.forEach((x) => walk(x, depth));
      // Passes keep passes and effects, effects keep passes: three levels down is all there is.
      else if (depth && (v instanceof Pass || "blendMode" in v || depth === 4)) Object.values(v).forEach((x) => walk(x, depth - 1));
    };
    walk({ target: this.target, spare: this.spare, passes: this.passes }, 4);
  }

  dispose() {
    [this.target, ...this.spare].forEach((t) => t.dispose());
    this.target.depthTexture?.dispose();
    this.passes.forEach((p) => p.dispose());
  }
}
