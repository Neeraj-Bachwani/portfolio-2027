import * as THREE from "three";
import { builtDom, builtState, BUILT_ROOM_EVENT, BUILT_SLOW_EVENT, CAIRN_RANGE } from "@/lib/builtState";
import { loadMap, loadZone, type Tier, type ZoneId } from "./assets";
import { Broadcast } from "./channels/Broadcast";
import * as mat from "./materials";
import { TELEVISIONS } from "./televisions";
import { fitFov, LAMPS, samplePath, screenPose, SCREENS, ZONES, type Pose } from "./path";

const { smoothstep, damp, clamp, lerp } = THREE.MathUtils;

/** Which rooms exist for the camera at a given progress (nothing is drawn that can't be seen). */
const SPAN: Record<ZoneId, [number, number]> = { T: [-1, 0.32], P: [-1, 0.63], H: [0.3, 2], C: [0.3, 0.9], R: [0.5, 2] };
/** How far the camera may go once a loading step is done. */
const STEPS: { zones: ZoneId[]; limit: number }[] = [
  { zones: ["T"], limit: 0.2 },
  { zones: ["P"], limit: 0.47 },
  { zones: ["H", "C"], limit: 0.8 },
  { zones: ["R"], limit: 1 },
];
const FOG: Record<ZoneId, [number, number, number, number]> = {
  T: [0.0095, 0.006, 0.0085, 0.03],
  P: [0.026, 0.0021, 0.0012, 0.045],
  H: [0.013, 0.0019, 0.0013, 0.03],
  C: [0.013, 0.0019, 0.0013, 0.03],
  R: [0.105, 0.09, 0.079, 0.034],
};
/** Room, then x / height / depth in that room, size, colour. */
const AIR: [string, number, number, number, number, number, number, number][] = [
  ["C", -0.2, 4.2, 2.2, 8, 0.055, 0.0035, 0.0012],
  ["C", 0.2, 2.6, 1.6, 5, 0.026, 0.003, 0.002],
  ["T", 0, 3.1, 5.5, 6, 0.05, 0.003, 0.001],
  ["T", -3.1, 2.1, -0.6, 4, 0.05, 0.003, 0.001],
  ["T", 3.1, 2.1, -0.6, 4, 0.05, 0.003, 0.001],
];
const FLAT = 1; // layer of things the wet floor does not reflect

type Zone = { group: THREE.Group; fog: mat.ZoneFog; ready: number };

export class BuiltWorld {
  readonly root = new THREE.Group();
  readonly post = { white: 0, dark: 1, seed: 0 };
  /** 0 full, 1 lower resolution, 2 smaller mirror, 3 no mirror. */
  level = 0;
  onLevel: (level: number) => void = () => {};

