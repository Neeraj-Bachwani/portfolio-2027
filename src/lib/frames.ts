"use client";

import { asset } from "./asset";
import { afterOpening, picturesDone, sparing } from "./depot";
import { persist } from "./persist";
import { route } from "./route";
import tiny from "./tiny.json";

/**
 * Small photographs of every place on the way, taken from the live scenes at
 * exact camera positions. They are the first thing fetched after the opening
 * scene (about 400 KB for all of them), so however fast somebody goes, there is
 * a picture of where they are. Wide ones fit any screen by its height, tall
 * ones by its width, which is how the live cameras frame too.
 */
export type Axis = "work" | "end";
type Form = "wide" | "tall";
/** Where they were taken, or a plain colour where the picture has gone. */
const TAKEN: Record<Axis, readonly (number | readonly [number, string])[]> = {
  work: [0, 0.1, 0.2, 0.3, 0.42, 0.54, 0.6, 0.725, 0.86, 0.9, 0.94, [0.99, "#e8e6e1"]],
  end: [0, 0.12, 0.2, 0.28, 0.32, 0.38, 0.52, 0.64, 0.685, 0.84, 2, 3, 4, [4.7, "#050303"]],
};
/** From where: place, then x y z and the way the camera looks. For the ears of whoever is looking at one. */
const STOOD: Record<Axis, readonly (readonly number[])[]> = {
  work: [
    [0, -1.7, 0.42, 17.5, 0.11, 0.23, -0.97],
    [0.1, -1.35, 0.55, 12.6, 0.12, 0.26, -0.96],
    [0.2, -0.35, 1.1, 5.4, 0.05, 0.25, -0.97],
    [0.3, -0.03, 1.45, -3.77, 0.01, 0.03, -1],
    [0.42, 0.1, 1.5, -11.6, 0.11, 0.02, -0.99],
    [0.54, 1.51, 1.52, -20.79, 0.3, 0.01, -0.96],
    [0.6, 2.79, 1.5, -27.34, 0.34, 0.03, -0.94],
    [0.725, 4.25, 0.84, -31.4, 0.32, 0.12, -0.94],
    [0.86, 9.72, 1.45, -34.61, 0.64, 0.07, -0.76],
    [0.9, 12.19, 1.38, -39.08, 0.72, 0.15, -0.68],
    [0.94, 15.6, 1.05, -42.82, 0.73, 0.28, -0.63],
  ],
  end: [
    [0, 0.85, 35.7, 31, 0.02, -0.01, -1],
    [0.12, 0.42, 35.52, 9.14, 0.16, -0.1, -0.98],
    [0.2, 0.96, 35.34, 4.32, 0.26, -0.23, -0.94],
    [0.28, 0.93, 35.37, 3.08, 0.46, -0.79, -0.4],
    [0.32, 1.06, 33.1, 2.07, 0.42, -0.9, 0.07],
    [0.38, 0.95, 27.48, 2.6, 0.15, -0.98, -0.11],
    [0.52, -0.48, 15.57, 5.38, 0.16, -0.94, -0.31],
    [0.64, -0.73, 7.67, 8.07, 0.14, -0.63, -0.76],
    [0.685, -0.35, 4.91, 9.3, 0.09, -0.3, -0.95],
    [0.84, 0.29, 1.06, 10.1, 0, 0.06, -1],
    [2, 1.99, 1.29, 7.6, 0.09, 0.06, -0.99],
    [3, -0.79, 1.51, 3.5, 0.34, 0, -0.94],
    [4, -0.51, 1.15, 5.3, 0.17, 0.95, -0.27],
  ],
};
type Ear = { x: number; y: number; z: number; fx: number; fy: number; fz: number };
export function hear(ear: Ear, axis: Axis, w: number) {
  const all = STOOD[axis];
  const i = Math.max(1, all.findIndex((s) => s[0] >= w));
  const [a, b] = w >= all[all.length - 1][0] ? [all[all.length - 1], all[all.length - 1]] : [all[i - 1], all[i]];
  const t = a === b ? 0 : (w - a[0]) / (b[0] - a[0]);
  const at = (k: number) => a[k] + (b[k] - a[k]) * t;
  ear.x = at(1);
  ear.y = at(2);
  ear.z = at(3);
  ear.fx = at(4);
  ear.fy = at(5);
  ear.fz = at(6);
}

