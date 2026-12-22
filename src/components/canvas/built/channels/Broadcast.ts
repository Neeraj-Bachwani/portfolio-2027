import * as THREE from "three";
import { PROJECTS, type Project } from "@/content/projects";
import { depot } from "@/lib/depot";
import type { Tier } from "@/lib/device";
import { dry, linked } from "../../compile";
import { TELEVISIONS } from "../televisions";
import { Plate, type Channel } from "./channel";
import { HEAD, TAIL } from "./glsl";

const COLS = 3;
const ROWS = 2;

/** The quad lies on one cell of the sheet; v runs down, as in every picture here. */
const VERT = /* glsl */ `uniform vec2 uCell; varying vec2 vUv; void main(){ vUv = uv; vec2 s = (uCell + uv) / vec2(${COLS}., ${ROWS}.); gl_Position = vec4(s * 2. - 1., 0., 1.); }`;
/** Pictures and videos: cropped to 4:3, with the name lettered over a darker foot. */
const PICTURE = /* glsl */ `uniform sampler2D uI, uT; uniform float uFit, uName; varying vec2 vUv;
void main(){
  vec2 uv = (vUv - .5) * (uFit > 1.3333 ? vec2(1.3333 / uFit, 1.) : vec2(1., uFit / 1.3333)) + .5;
  vec3 c = texture2D(uI, uv).rgb * mix(1., 1. - .8 * smoothstep(.55, .95, vUv.y), uName);
  gl_FragColor = vec4(mix(c, vec3(.72, .78, .84), texture2D(uT, vUv).r * uName), 1.);
}`;

/** One small piece of preparation, when it is the cairn's turn (lib/depot). */
const piece = <T>(work: () => T) => depot.make(["C"], work);

type Air = { cell: THREE.Mesh; mat: THREE.ShaderMaterial; channel?: Channel; video?: HTMLVideoElement; offset: number; shown: number };

/**
 * The transmitter. Draws the five programmes into one sheet that the glass of
 * the televisions reads (materials.ts, tubeMaterial). Every programme keeps
 * its own picture rate, and nothing is drawn unless a picture is due.
 */
export class Broadcast {
  readonly sheet: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad = new THREE.PlaneGeometry(1, 1);
  private air: (Air | null)[] = PROJECTS.map(() => null);
  private trash: { dispose(): void }[] = [];
  private clock = 0;
  private w: number;
  private dead = false;

