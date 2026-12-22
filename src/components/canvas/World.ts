import * as THREE from "three";
import { depot, Unreachable } from "@/lib/depot";
import type { Tier } from "@/lib/device";
import type { Live } from "@/lib/live";
import { persist } from "@/lib/persist";
import { KIT, mapFile, modelFile, sharing, spans, type Part } from "@/lib/scenery";
import { dry, linked } from "./compile";
import { decodeMap, decodeModel, type Model } from "./decode";
import type { Post } from "./Post";

/** Layer of things the wet floor does not reflect. */
export const FLAT = 1;
/** Layer of whatever is being made ready: it is drawn by itself then. */
const APART = 2;
/** Vertices handed to the graphics card in one go. */
const LOAD = 40_000;

/**
 * What the two live places have in common.
 *
 * A place is made of parts (lib/scenery), each fetched, unpacked, compiled and
 * brought over to the graphics card by itself, a small piece at a time, in the
 * order in which the visitor is going to need them (lib/depot). None of it
 * waits for the section to come into view. `can` says from where a finished
 * picture can be drawn; until then a photograph stands in (lib/live,
 * components/scene/Place).
 *
 * Being ready has nothing to do with being drawn: `frame` is only called while
 * the section is on screen, and `release` gives the large buffers back after.
 */
export abstract class World {
  readonly root = new THREE.Group();
  /** 0 full, 1 lower resolution, 2 smaller mirror, 3 no mirror. */
  level = 0;
  onLevel: (level: number) => void = () => {};
  /** Something is wrong with the scene itself, not with the connection. */
  onFail = () => {};
  /** Even at the lowest level this is far too slow. */
  onSlow = () => {};

  protected abstract readonly film: Post;
  protected readonly ready = new Set<Part>();
  /** A photograph lies over everything. */
  protected under = false;
  /** The camera is put where the visitor is, instead of going there. */
  protected put = false;
  /** Set by `update` when there is too much between the two to fly: the next picture is there, and this one fades into it. */
  protected leap = false;
  protected readonly size = new THREE.Vector2();
  protected readonly mirror: THREE.WebGLRenderTarget;
  private mirrorCam = new THREE.PerspectiveCamera();
  private flip = new THREE.Matrix4().makeScale(1, -1, 1);
  private eye = new THREE.PerspectiveCamera();
  /** What a first draw goes into: the film's kind of buffer, and the water's. */
  private trials: THREE.WebGLRenderTarget[];
  private equipped = false;
  private gone = false;
  private trash: { dispose(): void }[] = [];
  private stops: (() => void)[] = [];
  private got = new Map<string, Promise<unknown>>();
  private frames = 0;
  private spent = 0;
  private good = 0;
  private crawl = 0;
  private last: HTMLCanvasElement | null = null;