const name = (axis: Axis, form: Form, w: number) => `${axis}-${form}-${Math.round(w * 1000)}`;
const TINY = tiny as Record<string, string>;
const TALL = "(max-aspect-ratio: 19/25)";
const formNow = (): Form => (matchMedia(TALL).matches ? "tall" : "wide");

const developed = new Map<string, HTMLImageElement>();
let version = 0;

function picture(src: string) {
  const img = new Image();
  img.alt = "";
  img.decoding = "sync"; // never a gap between putting it up and seeing it
  img.src = src;
  return img;
}

/** One photograph; tried again until it comes. Resolves after the first try, whatever became of it. */
const develop = (id: string) =>
  new Promise<void>((next) =>
    persist(
      async () => {
        const img = picture(asset(`/stills/${id}.avif`));
        await img.decode();
        return img;
      },
      (img) => {
        developed.set(id, img);
        version++;
        next();
      },
      next,
    ),
  );

const begun = new Set<Form>();
/** The places visitors jump to first, then everything between them; near ones before far ones. */
async function begin(form: Form) {
  if (begun.has(form)) return;
  begun.add(form);
  await afterOpening();
  const all = (["work", "end"] as const).flatMap((axis) =>
    TAKEN[axis].flatMap((t) => (typeof t === "number" ? { id: name(axis, form, t), away: route.away(axis, t) } : [])),
  );
  const [main, rest] = [all.filter((p) => TINY[p.id]), all.filter((p) => !TINY[p.id])].map((l) => l.sort((a, b) => a.away - b.away));
  const some = async (list: typeof all, n: number) => {
    const left = [...list];
    await Promise.all(Array.from({ length: n }, async () => { for (let p; (p = left.shift()); ) await develop(p.id); }));
  };
  await some(main, 6);
  picturesDone();
  if (!sparing()) await some(rest, 4);
}

const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, (t - 0.35) / 0.3));
  return x * x * (3 - 2 * x);
};

type Shot = { w: number; id: string; el: HTMLElement | null; full: boolean };

/** The photographs of one section, laid in a box; `show` puts up the one for a place, half way over to the next if that is where it is. */
export class Roll {
  private shots: Shot[] = [];
  private form: Form | null = null;
  private up: Shot[] = [];
  private last = NaN;
  private seen = -1;
  private media = matchMedia(TALL);

  constructor(
    private box: HTMLElement,
    private axis: Axis,
  ) {
    this.media.addEventListener("change", this.load);
    this.load();
  }

  private load = () => {
    const form = formNow();
    if (form === this.form) return;
    this.form = form;
    void begin(form);
    this.box.replaceChildren();
    this.up = [];
    this.last = NaN;
    this.shots = TAKEN[this.axis].map((t) => {
      const w = typeof t === "number" ? t : t[0];
      const id = name(this.axis, form, w);
      let el: HTMLElement | null = null;
      if (typeof t !== "number") {
        el = document.createElement("div");
        el.style.background = t[1];
      } else if (TINY[id]) el = picture(`data:image/webp;base64,${TINY[id]}`);
      if (el) this.box.append(el);
      return { w, id, el, full: typeof t !== "number" };
    });
  };

  show(w: number) {
    if (w === this.last && this.seen === version) return;
    this.last = w;
    if (this.seen !== version) {
      this.seen = version;
      for (const [i, s] of this.shots.entries()) {
        const img = s.full ? null : developed.get(s.id);
        if (!img) continue;
        if (s.el) s.el.replaceWith(img);
        else this.box.insertBefore(img, this.shots.slice(i + 1).find((x) => x.el)?.el ?? null);
        s.el = img;
        s.full = true;
      }
    }
    const have = this.shots.filter((s) => s.el);
    const i = Math.max(0, have.findLastIndex((s) => s.w <= w));
    const [a, b] = [have[i], have[i + 1]];
    const t = b ? (w - a.w) / (b.w - a.w) : 0;
    const across = ease(t);
    const up = across <= 0 ? [a] : across >= 1 ? [b] : [a, b];
    for (const s of this.up) if (!up.includes(s)) s.el!.style.display = "none";
    for (const s of up) {
      const { style } = s.el!;
      style.display = "block";
      style.opacity = s === b && a !== b ? String(across) : "1";
      // walking on, the picture comes a little nearer
      style.transform = s === a ? `scale(${1 + 0.2 * Math.max(0, t)})` : "none";
    }
    this.up = up;
  }

  dispose() {
    this.media.removeEventListener("change", this.load);
    this.box.replaceChildren();
  }
}