  constructor(
    private gl: THREE.WebGLRenderer,
    tier: Tier,
  ) {
    this.w = tier === "high" ? 1024 : 512;
    this.sheet = new THREE.WebGLRenderTarget(this.w * COLS, this.w * 0.75 * ROWS, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 12 });
    this.trash.push(this.sheet, this.quad);
  }

  /** Resolves when every television has something to show. Called again, it only sees to those that don't. */
  async load() {
    await Plate.fonts();
    await Promise.all(PROJECTS.map((p, i) => this.air[i] ?? this.tune(p, i)));
    const each = (work: (draw: () => void) => void) => Promise.all(this.air.map((a) => a && piece(() => this.dead || work(() => this.draw((x) => x === a)))));
    await each((draw) => dry(this.gl, draw));
    await linked(this.gl);
    await each((draw) => draw());
  }

  private async tune(p: Project, i: number) {
    const { motion, still } = p.screen;
    try {
      if (motion?.kind === "program") {
        const { default: channel } = await depot.fetch(["C"], motion.load);
        return await piece(() => this.program(p, i, channel));
      }
      if (motion?.kind === "video") return await this.video(p, i, motion.src);
    } catch (err) {
      console.warn(`[built] ${p.id}: showing the still`, err);
    }
    try {
      const t = await new THREE.TextureLoader().loadAsync(still);
      this.picture(p, i, t, t.image.width / t.image.height);
    } catch (err) {
      console.warn(`[built] ${p.id}: no picture`, err); // a dark tube, not a broken shrine
    }
  }

  private program(p: Project, i: number, channel: Channel) {
    if (this.dead) return;
    const plate = new Plate(this.w);
    channel.letter(plate, p.name);
    this.add(i, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: HEAD + channel.art + TAIL, uniforms: { uP: { value: channel.hold }, uF: { value: 0 }, uPx: { value: 3 / (this.w * 0.75) }, uT: { value: this.ink(plate) }, uGrain: { value: channel.grain }, uNil: { value: 0 } } }), { channel });
  }

  private async video(p: Project, i: number, src: string) {
    const v = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "auto", src });
    await new Promise<void>((ok, no) => {
      v.onloadeddata = () => ok();
      v.onerror = () => no(new Error(`${src} can't be played: ${v.error?.message || `code ${v.error?.code}`}`));
    });
    this.picture(p, i, new THREE.VideoTexture(v), v.videoWidth / v.videoHeight, v);
  }

  private picture(p: Project, i: number, t: THREE.Texture, ratio: number, video?: HTMLVideoElement) {
    if (this.dead) return t.dispose();
    this.trash.push(t);
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    const plate = new Plate(this.w);
    if (!p.screen.lettered) plate.fit(p.name.toUpperCase(), 0.22, 2.74, 3.56, 0.56);
    this.add(i, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: PICTURE, uniforms: { uI: { value: t }, uT: { value: this.ink(plate) }, uFit: { value: ratio }, uName: { value: p.screen.lettered ? 0 : 1 } } }), { video });
  }

  private ink(plate: Plate) {
    const t = new THREE.CanvasTexture(plate.canvas);
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    this.trash.push(t);
    return t;
  }

  private add(i: number, mat: THREE.ShaderMaterial, rest: Pick<Air, "channel" | "video">) {
    if (this.dead || this.air[i]) return mat.dispose();
    const { tube } = TELEVISIONS[i];
    Object.assign(mat.uniforms, { uCell: { value: new THREE.Vector2(tube % COLS, Math.floor(tube / COLS)) } });
    Object.assign(mat, { depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const cell = new THREE.Mesh(this.quad, mat);
    cell.frustumCulled = false;
    this.scene.add(cell);
    this.trash.push(mat);
    this.air[i] = { cell, mat, offset: i * 0.37, shown: -1, ...rest };
  }

  /**
   * @param on     the cairn is in view
   * @param still  reduced motion: hold one picture of each programme
   * @param only   a set the camera is close to; the others are dark then
   * @param thrift slow device: half the picture rate
   */
  update(dt: number, on: boolean, still: boolean, only: number, thrift: boolean) {
    for (const a of this.air) {
      if (!a?.video) continue;
      if (on && !still && a.video.paused) void a.video.play().catch(() => {});
      else if ((!on || still) && !a.video.paused) a.video.pause();
    }
    if (!on) return;
    if (!still) this.clock += dt;
    this.draw((a, i) => {
      if (only >= 0 && i !== only) return false;
      const c = a.channel;
      const total = c ? Math.round(c.loop * c.fps) : 0;
      let n = 0;
      if (c && !still) {
        n = Math.floor((this.clock / c.loop + a.offset) * total);
        if (thrift) n -= n % 2;
      } else if (a.video && !still) n = Math.floor(this.clock * 24);
      else n = -2;
      if (n === a.shown) return false;
      a.shown = n;
      if (c) {
        a.mat.uniforms.uP.value = still ? c.hold : (n % total) / total;
        a.mat.uniforms.uF.value = still ? 0 : n % total;
      }
      return true;
    });
  }

  /** One pass for every picture that is due, so the smaller sizes are also made once. */
  private draw(due: (a: Air, i: number) => boolean) {
    let any = false;
    this.air.forEach((a, i) => {
      if (a) any = (a.cell.visible = due(a, i)) || any;
    });
    if (!any) return;
    const { gl } = this;
    const target = gl.getRenderTarget();
    const clear = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(this.sheet);
    gl.render(this.scene, this.camera);
    gl.setRenderTarget(target);
    gl.autoClear = clear;
  }

  /** Development: show one moment of every programme. */
  seek(p: number | null) {
    this.draw((a) => {
      if (!a.channel) return false;
      const q = p ?? a.channel.hold;
      a.shown = -3;
      a.mat.uniforms.uP.value = q;
      a.mat.uniforms.uF.value = Math.floor(q * a.channel.loop * a.channel.fps);
      return true;
    });
  }

  dispose() {
    this.dead = true;
    for (const a of this.air) {
      if (!a?.video) continue;
      a.video.pause();
      a.video.removeAttribute("src");
      a.video.load();
    }
    this.trash.forEach((t) => t.dispose());
  }
}