  constructor(
    protected gl: THREE.WebGLRenderer,
    protected scene: THREE.Scene,
    protected camera: THREE.PerspectiveCamera,
    protected tier: Tier,
    protected live: Live,
    private parts: readonly Part[],
  ) {
    const half = { type: THREE.HalfFloatType };
    this.mirror = this.keep(new THREE.WebGLRenderTarget(4, 4, { ...half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
    this.trials = [this.samples, 0].map((samples) => this.keep(new THREE.WebGLRenderTarget(16, 16, { ...half, samples })));
    this.mirrorCam.matrixAutoUpdate = this.mirrorCam.matrixWorldAutoUpdate = false;
    this.eye.layers.set(APART);
    camera.layers.enable(FLAT);
    scene.add(this.root);
  }

  /** Where the visitor is. */
  protected abstract goal(): number;
  /** Makes one part, from files to first draw. */
  protected abstract build(part: Part): Promise<void>;
  protected abstract update(dt: number, time: number): void;
  /** Another part is ready. */
  protected arrived() {}
  /** Called instead while the place can't be drawn. */
  protected rest() {}

  protected get samples() {
    return this.tier === "high" ? 4 : 2;
  }

  protected keep<T extends { dispose(): void }>(x: T) {
    if (this.gone) drop(x);
    else this.trash.push(x);
    return x;
  }

  // ---- making it ----

  /** Everything that can be seen from there is ready to be drawn. */
  readonly can = (w: number) => this.equipped && this.parts.every((p) => !spans(p, w) || this.ready.has(p));

  /** `air`: what is there wherever one stands. */
  protected begin(...air: THREE.Object3D[]) {
    this.live.can = this.can;
    this.scene.traverse((o) => void ((o as THREE.Light).isLight && o.layers.enable(APART)));
    // Whatever couldn't be fetched is tried again later, for as long as the photographs stand in.
    const see = (work: () => Promise<void>, done: () => void) =>
      this.stops.push(
        persist(async () => {
          try {
            await work();
          } catch (e) {
            if (!this.gone && !(e instanceof Unreachable)) {
              console.error("[scene]", e);
              this.onFail();
            }
            throw e;
          }
        }, done),
      );
    see(
      () => this.equip(air),
      () => void (this.equipped = true),
    );
    for (const p of this.parts)
      see(
        () => this.build(p),
        () => {
          this.ready.add(p);
          performance.mark?.(`scene:${p}`); // shows up in the browser's own profiler
          this.arrived();
        },
      );
  }

  private async equip(air: THREE.Object3D[]) {
    await this.warm(this.parts, ...air);
    await this.piece(this.parts, () => this.film.compile());
    await linked(this.gl);
    await this.piece(this.parts, () => this.film.rehearse());
  }

  /** One piece of work, when its turn has come. */
  protected piece<T>(parts: readonly Part[], work: () => T) {
    return depot.make(parts, () => {
      if (this.gone) throw new Error("no longer needed");
      return work();
    });
  }

  private once<T>(key: string, get: () => Promise<T>) {
    let p = this.got.get(key) as Promise<T> | undefined;
    if (!p) {
      this.got.set(key, (p = get()));
      p.catch(() => this.got.delete(key)); // asked for again, it is fetched again
    }
    return p;
  }

  /** A picture, on the graphics card. */
  protected map(name: string, grey = false, anisotropy = 8) {
    const parts = sharing(name);
    return this.once(name, async () => {
      const file = await depot.take(mapFile(KIT[parts[0]].dir, name, this.tier), parts);
      return depot.open(parts, async () => {
        const t = this.keep(await decodeMap(file, grey, anisotropy));
        await this.piece(parts, () => this.gl.initTexture(t));
        return t;
      });
    });
  }

  protected model(part: Part, name: string): Promise<Model> {
    return this.once(`${name}.glb`, async () => {
      const file = await depot.take(modelFile(KIT[part].dir, name, this.tier), [part]);
      return depot.open([part], async () => await this.piece([part], () => decodeModel(file)));
    });
  }

  /**
   * Everything the graphics card will need to draw these: the programs first,
   * which the driver makes side by side while the page goes on, then one draw
   * of each, a few pixels wide, which brings its geometry over. After that it
   * can come into the picture without a pause.
   */
  protected async warm(parts: readonly Part[], ...things: THREE.Object3D[]) {
    const list: THREE.Mesh[] = [];
    for (const t of things) t.traverse((o) => void (((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) && list.push(o as THREE.Mesh)));
    const first = list.filter((o, i) => list.findIndex((x) => x.material === o.material) === i);
    await Promise.all(first.map((o) => this.piece(parts, () => dry(this.gl, () => this.apart([o])))));
    await linked(this.gl);
    const loads: THREE.Mesh[][] = [];
    let n = Infinity;
    for (const o of list) {
      const own = Object.values(o.geometry.attributes)[0].count;
      if (n + own > LOAD) {
        loads.push([]);
        n = 0;
      }
      loads[loads.length - 1].push(o);
      n += own;
    }
    await Promise.all(loads.map((l) => this.piece(parts, () => this.apart(l))));
  }

  /** Draws these and nothing else. */
  private apart(list: THREE.Object3D[]) {
    const undo: (() => void)[] = [];
    for (const o of list) {
      const { mask } = o.layers;
      const { frustumCulled } = o;
      o.layers.enable(APART);
      o.frustumCulled = false;
      undo.push(() => {
        o.layers.mask = mask;
        o.frustumCulled = frustumCulled;
      });
      for (let p: THREE.Object3D | null = o; p; p = p.parent) {
        const at = p;
        if (at.visible) continue;
        at.visible = true;
        undo.push(() => void (at.visible = false));
      }
    }
    const { gl } = this;
    const old = gl.getRenderTarget();
    try {
      for (const t of this.trials) {
        gl.setRenderTarget(t);
        gl.render(this.scene, this.eye);
      }
    } finally {
      gl.setRenderTarget(old);
      undo.reverse().forEach((f) => f());
    }
  }

  // ---- showing it ----

  /** One picture, if there is one to draw. */
  frame(dt: number, time: number) {
    const { live } = this;
    this.govern(dt);
    const able = this.can(this.goal());
    this.under = live.over >= 1;
    if (this.under && !able) return this.rest();
    this.put = this.under || this.leap;
    this.leap = false;
    this.update(Math.min(dt, 0.05), time);
    this.film.render(dt);
    live.drawn++;
    if (!able) this.leap = false; // there is a photograph on its way
    else if (this.leap) this.dissolve();
  }

  /** Lays the picture just drawn over the next ones and lets it fade. Only possible now: afterwards the browser has taken it. */
  private dissolve() {
    if (this.last) return; // still fading from somewhere: this is somebody dragging the scrollbar, not a cut
    const from = this.gl.domElement;
    const c = document.createElement("canvas");
    c.width = from.width;
    c.height = from.height;
    c.className = "world-last";
    c.getContext("2d")?.drawImage(from, 0, 0);
    from.after((this.last = c));
    const gone = () => {
      c.remove();
      c.width = 0; // Safari keeps its memory otherwise
      this.last = null;
    };
    c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: "ease-in-out", fill: "forwards" }).finished.then(gone, gone);
  }

  /** The place below the water: same view, world turned upside down, at half size. */
  protected reflect() {
    const k = (this.tier === "high" ? 0.5 : 0.36) * (this.level > 1 ? 0.6 : 1);
    const w = Math.max(4, Math.round(this.size.x * k));
    const h = Math.max(4, Math.round(this.size.y * k));
    if (this.mirror.width !== w || this.mirror.height !== h) this.mirror.setSize(w, h);
    const m = this.mirrorCam;
    m.projectionMatrix.copy(this.camera.projectionMatrix);
    m.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
    m.matrixWorld.multiplyMatrices(this.flip, this.camera.matrixWorld);
    m.matrixWorldInverse.copy(m.matrixWorld).invert();
    const { gl } = this;
    const old = gl.getRenderTarget();
    gl.setRenderTarget(this.mirror);
    gl.clear();
    gl.render(this.scene, m);
    gl.setRenderTarget(old);
  }

  /** Steps quality down (and carefully back up) from measured frame times. */
  private govern(dt: number) {
    // the tab was away, or something is being made next to this: that says nothing about the device
    if (dt > 1 || depot.working()) return void (this.frames = this.spent = 0);
    this.frames++;
    this.spent += dt;
    if (this.frames < 60 && this.spent < 3) return;
    const ms = (this.spent / this.frames) * 1000;
    this.frames = this.spent = 0;
    this.crawl = this.level === 3 && ms > 90 ? this.crawl + 1 : 0;
    if (this.crawl === 2) this.onSlow();
    if (ms > 23 && this.level < 3) {
      this.level++;
      this.good = -20;
      this.onLevel(this.level);
    } else if (ms < 17.2 && this.level > 0 && ++this.good > 12) {
      this.level--;
      this.good = -60;
      this.onLevel(this.level);
    }
  }

  /** Nothing of it is on screen: the large buffers can go. The next picture takes them again. */
  release() {
    this.film.release();
    this.mirror.dispose();
  }

  stats() {
    const { memory, render, programs } = this.gl.info;
    return { geometries: memory.geometries, textures: memory.textures, triangles: render.triangles, programs: programs?.length, level: this.level, ready: [...this.ready], mirror: [this.mirror.width, this.mirror.height] };
  }

  dispose() {
    this.gone = true;
    this.stops.forEach((stop) => stop());
    if (this.live.can === this.can) Object.assign(this.live, { can: null, over: 1, drawn: 0 });
    this.last?.remove();
    this.scene.remove(this.root);
    this.film.dispose();
    this.trash.forEach(drop);
    this.trash = [];
  }
}

function drop(x: { dispose(): void }) {
  x.dispose();
  if (x instanceof THREE.Texture && x.image instanceof ImageBitmap) x.image.close(); // no-op if already released
}
