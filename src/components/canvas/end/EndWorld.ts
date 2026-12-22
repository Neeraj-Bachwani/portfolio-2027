import * as THREE from "three";
import { CALM_STOPS, endState, END_EVENT, END_SLOW_EVENT, STOP } from "@/lib/endState";
import { loadMap, loadZone, type Tier } from "../built/assets";
import * as mat from "./materials";
import { BASE, BRINK, cameraAt, H, HANG, lab, PED, receiverAt, type Pose } from "./path";
import world from "./world.json";

const { smoothstep, damp, clamp, lerp } = THREE.MathUtils;
const FLAT = 1; // not in the puddles
const FACE = Math.atan2(0.072, 0.094);
const AXLE = lab(0, -0.0655, 0.0655);
const AXIS = new THREE.Vector3(0, Math.cos(FACE), Math.sin(FACE));
const JACK_A = lab(-0.08, 0.078, 0.03);
const JACK_B = lab(-0.1105, 0, -0.006);
const LINE = lab(0.03, 0.098, 0.03);
const REST_1 = lab(-0.15, 0.075, 0.012);
const REST_2 = lab(-0.185, 0.05, 0.03);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** Metres of drop below the floor over which the room's light runs out (same curve as FADE in materials.ts). */
const left = (y: number) => Math.exp(-Math.pow(Math.max(0, H - y) / 3.1, 1.5));
const V = (n = 1) => Array.from({ length: n }, () => new THREE.Vector3());

/** Is the telephone itself still in the picture. */
const phoneSeen = (y: number) => y > H - 0.5;

/** Lab rotation order Rz(yaw) Ry(lean) Rx(tilt), written for y-up: z → y, y → -z. */
const qa = new THREE.Quaternion();
function turn(q: THREE.Quaternion, yaw: number, lean: number, tilt: number) {
  q.setFromAxisAngle(Y, yaw).multiply(qa.setFromAxisAngle(Z, -lean)).multiply(qa.setFromAxisAngle(X, tilt));
}

export class EndWorld {
  readonly root = new THREE.Group();
  readonly post = { room: 1, dark: 1, seed: 0, grain: 0, bloom: 0 };
  /** 0 full, 1 lower resolution, 2 smaller mirror, 3 no mirror. */
  level = 0;
  onLevel: (level: number) => void = () => {};

