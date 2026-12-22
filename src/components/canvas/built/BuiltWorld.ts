import { BlendFunction, BloomEffect, EffectPass } from "postprocessing";
import * as THREE from "three";
import { builtDom, builtState, CAIRN_RANGE } from "@/lib/builtState";
import type { Tier } from "@/lib/device";
import { SHRINE, spans, type Part } from "@/lib/scenery";
import { Post } from "../Post";
import { FLAT, World } from "../World";
import { Broadcast } from "./channels/Broadcast";
import { GradeEffect } from "./GradeEffect";
import * as mat from "./materials";
import { TELEVISIONS } from "./televisions";
import { fitFov, LAMPS, samplePath, screenPose, SCREENS, ZONES, type Pose } from "./path";

const { smoothstep, damp, clamp, lerp } = THREE.MathUtils;

type ZoneId = "T" | "P" | "H" | "C" | "R";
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

type Zone = { group: THREE.Group; fog: mat.ZoneFog };

export class BuiltWorld extends World {
  private post = { white: 0, dark: 1, seed: 0 };
  private grade = new GradeEffect();
  protected readonly film: Post;
  private zones = new Map<ZoneId, Zone>();
  readonly broadcast: Broadcast;
  private wanted = 0;
  private lit = 0;
  private cut = 0; // 1 while dipping to black between two channels (reduced motion)
  private power = 0;
  private lean = 0;
  private tune = 0;
  private tuned = -1;
  private held = -1; // reduced motion: the screen shown now, changed only while the picture is dark
  private par = new THREE.Vector2();
  private pose: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(), f: 43 };
  private lead: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1), f: 34 };
  private close: Pose = { p: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1), f: 34 };
  private hasLead = false;
  private inRoom = false;
  private bg = new THREE.Color();
  private dust: THREE.Points;
  private halos: THREE.Mesh;
  private v = new THREE.Vector3();
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private look = new THREE.Matrix4();
  private static UP = new THREE.Vector3(0, 1, 0);

  constructor(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, tier: Tier) {
    super(gl, scene, camera, tier, builtState.live, SHRINE);
    const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 0.85, luminanceSmoothing: 0.35, intensity: tier === "high" ? 0.5 : 0.42, radius: 0.72 });
    this.film = new Post(gl, scene, camera, [new EffectPass(camera, bloom, this.grade)], this.samples);
    this.broadcast = this.keep(new Broadcast(gl, tier));
    mat.shared.uMirror.value = this.mirror.texture;
    mat.shared.uMirrorOn.value = 1;
    camera.near = 0.08;
    camera.far = 120;
    for (const z of "TPHCR" as unknown as Iterable<ZoneId>) {
      const [r, g, b, d] = FOG[z];
      const group = new THREE.Group();
      group.visible = false;
      this.root.add(group);
      this.zones.set(z, { group, fog: { uFog: { value: new THREE.Color(r, g, b) }, uFogD: { value: d }, uReveal: { value: 1 } } });
    }
    this.skies();
    this.halos = this.makeHalos();
    this.dust = this.makeDust(tier === "high" ? 520 : 200);
    this.root.add(this.halos, this.dust);
    this.begin(this.halos, this.dust);
    if (process.env.NODE_ENV === "development") Object.assign(window, { __built: { world: this, gl } });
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

  protected async build(part: Part) {
    const z = part as ZoneId;
    const { fog, group } = this.zones.get(z)!;
    const [{ scene, parts }, l, c, fl, fc, fr, s, pl, pc, tv, , pr] = await Promise.all([
      this.model(z, z),
      this.map(`${z}_tex_l`, true),
      this.map(`${z}_tex_c`, false, 2),
      z === "C" ? null : this.map(`${z}_floor_l`, true),
      z === "C" ? null : this.map(`${z}_floor_c`, false, 2),
      z === "C" ? null : this.map(`${z}_rough`, true, 4),
      z === "C" ? this.map("C_screen_l", true, 2) : null,
      z === "H" ? this.map("H_paper_l", true) : null,
      z === "H" ? this.map("H_paper_c", false, 2) : null,
      z === "H" ? null : this.map("screens"), // the cairn's own programmes, and what is on every other set
      z === "C" ? this.broadcast.load() : null,
      z === "C" ? null : this.map("prints", true),
    ]);
    const set = (k: string, m: THREE.Material | null, flat = false) => {
      const mesh = parts[k];
      if (!mesh || !m) return;
      this.keep(mesh.geometry);
      mesh.material = this.keep(m);
      if (flat) mesh.layers.set(FLAT);
    };
    set("tex", mat.bakedMaterial(fog, l, c, s ?? undefined, z === "P" ? 1.35 : 1));
    set("vc", mat.vertexLitMaterial(fog), true);
    if (pr) set("print", mat.printMaterial(fog, pr, z === "R" ? new THREE.Color(1, 0.13, 0.08) : z === "P" ? new THREE.Color(1.35, 1.35, 1.35) : undefined));
    if (tv) set("tube", mat.tubeMaterial(fog, tv, this.broadcast.sheet.texture, z === "C"));
    if (fl && fc && fr) set("floor", mat.floorMaterial(fog, fl, fc, fr, true), true);
    if (pl && pc) set("paper", mat.paperMaterial(fog, pl, pc));

    group.add(scene);
    await this.warm([z], group);
  }

  protected goal() {
    return builtState.scroll;
  }
  protected rest() {
    this.pin(-1);
  }

  // ---- per frame ----
  protected update(dt: number, time: number) {
    const st = builtState;
    const S = mat.shared;
    const cam = this.camera;
    S.uTime.value = time;
    const calm = st.calm;
    S.uMotion.value = calm ? 0 : 1;

    // progress: follows the scroll
    const goal = st.scroll;
    const gap = Math.abs(goal - st.shown);
    const leap = Math.abs(goal - this.wanted);
    this.wanted = goal;
    if (this.put) {
      st.shown = goal;
      this.lit = 1;
      this.cut = 0;
      this.held = st.focus;
      if (this.under) this.power = goal > 0.535 ? 1 : 0; // in the photograph the televisions are on
    } else {
      // Walking, however fast, is travelled. A page that jumps (a link, the End key, a dragged scrollbar) fades across.
      this.leap = gap > (calm ? 0.08 : leap > 0.12 ? 0.12 : 0.6);
      if (!calm) this.held = st.focus;
      else if (this.held !== st.focus) this.cut = 1;
      if (this.cut) {
        this.lit = damp(this.lit, 0, 12, dt);
        if (this.lit < 0.03) {
          this.held = st.focus;
          this.cut = 0;
        }
      } else if (!this.leap) {
        const top = lerp(0.24, 1.4, smoothstep(gap, 0.1, 0.4)) * dt; // hurries after somebody in a hurry
        const step = damp(st.shown, goal, calm ? 30 : 9, dt) - st.shown;
        const next = st.shown + (calm ? step : clamp(step, -top, top));
        if (this.can(next)) st.shown = next;
        else this.leap = true; // what lies between isn't there yet, but where they are is
        this.lit = damp(this.lit, 1, calm ? 6 : 2.6, dt);
      }
    }
    const w = st.shown;
    for (const [z, zone] of this.zones) zone.group.visible = this.ready.has(z) && spans(z, w);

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
      screenPose(focus, aspect, this.close);
      if (!this.hasLead || calm) {
        this.lead.p.copy(this.close.p);
        this.lead.d.copy(this.close.d);
        this.lead.f = this.close.f;
        this.hasLead = true;
      }
      const k = 1 - Math.exp(-4.2 * dt);
      this.lead.p.lerp(this.close.p, k);
      this.lead.d.lerp(this.close.d, k).normalize();
      this.lead.f = lerp(this.lead.f, this.close.f, k);
    }
    this.lean = calm ? (focus >= 0 ? 1 : 0) : damp(this.lean, focus >= 0 ? 1 : 0, 3.4, dt);
    S.uLean.value = this.lean;
    // for the typography: how settled the view is, and the moment of lost signal between two channels
    const away = focus >= 0 ? this.lead.p.distanceTo(this.close.p) : 9;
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
    S.uRes.value.copy(this.size);
    S.uMirrorOn.value = this.level < 3 ? 1 : 0;
    if (this.level < 3 && this.post.dark < 0.995) this.reflect();
    this.pin(w);
    this.grade.set(this.post);
  }

  /** Keeps the real buttons on top of the five televisions. */
  private pin(w: number) {
    const inside = w > CAIRN_RANGE[0] && w < CAIRN_RANGE[1] && this.power > 0.6;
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

  dispose() {
    super.dispose();
    mat.shared.uMirror.value = null;
    if (this.inRoom) window.dispatchEvent(new CustomEvent("built:cairn", { detail: false }));
  }
}