  private zones = new Map<ZoneId, Zone>();
  private mirror: THREE.WebGLRenderTarget;
  readonly broadcast: Broadcast;
  private mirrorCam = new THREE.PerspectiveCamera();
  private flip = new THREE.Matrix4().makeScale(1, -1, 1);
  private abort = new AbortController();
  private trash: { dispose(): void }[] = [];
  private limit = 0;
  private lit = 0;
  private cut = 0; // 1 while dipping to black to skip a long distance
  private power = 0;
  private lean = 0;
  private tune = 0;
  private tuned = -1;
  private held = -1; // reduced motion: the screen shown now, changed only while the picture is dark
  private crawl = 0;
  private par = new THREE.Vector2();
  private pose: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(), f: 43 };
  private lead: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1), f: 34 };
  private goal: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1), f: 34 };
  private hasLead = false;
  private inRoom = false;
  private bg = new THREE.Color();
  private dust: THREE.Points;
  private halos: THREE.Mesh;
  private frames = 0;
  private spent = 0;
  private good = 0;
  private v = new THREE.Vector3();
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private look = new THREE.Matrix4();
  private size = new THREE.Vector2();
  private static UP = new THREE.Vector3(0, 1, 0);

  constructor(
    private gl: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private tier: Tier,
  ) {
    this.mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true });
    this.broadcast = new Broadcast(gl, tier);
    this.trash.push(this.mirror, this.broadcast);
    mat.shared.uMirror.value = this.mirror.texture;
    mat.shared.uMirrorOn.value = 1;
        this.mirrorCam.matrixAutoUpdate = this.mirrorCam.matrixWorldAutoUpdate = false;
    camera.near = 0.08;
    camera.far = 120;
    camera.layers.enable(FLAT);
    for (const z of "TPHCR" as unknown as Iterable<ZoneId>) {
      const [r, g, b, d] = FOG[z];
      const group = new THREE.Group();
      group.visible = false;
      this.root.add(group);
      this.zones.set(z, { group, ready: 0, fog: { uFog: { value: new THREE.Color(r, g, b) }, uFogD: { value: d }, uReveal: { value: 0 } } });
    }
    this.skies();
    this.halos = this.makeHalos();
    this.dust = this.makeDust(tier === "high" ? 520 : 200);
    this.root.add(this.halos, this.dust);
    scene.add(this.root);
    void this.load();
  }

  private keep<T extends { dispose(): void }>(x: T) {
    this.trash.push(x);
    return x;
  }

  private skies() {
    const T = this.zones.get("T")!;
    const R = this.zones.get("R")!;
    const night = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(70, 20)), this.keep(mat.skyMaterial(T.fog, new THREE.Color(0.026, 0.036, 0.058), new THREE.Color(0.0038, 0.0032, 0.0046), 17)));
    night.position.set(0, 13.8, -12);
    T.group.add(night);
    const beyond = new THREE.Group();
    beyond.position.copy(ZONES.R.p);
    beyond.rotation.y = ZONES.R.rz;
    const day = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(130, 60)), this.keep(mat.skyMaterial(R.fog, new THREE.Color(1.15, 1.02, 0.9), new THREE.Color(0.085, 0.073, 0.064), 26)));
    day.position.set(0, 7.4, -19);
    beyond.add(day);
    R.group.add(beyond);
  }

  private makeHalos() {
    const g = this.keep(new THREE.InstancedBufferGeometry());
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute("position", q.getAttribute("position"));
    g.setAttribute("uv", q.getAttribute("uv"));
    const pos: number[] = [];
    const col: number[] = [];
    for (const l of LAMPS) {
      pos.push(l.p.x, l.p.y, l.p.z);
      if (l.amber) col.push(0.34, 0.075, 0.014, 2.3);
      else col.push(0.3, 0.018, 0.007, 2.6);
    }
    // lit haze that no single lamp explains: around the cairn, under the first gate, down the passage
    for (const [z, x, y, d, s, r, gr, b] of AIR) {
      const o = ZONES[z];
      const c = Math.cos(o.rz);
      const n = Math.sin(o.rz);
      pos.push(o.p.x + x * c + -d * n, y, o.p.z - x * n - d * c);
      col.push(r, gr, b, s);
    }
    g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("iCol", new THREE.InstancedBufferAttribute(new Float32Array(col), 4));
    g.instanceCount = LAMPS.length + AIR.length;
    const m = new THREE.Mesh(g, this.keep(mat.haloMaterial()));
    m.frustumCulled = false;
    m.layers.set(FLAT);
    m.renderOrder = 5;
    m.visible = false;
    return m;
  }

  private makeDust(n: number) {
    const g = this.keep(new THREE.BufferGeometry());
    // deterministic scatter
    const r = (i: number, k: number) => {
      const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
    g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => r(i, 1)), 3));
    g.setAttribute("aS", new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => r(i, 7)), 1));
    const p = new THREE.Points(g, this.keep(mat.dustMaterial()));
    p.frustumCulled = false;
    p.layers.set(FLAT);
    p.renderOrder = 6;
    return p;
  }

  // ---- progressive loading: room by room, in walking order ----
  private async load() {
    const { signal } = this.abort;
    const map = (n: string, grey: boolean, a?: number) => loadMap(n, this.tier, grey, signal, a).then((t) => this.keep(t));
    // the cairn's pictures are only needed there; the small set atlas is on the first televisions
    const screens = map("screens", false);
    const programmes = this.broadcast.load();
    const prints = map("prints", true);
    try {
      for (const step of STEPS) {
        await Promise.all(step.zones.map((z) => this.loadRoom(z, map, screens, programmes, prints)));
        if (signal.aborted) return;
        this.limit = step.limit;
        window.dispatchEvent(new CustomEvent(BUILT_ROOM_EVENT, { detail: step.limit }));
      }
    } catch (err) {
      if (!signal.aborted) {
        console.error("[built]", err);
        window.dispatchEvent(new CustomEvent(BUILT_ROOM_EVENT, { detail: -1 }));
      }
    }
  }

  private async loadRoom(
    z: ZoneId,
    map: (n: string, grey: boolean, a?: number) => Promise<THREE.Texture>,
    screens: Promise<THREE.Texture>,
    programmes: Promise<void>,
    prints: Promise<THREE.Texture>,
  ) {
    const { fog, group } = this.zones.get(z)!;
    const [{ scene, parts }, l, c, fl, fc, fr, s, pl, pc, tv, , pr] = await Promise.all([
      loadZone(z, this.tier, this.abort.signal),
      map(`${z}_tex_l`, true),
      map(`${z}_tex_c`, false, 2),
      z === "C" ? null : map(`${z}_floor_l`, true),
      z === "C" ? null : map(`${z}_floor_c`, false, 2),
      z === "C" ? null : map(`${z}_rough`, true, 4),
      z === "C" ? map("C_screen_l", true, 2) : null,
      z === "H" ? map("H_paper_l", true) : null,
      z === "H" ? map("H_paper_c", false, 2) : null,
      screens,
      z === "C" ? programmes : null,
      prints,
    ]);
    if (this.abort.signal.aborted) return;
    const set = (k: string, m: THREE.Material | null, flat = false) => {
      const mesh = parts[k];
      if (!mesh || !m) return;
      this.keep(mesh.geometry);
      mesh.material = this.keep(m);
      if (flat) mesh.layers.set(FLAT);
    };
    set("tex", mat.bakedMaterial(fog, l, c, s ?? undefined, z === "P" ? 1.35 : 1));
    set("vc", mat.vertexLitMaterial(fog), true);
    set("print", mat.printMaterial(fog, pr, z === "R" ? new THREE.Color(1, 0.13, 0.08) : z === "P" ? new THREE.Color(1.35, 1.35, 1.35) : undefined));
    set("tube", mat.tubeMaterial(fog, tv, this.broadcast.sheet.texture, z === "C"));
    if (fl && fc && fr) set("floor", mat.floorMaterial(fog, fl, fc, fr, true), true);
    if (pl && pc) set("paper", mat.paperMaterial(fog, pl, pc));

    // Upload one texture per frame and compile in the background, so arriving never hitches.
    for (const t of [l, c, fl, fc, fr, s, pl, pc, tv, pr]) {
      if (!t) continue;
      this.gl.initTexture(t);
      await new Promise((r) => setTimeout(r, 12));
      if (this.abort.signal.aborted) return;
    }
    const zone = this.zones.get(z)!;
    group.add(scene);
    const was = group.visible;
    group.visible = true;
    await this.gl.compileAsync(group, this.camera, this.scene);
    group.visible = was;
    if (this.abort.signal.aborted) return;
    this.warm(group);
    zone.ready = 1;
  }

  /** Draws a new room once, a few pixels wide: buffers and pipelines are then ready before anyone walks in. */
  private warm(group: THREE.Group) {
    const target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: this.tier === "high" ? 4 : 2 });
    const shown = this.root.children.map((c) => c.visible);
    const culled: THREE.Object3D[] = [];
    this.root.children.forEach((c) => (c.visible = c === group));
    group.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      o.frustumCulled = false;
    });
    const old = this.gl.getRenderTarget();
    this.gl.setRenderTarget(target);
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(old);
    culled.forEach((o) => (o.frustumCulled = true));
    this.root.children.forEach((c, i) => (c.visible = shown[i]));
    target.dispose();
  }

  // ---- per frame ----
  update(dtRaw: number, time: number) {
    const dt = Math.min(dtRaw, 0.05);
    this.govern(dtRaw);
    const st = builtState;
    const S = mat.shared;
    const cam = this.camera;
    S.uTime.value = time;
    const calm = st.calm;
    S.uMotion.value = calm ? 0 : 1;

    // progress: follows the scroll, waits for rooms, and cuts through black over long jumps
    const want = Math.min(st.scroll, this.limit);
    const gap = want - st.shown;
    if (Math.abs(gap) > (calm ? 0.08 : 0.2)) this.cut = 1; // calm: a page jump fades instead of flying
    if (calm && this.held !== st.focus) this.cut = 1;
    if (!calm) this.held = st.focus;
    if (this.cut) {
      this.lit = damp(this.lit, 0, 12, dt);
      if (this.lit < 0.03) {
        st.shown = want;
        this.held = st.focus;
        this.cut = 0;
      }
    } else {
      const step = damp(st.shown, want, calm ? 30 : 9, dt) - st.shown;
      st.shown += calm ? step : clamp(step, -0.24 * dt, 0.24 * dt);
      this.lit = damp(this.lit, this.limit > 0 ? 1 : 0, calm ? 6 : 2.6, dt);
    }
    st.waiting = this.limit < 1 && st.scroll > this.limit - 0.02;
    const w = st.shown;

    for (const [z, zone] of this.zones) {
      zone.group.visible = !!zone.ready && w > SPAN[z][0] && w < SPAN[z][1];
      zone.fog.uReveal.value = damp(zone.fog.uReveal.value, zone.ready, 2.2, dt);
    }
    this.halos.visible = this.zones.get("T")!.ready === 1;

    // the cairn wakes up when someone comes near
    const wake = w > 0.535 ? 1 : w < 0.48 ? 0 : Math.sign(this.power);
    this.power = calm ? 1 : clamp(this.power + (wake ? 0.42 : -0.9) * dt, 0, 1); // calm: already on, so no switch-on flash
    S.uPower.value = st.power = this.power;
    let any = 0;
    for (let i = 0; i < 5; i++) {
      const on = st.hover === i || st.focus === i ? 1 : 0;
      any = Math.max(any, on);
      const { tube } = TELEVISIONS[i];
      S.uHover.value[tube] = damp(S.uHover.value[tube], on, 9, dt);
    }
    S.uAnyHover.value = damp(S.uAnyHover.value, any, 7, dt);

    // camera
    const aspect = cam.aspect;
    samplePath(w, this.pose);
    const P = this.pose;
    P.f = fitFov(P.f, aspect);
    // a tall frame needs one more step back to hold the whole gate
    if (aspect < 0.8) P.p.addScaledVector(P.d, -1.6 * smoothstep(w, 0.89, 0.93) * (1 - smoothstep(w, 0.95, 1)));
    const focus = this.held;
    if (focus >= 0) {
      screenPose(focus, aspect, this.goal);
      if (!this.hasLead || calm) {
        this.lead.p.copy(this.goal.p);
        this.lead.d.copy(this.goal.d);
        this.lead.f = this.goal.f;
        this.hasLead = true;
      }
      const k = 1 - Math.exp(-4.2 * dt);
      this.lead.p.lerp(this.goal.p, k);
      this.lead.d.lerp(this.goal.d, k).normalize();
      this.lead.f = lerp(this.lead.f, this.goal.f, k);
    }
    this.lean = calm ? (focus >= 0 ? 1 : 0) : damp(this.lean, focus >= 0 ? 1 : 0, 3.4, dt);
    S.uLean.value = this.lean;
    // for the typography: how settled the view is, and the moment of lost signal between two channels
    const away = focus >= 0 ? this.lead.p.distanceTo(this.goal.p) : 9;
    st.arrive = st.focus >= 0 && focus === st.focus && !this.cut ? this.lean * clamp(1 - away / 1.4, 0, 1) : 0;
    if (this.tuned !== st.focus) {
      this.tuned = st.focus;
      this.tune = calm ? 0 : 0.85;
    }
    this.tune = calm ? 0 : damp(this.tune, 0, 5.5, dt);
    S.uTune.value = calm ? 0 : Math.max(this.tune, st.detune);
    if (this.lean < 0.002) this.hasLead = false;
    if (this.hasLead) {
      const e = this.lean * this.lean * (3 - 2 * this.lean);
      P.p.lerp(this.lead.p, e);
      P.d.lerp(this.lead.d, e).normalize();
      P.f = lerp(P.f, this.lead.f, e);
    }
    this.par.x = calm ? 0 : damp(this.par.x, st.pointer.x, 2.4, dt);
    this.par.y = calm ? 0 : damp(this.par.y, st.pointer.y, 2.4, dt);
    this.look.lookAt(this.v.set(0, 0, 0), P.d, BuiltWorld.UP);
    cam.quaternion.setFromRotationMatrix(this.look);
    this.right.setFromMatrixColumn(this.look, 0);
    this.up.setFromMatrixColumn(this.look, 1);
    // the head moves a hand's width; the gaze stays on the subject
    const amp = 1 - 0.75 * this.lean;
    cam.position.copy(P.p).addScaledVector(this.right, this.par.x * 0.11 * amp).addScaledVector(this.up, -this.par.y * 0.045 * amp);
    if (cam.position.y < 0.24) cam.position.y = 0.24;
    this.v.copy(P.p).addScaledVector(P.d, 5.5);
    this.look.lookAt(cam.position, this.v, BuiltWorld.UP);
    cam.quaternion.setFromRotationMatrix(this.look);
    if (Math.abs(cam.fov - P.f) > 0.001) {
      cam.fov = P.f;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    cam.getWorldDirection(this.v);
    Object.assign(st.ear, { x: cam.position.x, y: cam.position.y, z: cam.position.z, fx: this.v.x, fy: this.v.y, fz: this.v.z });

    // air
    const r = smoothstep(w, 0.8, 0.9);
    const p = smoothstep(w, 0.24, 0.34) * (1 - smoothstep(w, 0.55, 0.62));
    this.bg.setRGB(lerp(0.0048 + p * 0.02, 0.085, r), lerp(0.003, 0.073, r), lerp(0.004 - p * 0.003, 0.064, r));
    this.scene.background = this.bg;
    const du = (this.dust.material as THREE.ShaderMaterial).uniforms;
    this.gl.getDrawingBufferSize(this.size);
    du.uSize.value = this.size.y * 0.0062;
    du.uTint.value.setRGB(lerp(0.5, 0.22, r), lerp(0.1 + 0.1 * (1 - p), 0.2, r), lerp(0.05 + 0.1 * (1 - p), 0.18, r)).multiplyScalar(0.55);

    this.post.dark = 1 - this.lit * smoothstep(st.scroll, -0.05, 0.02);
    this.post.white = smoothstep(w, 0.955, 0.996);
    this.post.seed = calm ? 0.37 : (Math.floor(time * 24) * 0.6180339) % 1; // calm: the grain is a still print

    const C = this.zones.get("C")!;
    this.broadcast.update(dt, C.group.visible && this.power > 0, calm, this.lean > 0.9 ? this.held : -1, this.level > 1);
    this.reflect();
    this.pin(w);
  }

  /** The room below the water: same view, world turned upside down, at half size. */
  private reflect() {
    const S = mat.shared;
    S.uRes.value.copy(this.size);
    S.uMirrorOn.value = this.level < 3 ? 1 : 0;
    if (this.level >= 3 || this.post.dark > 0.995) return;
    const k = (this.tier === "high" ? 0.5 : 0.36) * (this.level > 1 ? 0.6 : 1);
    const w = Math.max(4, Math.round(this.size.x * k));
    const h = Math.max(4, Math.round(this.size.y * k));
    if (this.mirror.width !== w || this.mirror.height !== h) this.mirror.setSize(w, h);
    const m = this.mirrorCam;
    m.projectionMatrix.copy(this.camera.projectionMatrix);
    m.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
    m.matrixWorld.multiplyMatrices(this.flip, this.camera.matrixWorld);
    m.matrixWorldInverse.copy(m.matrixWorld).invert();
    const old = this.gl.getRenderTarget();
    const tone = this.gl.toneMapping;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.setRenderTarget(this.mirror);
    this.gl.clear();
    this.gl.render(this.scene, m);
    this.gl.setRenderTarget(old);
    this.gl.toneMapping = tone;
  }

  /** Keeps the real buttons on top of the five televisions. */
  private pin(w: number) {
    const inside = w > CAIRN_RANGE[0] && w < CAIRN_RANGE[1] && this.limit >= 0.8 && this.power > 0.6;
    if (inside !== this.inRoom) {
      this.inRoom = inside;
      window.dispatchEvent(new CustomEvent("built:cairn", { detail: inside }));
    }
    if (!inside) return;
    const el = this.gl.domElement;
    const W = el.clientWidth;
    const H = el.clientHeight;
    SCREENS.forEach((s, i) => {
      const box = builtDom.screens[i];
      if (!box) return;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let k = 0; k < 4; k++) {
        this.v.copy(s.c).addScaledVector(s.r, (k & 1 ? 0.5 : -0.5) * s.w).addScaledVector(s.u, (k & 2 ? 0.5 : -0.5) * s.h).project(this.camera);
        const x = (this.v.x * 0.5 + 0.5) * W;
        const y = (0.5 - this.v.y * 0.5) * H;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      if (i === this.held) Object.assign(builtState.glass, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      box.style.transform = `translate(${x0.toFixed(1)}px,${y0.toFixed(1)}px)`;
      box.style.width = `${(x1 - x0).toFixed(1)}px`;
      box.style.height = `${(y1 - y0).toFixed(1)}px`;
    });
  }

  /** Steps quality down (and carefully back up) from measured frame times. */
  private govern(dt: number) {
    if (dt > 1 || this.limit < 1) return; // longer: the tab was away
    this.frames++;
    this.spent += dt;
    if (this.frames < 60 && this.spent < 3) return;
    const ms = (this.spent / this.frames) * 1000;
    this.frames = this.spent = 0;
    this.crawl = this.level === 3 && ms > 90 ? this.crawl + 1 : 0;
    if (this.crawl === 2) window.dispatchEvent(new Event(BUILT_SLOW_EVENT));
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
    const i = this.gl.info;
    return { geometries: i.memory.geometries, textures: i.memory.textures, level: this.level, limit: this.limit, shown: builtState.shown, mirror: [this.mirror.width, this.mirror.height] };
  }

  dispose() {
    this.abort.abort();
    this.scene.remove(this.root);
    for (const t of this.trash) {
      t.dispose();
      if (t instanceof THREE.Texture && t.image instanceof ImageBitmap) t.image.close(); // no-op if already released
    }
    mat.shared.uMirror.value = null;
    if (this.inRoom) window.dispatchEvent(new CustomEvent("built:cairn", { detail: false }));
  }
}