  private abort = new AbortController();
  private trash: { dispose(): void }[] = [];
  private room = new THREE.Group();
  private market = new THREE.Group();
  private street = new THREE.Group();
  private well = new THREE.Group();
  private phone = new THREE.Group();
  private hand = new THREE.Group();
  private wheel = new THREE.Group();
  private blades: THREE.Object3D[] = [];
  private line!: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lead!: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private floor!: THREE.ShaderMaterial;
  private sky!: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private dust!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private skins: THREE.MeshPhysicalMaterial[] = [];
  private handSkins: THREE.MeshPhysicalMaterial[] = [];
  private envRoom: THREE.Texture | null = null;
  private envMarket: THREE.Texture | null = null;
  private keyLight = new THREE.DirectionalLight(0xffffff, 1);
  private lamp = new THREE.PointLight(0xffa050, 0, 9, 2);
  private glow = new THREE.PointLight(0xff2a14, 0, 9, 2);
  private mirror: THREE.WebGLRenderTarget;
  private mirrorCam = new THREE.PerspectiveCamera();
  private spin = new THREE.Quaternion();
  private flip = new THREE.Matrix4().makeScale(1, -1, 1);
  private pose: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(), f: 30 };
  private bg = new THREE.Color();
  private fog = new THREE.Fog(0xffffff, 1, 100);
  private par = new THREE.Vector2();
  private lit = 0;
  private cut = false;
  private last = 0;
  private speed = 0;
  private hung = false;
  private swing = { x: 0, z: 0, y: 0, r: 0, vx: 0, vz: 0, vy: 0, vr: 0, hx: 0, hz: 0, hvx: 0, hvz: 0 };
  private lag = { x: 0, z: 0, vx: 0, vz: 0 };
  private wired = false;
  private ring = 0;
  private size = new THREE.Vector2();
  private look = new THREE.Matrix4();
  private t = V(12);
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private route = V(mat.CORD_N);
  private frames = 0;
  private spent = 0;
  private good = 0;
  private crawl = 0;

  constructor(
    private gl: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private tier: Tier,
  ) {
    this.mirror = this.keep(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true }));
    mat.shared.uMirror.value = this.mirror.texture;
    this.mirrorCam.matrixAutoUpdate = this.mirrorCam.matrixWorldAutoUpdate = false;
    camera.near = 0.06;
    camera.far = 160;
    camera.layers.enable(FLAT);
    scene.background = this.bg;
    scene.fog = this.fog;
    this.keyLight.position.set(-3, 3.3, -1.9);
    this.market.add(this.street, this.well);
    this.root.add(this.room, this.market, this.phone, this.hand, this.keyLight, this.lamp, this.glow);
    this.room.visible = this.phone.visible = this.hand.visible = this.street.visible = this.well.visible = false;
    endState.limit = 0;
    scene.add(this.root);
    void this.load();
  }

  private keep<T extends { dispose(): void }>(x: T) {
    this.trash.push(x);
    return x;
  }
  private mesh<M extends THREE.Material>(g: THREE.BufferGeometry, m: M, parent: THREE.Object3D, flat = false) {
    const o = new THREE.Mesh<THREE.BufferGeometry, M>(this.keep(g), this.keep(m));
    if (flat) o.layers.set(FLAT);
    parent.add(o);
    return o;
  }

  // ---- loading: the white room first, then everything under it ----
  private async load() {
    const { signal } = this.abort;
    const map = (n: string, grey: boolean, a?: number) => loadMap(n, this.tier, grey, signal, a, "end").then((t) => this.keep(t));
    const upload = async (ts: THREE.Texture[]) => {
      for (const t of ts) {
        this.gl.initTexture(t);
        await new Promise((r) => setTimeout(r, 12));
      }
    };
    const say = (limit: number) => {
      endState.limit = limit;
      window.dispatchEvent(new CustomEvent(END_EVENT, { detail: limit }));
    };
    try {
      const [phone, shadow, topMap] = await Promise.all([loadZone("phone", this.tier, signal, "end"), map("room_floor", false), map("room_top", false)]);
      if (signal.aborted) return;
      this.studios();
      this.makePhone(phone.scene);
      this.makeCords();
      this.makeRoom(shadow, topMap);
      await upload([shadow, topMap]);
      await this.ready(this.root);
      if (signal.aborted) return;
      this.room.visible = this.phone.visible = this.hand.visible = true;
      say(0.2445);

      const [S, V, sl, sc, fl, fc, fr, vl, vc, signs, lan] = await Promise.all([
        loadZone("S", this.tier, signal, "end"),
        loadZone("V", this.tier, signal, "end"),
        map("S_tex_l", true),
        map("S_tex_c", false, 2),
        map("S_floor_l", true),
        map("S_floor_c", false, 2),
        map("S_rough", true, 4),
        map("V_tex_l", true),
        map("V_tex_c", false, 2),
        map("signs", false),
        map("lanterns", false),
      ]);
      if (signal.aborted) return;
      const signMat = this.keep(mat.sign(signs));
      const vcMat = this.keep(mat.vertexLit());
      const fit = (parts: Record<string, THREE.Mesh>, k: string, m: THREE.Material, flat = false) => {
        const o = parts[k];
        if (!o) return;
        this.keep(o.geometry);
        o.material = m;
        if (flat) o.layers.set(FLAT);
      };
      fit(S.parts, "tex", this.keep(mat.baked(sl, sc)));
      fit(S.parts, "vc", vcMat);
      fit(S.parts, "sign", signMat);
      fit(S.parts, "floor", this.keep(mat.floor(fl, fc, fr)), true);
      fit(V.parts, "tex", this.keep(mat.baked(vl, vc)));
      fit(V.parts, "vc", vcMat, true);
      fit(V.parts, "sign", signMat);
      this.street.add(S.scene);
      this.well.add(V.scene);
      this.makeLanterns(lan);
      this.makeAir();
      this.makeFans();
      await upload([sl, sc, fl, fc, fr, vl, vc, signs, lan]);
      if (signal.aborted) return;
      await this.ready(this.market);
      if (signal.aborted) return;
      this.street.visible = this.well.visible = true;
      say(5);
    } catch (err) {
      if (signal.aborted) return;
      console.error("[end]", err);
      window.dispatchEvent(new CustomEvent(END_EVENT, { detail: -1 }));
    }
  }

  /** Compile in the background, then draw once a few pixels wide, so arriving never hitches. */
  private async ready(group: THREE.Object3D) {
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    group.traverse((o) => {
      if (!o.visible) hidden.push(o);
      if (o.frustumCulled) culled.push(o);
    });
    const show = (on: boolean) => {
      hidden.forEach((o) => (o.visible = on));
      culled.forEach((o) => (o.frustumCulled = !on));
    };
    show(true);
    const job = this.gl.compileAsync(this.scene, this.camera);
    show(false);
    await job;
    if (this.abort.signal.aborted) return;
    show(true);
    const target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: this.tier === "high" ? 4 : 2 });
    const old = this.gl.getRenderTarget();
    this.gl.setRenderTarget(target);
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(old);
    target.dispose();
    show(false);
  }

  /** Two rooms nobody sees except in the lacquer of the telephone. */
  private studios() {
    const pm = new THREE.PMREMGenerator(this.gl);
    const bin: { dispose(): void }[] = [];
    const make = (bg: [number, number, number], boxes: [number, number, number, number, number, number, number, number, number][]) => {
      const s = new THREE.Scene();
      s.background = new THREE.Color(...bg);
      for (const [x, y, z, w, h, d, r, g, b] of boxes) {
        const geo = new THREE.BoxGeometry(w, h, d);
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false });
        bin.push(geo, m);
        const o = new THREE.Mesh(geo, m);
        o.position.set(x, y, z);
        s.add(o);
      }
      const t = pm.fromScene(s, 0.012, 0.1, 60);
      this.keep(t);
      return t.texture;
    };
    // white: one large softbox, a dark flag beside it so the curves have something to say, the black pedestal below
    this.envRoom = make([0.4, 0.395, 0.385], [
      [-3.4, 4.2, -1, 1.9, 0.1, 1.9, 12, 11.8, 11.4],
      [0, 6, 0, 7, 0.1, 7, 0.75, 0.74, 0.72],
      [6, 1.2, 3, 0.1, 5, 2.4, 0.05, 0.05, 0.05],
      [-7, 1.5, 4, 0.1, 6, 1.2, 0.08, 0.08, 0.08],
      [1, 2, 8, 1.6, 3.4, 0.1, 2.4, 2.35, 2.3],
      [0, -1.2, 0, 1.3, 1, 1.3, 0.012, 0.012, 0.012],
    ]);
    // night: the shop front, two lanterns, a lamp overhead
    this.envMarket = make([0.004, 0.0022, 0.002], [
      [-1.6, -0.5, -4, 2.6, 0.9, 0.1, 2.6, 1.05, 0.32],
      [0.3, -0.5, -4, 0.9, 1.6, 0.1, 1.7, 0.85, 0.32],
      [-3, 0.6, 1.6, 0.6, 0.8, 0.6, 7, 0.4, 0.14],
      [2.4, 1.2, 2.6, 0.6, 0.8, 0.6, 7, 0.4, 0.14],
      [0.5, 1.8, 0.2, 0.42, 0.05, 0.42, 42, 25, 12],
      [0, -2.6, 2, 5, 0.05, 6, 0.03, 0.014, 0.008],
      [-1.5, 1.4, 6, 1.4, 0.7, 0.1, 0.8, 0.12, 0.06],
    ]);
    pm.dispose();
    bin.forEach((b) => b.dispose());
  }

  private makePhone(src: THREE.Object3D) {
    const skin = (color: [number, number, number], roughness: number, extra: Partial<THREE.MeshPhysicalMaterialParameters> = {}) => {
      const m = this.keep(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...color), roughness, vertexColors: true, toneMapped: false, ...extra }));
      this.skins.push(m);
      return m;
    };
    const mats: Record<string, THREE.Material> = {
      ph_red: skin([0.4, 0.0022, 0.004], 0.36, { clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.35 }),
      ph_blk: skin([0.008, 0.008, 0.009], 0.38),
      ph_rub: skin([0.006, 0.006, 0.006], 0.7),
      ph_ivo: skin([0.62, 0.55, 0.42], 0.34),
      ph_num: skin([0.012, 0.009, 0.009], 0.5),
      ph_chr: skin([0.74, 0.73, 0.71], 0.16, { metalness: 1 }),
      ph_hole: skin([0.003, 0.001, 0.001], 0.8),
    };
    this.wheel.position.copy(AXLE);
    this.phone.add(this.wheel);
    src.updateMatrixWorld(true);
    const list: THREE.Mesh[] = [];
    src.traverse((o) => o instanceof THREE.Mesh && list.push(o));
    for (const o of list) {
      const [part, m] = o.name.split("-");
      const at = part === "hand" ? this.hand : part === "wheel" ? this.wheel : this.phone;
      o.matrixWorld.decompose(o.position, o.quaternion, o.scale);
      if (part === "wheel") o.position.sub(AXLE);
      if (part === "hand") {
        const own = this.keep((mats[m] as THREE.MeshPhysicalMaterial).clone());
        this.handSkins.push(own);
        o.material = own;
      } else o.material = mats[m];
      o.frustumCulled = false;
      this.keep(o.geometry);
      at.add(o);
    }
  }

  private tube(rings: number, around: number) {
    const g = new THREE.BufferGeometry();
    const a = new Float32Array((rings + 1) * around * 2);
    const ix: number[] = [];
    for (let i = 0; i <= rings; i++)
      for (let k = 0; k < around; k++) {
        a[(i * around + k) * 2] = i / rings;
        a[(i * around + k) * 2 + 1] = (k / around) * Math.PI * 2;
        if (i < rings) {
          const p = i * around + k;
          const q = i * around + ((k + 1) % around);
          ix.push(p, q, q + around, p, q + around, p + around);
        }
      }
    g.setAttribute("aTA", new THREE.BufferAttribute(a, 2));
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((rings + 1) * around * 3), 3));
    g.setIndex(ix);
    return g;
  }
  private makeCords() {
    const hi = this.tier === "high";
    this.line = this.mesh(this.tube(hi ? 4800 : 3000, hi ? 6 : 4), mat.cord(40), this.root);
    this.lead = this.mesh(this.tube(hi ? 7200 : 4600, hi ? 7 : 4), mat.cord(100), this.root);
    this.line.frustumCulled = this.lead.frustumCulled = false;
  }

  private makeRoom(shadow: THREE.Texture, top: THREE.Texture) {
    const ped = lab(PED.x, PED.y, H);
    const g = new THREE.CircleGeometry(150, 64);
    g.rotateX(-Math.PI / 2);
    this.floor = mat.roomFloor(shadow, ped, -BRINK);
    this.mesh(g, this.floor, this.room).position.set(ped.x, H, ped.z);
    this.mesh(new THREE.BoxGeometry(PED.w, PED.h, PED.w), mat.pedestal(top), this.room).position.set(ped.x, H + PED.h / 2, ped.z);
    // behind the pedestal the floor stops: a wall, and the pedestal going on down it
    const wall = this.mesh(new THREE.PlaneGeometry(300, 20), mat.roomWall(), this.room);
    wall.rotation.y = Math.PI;
    wall.position.set(ped.x, H - 10, -BRINK);
    wall.material.uniforms.uPedX.value = ped.x;
    this.mesh(new THREE.BoxGeometry(PED.w, 20, 0.06), mat.pillar(), this.room).position.set(ped.x, H - 10, -BRINK + 0.029);
    this.sky = this.mesh(new THREE.SphereGeometry(120, 32, 16), mat.roomSky(), this.room);
    this.sky.position.set(ped.x, H, ped.z);
    this.sky.renderOrder = -2;
  }

  private makeLanterns(atlas: THREE.Texture) {
    const hi = this.tier === "high";
    for (const kind of ["R", "I"]) {
      const list = world.lanterns.map((l, i) => ({ ...l, i })).filter((l) => l.k === kind);
      const red = kind === "R";
      const Ht = red ? 0.4 : 0.56;
      const R = red ? 0.165 : 0.125;
      const n = hi ? 32 : 20;
      const rows = hi ? 60 : 30;
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], ix: number[] = [];
      const lathe = (prof: [number, number][], p: number, v: (k: number) => number) => {
        const b = pos.length / 3;
        prof.forEach(([r, y], j) => {
          const [r0, y0] = prof[Math.max(0, j - 1)];
          const [r1, y1] = prof[Math.min(prof.length - 1, j + 1)];
          const l = Math.hypot(r1 - r0, y1 - y0) || 1;
          for (let i = 0; i <= n; i++) {
            const a = (i / n) * Math.PI * 2;
            pos.push(r * Math.sin(a), y, r * Math.cos(a));
            nor.push(((y1 - y0) / l) * Math.sin(a), (r0 - r1) / l, ((y1 - y0) / l) * Math.cos(a));
            uv.push(i / n, v(j));
            part.push(p);
            if (j && i < n) {
              const c = b + j * (n + 1) + i;
              ix.push(c, c - n - 1, c - n, c, c - n, c + 1);
            }
          }
        });
      };
      const prof = (t: number) => (red ? R * (0.52 + 0.48 * Math.sin(Math.PI * (0.06 + 0.88 * t)) ** 0.62) : R * (0.8 + 0.2 * Math.sin(Math.PI * (0.04 + 0.92 * t)) ** 0.5));
      lathe(Array.from({ length: rows + 1 }, (_, j) => [prof(j / rows) * (1 - 0.022 * (j % 2)), (j / rows - 0.5) * Ht]), 0, (j) => j / rows);
      const c = R * (red ? 0.62 : 0.86);
      lathe([[c, Ht / 2 - 0.012], [c * 1.02, Ht / 2 + 0.03], [c * 0.8, Ht / 2 + 0.034], [0.002, Ht / 2 + 0.034]], 1, () => 0);
      lathe([[0.002, -Ht / 2 - 0.03], [c * 0.8, -Ht / 2 - 0.03], [c * 1.02, -Ht / 2 - 0.026], [c, -Ht / 2 + 0.012]], 1, () => 0);
      lathe([[0.0035, 0], [0.0035, 1]], 2, () => 0);
      const g = new THREE.InstancedBufferGeometry();
      const f32 = (a: number[], k: number) => new THREE.BufferAttribute(new Float32Array(a), k);
      g.setAttribute("position", f32(pos, 3));
      g.setAttribute("normal", f32(nor, 3));
      g.setAttribute("uv", f32(uv, 2));
      g.setAttribute("aPart", f32(part, 1));
      g.setIndex(ix);
      g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => l.p)), 3));
      g.setAttribute("iSet", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.s, l.c, l.t, (l.i * 0.6180339) % 1])), 4));
      g.instanceCount = list.length;
      this.mesh(g, mat.lantern(atlas, !red), this.market).frustumCulled = false;
    }
  }

  /** A quad per instance. */
  private quads(n: number) {
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute("position", q.getAttribute("position"));
    g.setAttribute("uv", q.getAttribute("uv"));
    g.instanceCount = n;
    return g;
  }
  private makeAir() {
    const inst = (a: number[], k: number) => new THREE.InstancedBufferAttribute(new Float32Array(a), k);
    const glow: [number, number, number, number, number, number, number, number][] = world.lanterns.map((l, i) => {
      const [x, y, z] = l.p;
      return l.k === "R" ? [x, y, z, 0.2, 0.011, 0.005, 1.7 * l.s, (i * 0.6180339) % 1] : [x, y, z, 0.13, 0.06, 0.02, 1.5 * l.s, (i * 0.6180339) % 1];
    });
    const at = (x: number, y: number, z: number) => [x, z, -y] as const;
    glow.push([...at(-0.7, -0.5, 1.7), 0.05, 0.018, 0.005, 5.4, 1.1], [...at(1.92, -2.92, 3.14), 0.42, 0.22, 0.08, 1.3, 1.15], [...at(1.98, -0.62, 2.36), 0.5, 0.22, 0.07, 1.0, 1.16], [...at(0.9, -0.3, 1.4), 0.03, 0.014, 0.005, 3, 1.12], [...at(0, -5, 7), 0.018, 0.002, 0.001, 11, 0.9], [...at(0, -4, 14), 0.014, 0.0016, 0.001, 12, 0.5]);
    const g = this.quads(glow.length);
    g.setAttribute("iPos", inst(glow.flatMap((l) => l.slice(0, 3)), 3));
    g.setAttribute("iCol", inst(glow.flatMap((l) => l.slice(3, 7)), 4));
    g.setAttribute("iPh", inst(glow.map((l) => l[7]), 1));
    const h = this.mesh(g, mat.halo(), this.market, true);
    h.frustumCulled = false;
    h.renderOrder = 5;
    // tea on the counter, two drains, the extractor
    const s = [
      [...at(-1.32, 0.1, 1.03), 0.12, 0.42, 0.34, 0.1, 0.3, 0.17, 0.08],
      [...at(-2.2, -4.1, 0.02), 1.3, 2.5, 0.2, 0.4, 0.045, 0.012, 0.007],
      [...at(2.15, -1.7, 0.02), 1.0, 2.0, 0.24, 0.7, 0.05, 0.022, 0.01],
      [...at(-0.9, -8.2, 0.02), 1.5, 1.9, 0.17, 0.9, 0.022, 0.006, 0.004],
    ];
    const sg = this.quads(s.length);
    sg.setAttribute("iPos", inst(s.flatMap((l) => l.slice(0, 3)), 3));
    sg.setAttribute("iSet", inst(s.flatMap((l) => l.slice(3, 7)), 4));
    sg.setAttribute("iTint", inst(s.flatMap((l) => l.slice(7, 10)), 3));
    const st = this.mesh(sg, mat.steam(), this.street, true);
    st.frustumCulled = false;
    st.renderOrder = 6;

    const n = this.tier === "high" ? 420 : 170;
    const r = (i: number, k: number) => {
      const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const dg = this.keep(new THREE.BufferGeometry());
    dg.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => r(i, 1)), 3));
    dg.setAttribute("aS", new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => r(i, 7)), 1));
    this.dust = new THREE.Points(dg, this.keep(mat.dust()));
    this.dust.frustumCulled = false;
    this.dust.layers.set(FLAT);
    this.dust.renderOrder = 7;
    this.market.add(this.dust);
  }

  private makeFans() {
    const m = this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.007, 0.006), side: THREE.DoubleSide, toneMapped: false }));
    for (const f of world.fans) {
      const p: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        const c = ([[0.05, -0.3, 0.01], [f.s * 0.44, -0.42, 0.03], [f.s * 0.44, 0.32, -0.03], [0.05, 0.4, -0.01]] as const).map(([r, q, z]) => [r * Math.cos(a + q), r * Math.sin(a + q), z]);
        for (const i of [0, 1, 2, 0, 2, 3]) p.push(...c[i]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3));
      const o = this.mesh(g, m, this.street);
      o.position.fromArray(f.p);
      o.quaternion.setFromUnitVectors(Z, new THREE.Vector3().fromArray(f.n));
      const b = new THREE.Object3D();
      o.parent!.add(b);
      b.position.copy(o.position);
      b.quaternion.copy(o.quaternion);
      b.add(o);
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      this.blades.push(o);
    }
  }

  // ---- per frame ----
  update(dtRaw: number, time: number) {
    const dt = Math.min(dtRaw, 0.05);
    this.govern(dtRaw);
    const st = endState;
    if (st.limit <= 0) return void this.bg.copy(mat.BONE); // still blank paper
    const S = mat.shared;
    const calm = st.calm;
    S.uTime.value = time;
    S.uMotion.value = calm ? 0 : 1;

    // where we are: follows the scroll, waits for loading, blanks over long jumps
    let want = Math.min(st.w, st.limit < 1 ? Math.min(st.limit, STOP.call) : st.limit);
    if (calm && want > 0.24 && want < STOP.store) want = CALM_STOPS.findLast((s) => s <= want + 0.02) ?? want;
    // Scrolling, however fast, is travelled: down, and up again through the same places. Only a page that
    // jumps (a link, the End key, the menu), or one that has left this place behind, fades instead.
    const gap = Math.abs(want - st.shown);
    const leap = Math.abs(want - this.wanted);
    this.wanted = want;
    if (calm ? gap > (want > 1 ? 0.5 : 0.045) : (leap > (want > 1.1 && st.shown > 1.1 ? 1.2 : 0.3) && gap > 0.2) || (st.left && gap > 0.05)) this.cut = true;
    if (this.cut) {
      this.lit = damp(this.lit, 0, 11, dt);
      if (this.lit < 0.03) {
        st.shown = want;
        this.cut = false;
        this.pace = 0;
        this.settle();
      }
    } else {
      if (calm) st.shown = damp(st.shown, want, 30, dt);
      else {
        // The camera has weight: it gathers speed and loses it, and never outruns what falls beside it.
        const top = lerp(want < st.shown ? 0.2 : 0.26, 1.6, smoothstep(st.shown, 0.9, 1.15)); // rising takes longer than falling
        const go = clamp((damp(st.shown, want, st.riding ? 16 : 8, dt) - st.shown) / Math.max(dt, 1e-4), -top, top);
        this.pace = st.riding ? go : damp(this.pace, go, 11, dt);
        const next = st.shown + this.pace * dt;
        const over = (want - st.shown) * (want - next) <= 0;
        if (over) this.pace = 0;
        st.shown = over ? want : next;
      }
      this.lit = damp(this.lit, st.limit > 0 ? 1 : 0, calm ? 6 : 3, dt);
    }
    const w = st.shown;
    this.speed = damp(this.speed, (w - this.last) / Math.max(dt, 1e-3), 10, dt);
    this.last = w;

    this.film(w, dt, time, calm);
    this.act(w, dt, time, calm);
    this.light(w, time, calm);
    this.reflect(w);
  }

  private film(w: number, dt: number, time: number, calm: boolean) {
    const cam = this.camera;
    const P = this.pose;
    cameraAt(w, cam.aspect, P);
    const { pointer } = endState;
    this.par.x = damp(this.par.x, calm ? 0 : pointer.x, 2.4, dt);
    this.par.y = damp(this.par.y, calm ? 0 : pointer.y, 2.4, dt);
    const amp = w < 0.24 ? 0.035 * smoothstep(w, 0.02, 0.1) : 0.09 * smoothstep(w, 0.6, 0.8);
    const right = this.t[0].crossVectors(P.d, Y).normalize();
    const up = this.t[1].crossVectors(right, P.d);
    const far = w < 0.24 ? 1.5 : 7;
    const at = this.t[2].copy(P.p).addScaledVector(P.d, far);
    const m = calm ? 0 : 1;
    // a held breath, and the shudder of falling
    const air = m * smoothstep(Math.abs(this.speed), 0.05, 0.2) * smoothstep(w, 0.27, 0.32) * (1 - smoothstep(w, 0.62, 0.7));
    const bx = m * 0.012 * Math.sin(time * 0.37) * smoothstep(w, 0.6, 0.8) + air * 0.014 * Math.sin(time * 13.1);
    const by = m * 0.009 * Math.sin(time * 0.51 + 1) * smoothstep(w, 0.6, 0.8) + air * 0.012 * Math.sin(time * 17.3);
    P.p.addScaledVector(right, this.par.x * amp + bx).addScaledVector(up, -this.par.y * amp * 0.6 + by);
    cam.position.copy(P.p);
    this.look.lookAt(P.p, at, Y);
    cam.quaternion.setFromRotationMatrix(this.look);
    const roll = m * (0.07 * Math.sin(smoothstep(w, 0.34, 0.74) * Math.PI * 2) + air * 0.006 * Math.sin(time * 7));
    cam.quaternion.multiply(this.q.setFromAxisAngle(Z, roll));
    if (Math.abs(cam.fov - P.f) > 0.001) {
      cam.fov = P.f;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    const { ear } = endState;
    ear.x = P.p.x;
    ear.y = P.p.y;
    ear.z = P.p.z;
    ear.fx = P.d.x;
    ear.fy = P.d.y;
    ear.fz = P.d.z;
  }

  /** The telephone, which stays; its receiver, which doesn't; and the cord between them. */
  private act(w: number, dt: number, time: number, calm: boolean) {
    const s = this.swing;
    const st = endState;
    const scale = lerp(1, 2.15, smoothstep(w, 0.3, 0.58));

    // ringing: the bell shakes the whole set. Held down, the receiver fights the hand.
    const near = smoothstep(w, 0.02, 0.1) * (1 - smoothstep(w, 0.226, 0.23));
    this.ring = calm ? 0 : damp(this.ring, near * (st.riding ? 0 : Math.max(st.strike, st.hold * 0.8)), st.riding ? 60 : 26, dt);
    const buzz = this.ring;
    const n1 = Math.sin(time * 151) * buzz;
    const n2 = Math.sin(time * 173 + 1) * buzz;
    turn(this.q, BASE.yaw + n1 * 0.005, 0, n2 * 0.0035);
    const phone = this.phone;
    phone.quaternion.copy(this.q);
    lab(BASE.x, BASE.y, BASE.z, phone.position);
    phone.position.y += Math.abs(n2) * 0.0007;
    phone.updateMatrixWorld(true);
    const M = phone.matrixWorld;

    // the dial winds up while the key is held, and runs back by itself
    // (only an answered call winds it: on the way back up it is already at rest)
    this.wound = st.riding ? Math.max(0, 1 - Math.max(0, w - 0.226) / 0.03) : Math.max(st.hold, this.wound - dt / 0.6);
    this.wheel.quaternion.setFromAxisAngle(AXIS, -5.55 * this.wound);

    // the end of the cord: it takes the weight, stretches, and everything keeps moving for a while
    const hang = smoothstep(w, 0.63, 0.668);
    const arrived = w > 0.662;
    if (arrived !== this.hung) {
      this.hung = arrived;
      if (arrived && !calm && this.speed > 0.01) {
        const k = clamp(this.speed / 0.1, 0.25, 1.2);
        s.vy = -1.9 * k;
        s.vx += 0.62 * k;
        s.vz += 0.22 * k;
        s.vr += 1.5 * k;
        s.hvx -= 0.9 * k;
        s.hvz += 0.5 * k;
        st.pull = k;
        st.caught++;
      }
    }
    if (calm) Object.keys(s).forEach((k) => (s[k as keyof typeof s] = 0));
    else {
      const gust = 0.045 * Math.sin(time * 0.43) + 0.03 * Math.sin(time * 0.71 + 2);
      for (let i = 0; i < 2; i++) {
        const h = dt / 2;
        const ax = -3.4 * s.x - 0.22 * s.vx + gust;
        const az = -3.4 * s.z - 0.26 * s.vz + gust * 0.4;
        s.vx += ax * h; s.vz += az * h; s.x += s.vx * h; s.z += s.vz * h;
        s.vy += (-46 * s.y - 2.7 * s.vy) * h; s.y += s.vy * h;
        s.vr += (-1.3 * s.r - 0.3 * s.vr) * h; s.r += s.vr * h;
        s.hvx += (-21 * s.hx - 1.1 * s.hvx - ax * 0.55) * h; s.hvz += (-21 * s.hz - 1.1 * s.hvz - az * 0.55) * h;
        s.hx += s.hvx * h; s.hz += s.hvz * h;
      }
    }
    st.swing.x = s.x * hang;
    st.swing.v = s.vx * hang;

    // receiver: in its cradle, lifted, over the edge, then trailing under its cord
    const o = receiverAt(w);
    const roll = o[4];
    const led = o[5];
    const pos = lab(o[1], o[2], o[3], this.t[3]);
    const fall = led * (1 - smoothstep(w, 0.6, 0.668));
    const m = calm ? 0 : 1;
    if (w < 0.23) {
      pos.y += m * (Math.abs(Math.sin(time * 151 + 0.8)) * buzz * 0.0016 + st.hold * st.hold * 0.004);
      if (calm) pos.y += st.hold * 0.004;
    }
    const hq = this.q2;
    turn(hq, BASE.yaw + n1 * 0.006 * (1 - led), 0.09 * smoothstep(w, 0.227, 0.24), roll + n2 * 0.006 * (1 - led));
    // hanging: the cord comes out of the mouthpiece end, so that end is up and the grip points down
    const ox = m * fall * (0.2 * Math.sin(w * 47) + 0.08 * Math.sin(w * 97 + 1));
    const oz = m * fall * (0.16 * Math.sin(w * 39 + 1.3));
    const yaw = lerp(2.1, 0.42, smoothstep(w, 0.27, 0.64));
    this.t[4].set(0, 1, 0).applyAxisAngle(Z, ox + (s.x / 3.1 + s.hx) * hang).applyAxisAngle(X, oz - (s.z / 3.1 + s.hz) * hang); // up, along the cord
    this.spin.setFromUnitVectors(Y, this.t[4]).multiply(this.qa.setFromAxisAngle(Y, yaw + s.r * hang)).multiply(this.qb.setFromAxisAngle(Z, -Math.PI / 2));
    hq.slerp(this.spin, led);
    const top = this.t[5].set(pos.x + s.x * hang, HANG + s.y * hang, pos.z + s.z * hang);
    const seat = this.t[6].copy(JACK_B).multiplyScalar(-scale).applyQuaternion(hq).add(top);
    const hand = this.hand;
    hand.position.copy(pos).lerp(seat, hang);
    hand.quaternion.copy(hq);
    hand.scale.setScalar(scale);
    hand.updateMatrixWorld(true);
    st.receiver.x = hand.position.x;
    st.receiver.y = hand.position.y;
    st.receiver.z = hand.position.z;

    this.cord(w, dt, M, scale, hang, calm);
    if (!this.wired) this.wire(M);
    this.line.visible = w < 0.36;
    phone.visible = w < 0.4;
  }
  private wanted = 0;
  private pace = 0;
  private wound = 0;
  private qa = new THREE.Quaternion();
  private qb = new THREE.Quaternion();

  /** From the back of the set, over the edge of the pedestal, down to the receiver. Both ends are always attached. */
  private cord(w: number, dt: number, M: THREE.Matrix4, scale: number, hang: number, calm: boolean) {
    const s = this.swing;
    const N = mat.CORD_N;
    const R = this.route;
    const A = this.t[7].copy(JACK_A).applyMatrix4(M);
    const B = this.t[8].copy(JACK_B).applyMatrix4(this.hand.matrixWorld);
    const lift = smoothstep(w, 0.227, 0.244);
    const over = smoothstep(w, 0.248, 0.272);
    const c1 = this.t[9].copy(REST_1).applyMatrix4(M);
    const c2 = this.t[10].copy(REST_2).applyMatrix4(M).lerp(this.t[11].set(B.x - 0.05, B.y - 0.11, B.z), lift);
    // the slack behind something falling: the bow of the cord lags the end of it
    const l = this.lag;
    const air = calm ? 0 : clamp(Math.abs(this.speed) / 0.09, 0, 1) * smoothstep(w, 0.27, 0.31) * (1 - smoothstep(w, 0.6, 0.66));
    l.vx += (-30 * l.x - 3 * l.vx + air * 3.4 * Math.sin(w * 61)) * dt;
    l.vz += (-30 * l.z - 3 * l.vz + air * 2.6 * Math.cos(w * 53)) * dt;
    l.x += l.vx * dt;
    l.z += l.vz * dt;
    const E = this.t[11].set(PED.x + 0.02, H + PED.h + 0.008, -BRINK - 0.012); // where it bends over the edge
    const K = 6;
    const D = E.distanceTo(B);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const u = 1 - t;
      const p = R[i].set(0, 0, 0).addScaledVector(A, u * u * u).addScaledVector(c1, 3 * u * u * t).addScaledVector(c2, 3 * u * t * t).addScaledVector(B, t * t * t);
      if (over <= 0) continue;
      const q = this.t[0];
      if (i < K) {
        // across the top of the pedestal, beside the set
        const x = i / K;
        const y = 1 - x;
        q.set(0, 0, 0).addScaledVector(A, y * y).addScaledVector(this.t[1].set((A.x + E.x) / 2 - 0.02, H + PED.h + 0.012, A.z - 0.05), 2 * y * x).addScaledVector(E, x * x);
      } else {
        const v = 1 - (i - K) / (N - 1 - K); // 1 at the edge, 0 at the receiver
        const far = 0.25 * v + 0.75 * Math.pow(v, 2.6);
        const d = far * D;
        q.copy(B).lerp(E, far);
        const bow = Math.sin(Math.PI * Math.min(1, far * 1.02)) * clamp(D / 3, 0, 1);
        q.x += l.x * bow * (0.7 + 0.5 * Math.sin(d * 1.3)) + s.x * hang * (Math.exp(-d / 3.1) - (1 - far));
        q.z += l.z * bow * (0.7 + 0.5 * Math.cos(d * 1.1)) + s.z * hang * (Math.exp(-d / 3.1) - (1 - far));
        if (D < 2) q.z -= 0.05 * Math.sin(Math.PI * far) * (1 - D / 2);
      }
      p.lerp(q, over);
    }
    const m = this.lead.material.uniforms;
    const len = this.lay(this.lead.material);
    // rows of coils: tight at rest, pulled almost straight in the fall, closing up again when it is caught
    const open = lerp(5.5, 15, hang) * (1 + clamp(s.y * 1.6, -0.5, 0.35) * hang);
    m.uTurns.value = Math.max(34 / Math.max(len, 0.2), open);
    m.uR.value = 0.0054 * lerp(1, 1.15, over) * scale;
    m.uT.value = 0.0018 * scale;
  }

  /** The line cord: off the back of the set, along the floor, and over the brink. It never moves. */
  private wire(M: THREE.Matrix4) {
    this.wired = true;
    const L = this.t[0].copy(LINE).applyMatrix4(M);
    const R = this.route;
    const N = mat.CORD_N;
    const y0 = H + 0.011;
    const px = PED.x;
    const pz = -PED.y;
    const foot = this.t[1].set(px + 0.26, y0, pz + 0.02);
    let gone = -1;
    for (let i = 0; i < N; i++) {
      const p = R[i];
      if (i < 9) {
        const x = i / 9;
        const u = 1 - x;
        p.set(0, 0, 0).addScaledVector(L, u * u * u).addScaledVector(this.t[2].set(px + 0.17, H + PED.h + 0.05, pz - 0.06), 3 * u * u * x).addScaledVector(this.t[2].set(px + 0.215, H + 0.3, pz - 0.03), 3 * u * x * x).addScaledVector(foot, x * x * x);
        continue;
      }
      const u = (i - 9) / (N - 10);
      const z = pz + 0.02 + 0.38 * Math.sin(u * 5.2) * Math.min(1, u * 5) - 0.9 * u * u * u;
      if (gone < 0 && z < -BRINK) gone = i;
      if (gone < 0) p.set(px + 0.26 + 6.5 * u, y0, z);
      else p.set(R[gone - 1].x + 0.16 + 0.02 * (i - gone), y0 - 0.12 - 0.8 * (i - gone), -BRINK - 0.03);
    }
    this.lay(this.line.material);
    this.line.material.uniforms.uTurns.value = 46;
  }

  /** Length into the control points, counted from the far end, so the coils stay put there. Returns the whole length. */
  private lay(m: THREE.ShaderMaterial) {
    const P = m.uniforms.uP.value as THREE.Vector4[];
    const R = this.route;
    let d = 0;
    for (let i = R.length - 1; i >= 0; i--) {
      if (i < R.length - 1) d += R[i].distanceTo(R[i + 1]);
      P[i].set(R[i].x, R[i].y, R[i].z, d);
    }
    return d;
  }

  private light(w: number, time: number, calm: boolean) {
    const S = mat.shared;
    const cam = this.camera;
    const above = smoothstep(cam.position.y, H - 6, H - 0.2);
    this.gl.getDrawingBufferSize(this.size);
    S.uPx.value = (Math.tan((cam.fov * Math.PI) / 360) / this.size.y) * 1.1;
    S.uOut.value = clamp((w - 3.75) / 0.95, 0, 1) * 1.05;
    S.uLight.value = 1 - smoothstep(w, 3.9, 4.75);

    this.room.visible = cam.position.y > H - 8;
    this.market.visible = endState.limit > 1 && w > 0.318;
    S.uReach.value = lerp(1.2, 9.5, smoothstep(w, 0.25, 0.3));
    S.uShow.value = clamp((w - 0.318) / 0.075, 0, 1);

    // the lacquer: studio above, less and less of it on the way down, night below
    const at = this.hand.position;
    const market = w > 0.385;
    const lamps = smoothstep(w, 0.385, 0.45) * S.uLight.value * 2.1;
    const rest = left(at.y);
    for (const m of this.skins) {
      if (m.envMap !== this.envRoom) m.envMap = this.envRoom;
    }
    const env = market ? this.envMarket : this.envRoom;
    for (const m of this.handSkins) {
      if (m.envMap !== env) m.envMap = env;
      m.envMapIntensity = market ? 0.42 + lamps : lerp(0.42, 1, rest);
    }
    this.keyLight.intensity = 1.5 * (phoneSeen(cam.position.y) ? 1 : rest);
    const flick = calm ? 1 : 1 + 0.03 * Math.sin(time * 11) * Math.sin(time * 3.7);
    const low = smoothstep(w, 0.55, 0.68) * S.uLight.value;
    this.lamp.position.set(1.92, 3.02, 2.95);
    this.lamp.intensity = 7.5 * low * flick;
    this.glow.position.set(-0.4, 3.4, 5.2);
    this.glow.intensity = (market ? 5 * smoothstep(w, 0.385, 0.43) * (1 - smoothstep(w, 0.6, 0.66)) + 2.2 * smoothstep(w, 0.6, 0.66) : 0) * S.uLight.value + 5 * low;
    if (market && w < 0.66) this.glow.position.set(at.x - 1.1, at.y + 0.8, at.z + 1.2);

    for (const c of [this.line, this.lead]) {
      const u = c.material.uniforms;
      u.uGone.value = market ? 17 : 1e3;
      if (market) {
        u.uAmb.value.setRGB(0.10, 0.03, 0.02).multiplyScalar(S.uLight.value);
        u.uKey.value.setRGB(1.3, 0.62, 0.26).multiplyScalar(0.25 + 1.3 * low);
        u.uKeyDir.value.set(0.55, 0.75, 0.1).normalize();
        u.uMist.value.copy(S.uFog.value).multiplyScalar(S.uLight.value);
        u.uMistD.value = 0.03;
      } else {
        const v = lerp(0.1, 1, left(lerp(cam.position.y, at.y, 0.5)));
        u.uAmb.value.setRGB(0.8, 0.78, 0.76).multiplyScalar(v);
        u.uKey.value.setRGB(0.95, 0.93, 0.9).multiplyScalar(v);
        u.uKeyDir.value.set(-0.62, 0.68, -0.39).normalize();
        u.uMist.value.copy(mat.BONE).multiplyScalar(left(cam.position.y));
        u.uMistD.value = 0.047 * smoothstep(cam.position.y, H - 1, H + 1);
      }
    }
    if (this.room.visible) {
      this.sky.position.copy(cam.position); // it has no distance: nothing of it may ever lie beyond what the camera sees
      this.fog.color.copy(mat.BONE).multiplyScalar(left(cam.position.y));
      this.fog.near = 9;
      this.fog.far = 38;
    } else {
      this.fog.color.copy(S.uFog.value).multiplyScalar(S.uLight.value);
      this.fog.near = 4;
      this.fog.far = 90;
    }
    this.bg.copy(S.uFog.value).multiplyScalar(0.55 * S.uLight.value);
    if (this.dust) this.dust.material.uniforms.uSize.value = this.size.y * 0.0056;

    this.post.room = above;
    this.post.dark = 1 - this.lit;
    this.post.seed = calm ? 0.37 : (Math.floor(time * 24) * 0.6180339) % 1;
    this.post.grain = 0.02 * smoothstep(w, 0, 0.05);
    this.post.bloom = 1 - above;
  }

  private reflect(w: number) {
    const S = mat.shared;
    S.uRes.value.copy(this.size);
    const on = this.level < 3 && w > 0.42 && w < 4.6 && endState.limit > 1;
    S.uMirrorOn.value = on ? 1 : 0;
    if (!on || this.post.dark > 0.995) return;
    const k = (this.tier === "high" ? 0.5 : 0.36) * (this.level > 1 ? 0.6 : 1);
    const W = Math.max(4, Math.round(this.size.x * k));
    const Hh = Math.max(4, Math.round(this.size.y * k));
    if (this.mirror.width !== W || this.mirror.height !== Hh) this.mirror.setSize(W, Hh);
    const m = this.mirrorCam;
    m.projectionMatrix.copy(this.camera.projectionMatrix);
    m.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
    m.matrixWorld.multiplyMatrices(this.flip, this.camera.matrixWorld);
    m.matrixWorldInverse.copy(m.matrixWorld).invert();
    const old = this.gl.getRenderTarget();
    const tone = this.gl.toneMapping;
    const room = this.room.visible;
    this.room.visible = false;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.setRenderTarget(this.mirror);
    this.gl.clear();
    this.gl.render(this.scene, m);
    this.gl.setRenderTarget(old);
    this.gl.toneMapping = tone;
    this.room.visible = room;
  }

  /** After a cut there is no momentum left over from where we were. */
  private settle() {
    this.last = endState.shown;
    this.speed = 0;
    this.hung = endState.shown > 0.662;
    Object.assign(this.lag, { x: 0, z: 0, vx: 0, vz: 0 });
    Object.assign(this.swing, { x: 0.05, z: 0.02, y: 0, r: 0.12, vx: 0, vz: 0, vy: 0, vr: 0, hx: 0, hz: 0, hvx: 0, hvz: 0 });
  }

  spinFans(dt: number) {
    if (endState.calm) return;
    this.blades.forEach((b, i) => b.rotateZ(dt * (i ? 1.15 : 3.4)));
  }

  /** Steps quality down (and carefully back up) from measured frame times. */
  private govern(dt: number) {
    if (dt > 1 || endState.limit < 1) return;
    this.frames++;
    this.spent += dt;
    if (this.frames < 60 && this.spent < 3) return;
    const ms = (this.spent / this.frames) * 1000;
    this.frames = this.spent = 0;
    this.crawl = this.level === 3 && ms > 90 ? this.crawl + 1 : 0;
    if (this.crawl === 2) window.dispatchEvent(new Event(END_SLOW_EVENT));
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

  stats() {
    const { memory, render } = this.gl.info;
    return { geometries: memory.geometries, textures: memory.textures, triangles: render.triangles, level: this.level, limit: endState.limit, shown: endState.shown, hang: HANG };
  }

  dispose() {
    this.abort.abort();
    this.scene.remove(this.root);
    this.scene.fog = null;
    this.scene.background = null;
    for (const t of this.trash) {
      t.dispose();
      if (t instanceof THREE.Texture && t.image instanceof ImageBitmap) t.image.close();
    }
    mat.shared.uMirror.value = null;
    endState.limit = 0;
  }
}
