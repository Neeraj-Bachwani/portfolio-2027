/** One television programme: a fragment shader that loops, plus its lettering. */
export type Channel = {
  /** Seconds until the picture repeats exactly. */
  loop: number;
  /** Pictures per second. Each channel has its own cadence. loop * fps must be whole. */
  fps: number;
  /** 0..1: the moment that is held when nothing may move, and used for the still. */
  hold: number;
  /**
   * GLSL body defining `vec3 art(vec2 q)`. q runs 0..4 across and 0..3 down.
   * See glsl.ts for what is available. Everything must be periodic in uP.
   */
  art: string;
  /** Film grain, 0..1. */
  grain: number;
  /** Draws the lettering once. Red, green and blue are three separate layers for the shader. */
  letter: (p: Plate, name: string) => void;
};

export const LAYER = { a: "#f00", b: "#0f0", c: "#00f" } as const;
type Layer = keyof typeof LAYER;
type Face = "display" | "sans" | "mono" | "jp";
type TextOptions = { layer?: Layer; face?: Face; weight?: number; align?: CanvasTextAlign; tracking?: number; /** Squeeze or stretch to exactly this width. */ width?: number };

/** Japanese system faces of Windows, Apple and Android, in that order. */
const JP = '"BIZ UDGothic","Yu Gothic","Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';

/** A 4 x 3 sheet for lettering, in the same units as the shader. */
export class Plate {
  readonly canvas = document.createElement("canvas");
  private c: CanvasRenderingContext2D;
  private k: number;
  private faces: Record<Face, string>;
  /** False where the system has no Japanese font: better no word than a row of boxes. */
  private jp: boolean;

  constructor(width: number) {
    this.k = width / 4;
    this.canvas.width = width;
    this.canvas.height = this.k * 3;
    this.c = this.canvas.getContext("2d")!;
    const css = getComputedStyle(document.body);
    const v = (n: string) => css.getPropertyValue(n).trim() || "sans-serif";
    this.faces = { display: v("--font-big-shoulders"), sans: v("--font-inter-tight"), mono: v("--font-doto"), jp: JP };
    this.jp = this.differs("間", "同");
    this.c.fillStyle = "#000";
    this.c.fillRect(0, 0, width, this.k * 3);
    this.c.globalCompositeOperation = "lighter";
  }

  static async fonts() {
    const css = getComputedStyle(document.body);
    await Promise.all([["--font-big-shoulders", 800], ["--font-inter-tight", 600], ["--font-doto", 900]].map(([n, w]) => document.fonts.load(`${w} 40px ${css.getPropertyValue(n as string).trim() || "sans-serif"}`)));
  }

  /** Missing glyphs all look the same. */
  private differs(a: string, b: string) {
    const c = document.createElement("canvas");
    c.width = c.height = 24;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const ink = (t: string) => {
      g.clearRect(0, 0, 24, 24);
      g.font = `20px ${JP}`;
      g.fillText(t, 2, 20);
      return g.getImageData(0, 0, 24, 24).data.join();
    };
    return ink(a) !== ink(b);
  }

  /** Capital height is `size`; y is the baseline. Returns the width used. */
  text(t: string, x: number, y: number, size: number, o: TextOptions = {}) {
    const { layer = "a", face = "display", weight = 800, align = "left", tracking = 0, width } = o;
    if (face === "jp" && !this.jp) return 0;
    const { c, k } = this;
    c.save();
    const probe = 200;
    c.font = `${weight} ${probe}px ${this.faces[face]}`;
    const cap = face === "jp" ? probe * 0.86 : c.measureText("H").actualBoundingBoxAscent;
    const px = (size * k * probe) / cap;
    c.font = `${weight} ${px}px ${this.faces[face]}`;
    c.letterSpacing = `${tracking * px}px`;
    c.textAlign = align;
    c.fillStyle = LAYER[layer];
    const w = c.measureText(t).width;
    c.translate(x * k, y * k);
    if (width) c.scale((width * k) / w, 1);
    c.fillText(t, 0, 0);
    c.restore();
    return width ?? w / k;
  }

  /** Letters one under another, for upright Japanese. */
  upright(t: string, x: number, y: number, size: number, o: TextOptions = {}) {
    [...t].forEach((ch, i) => this.text(ch, x, y + size * (1 + i * 1.18), size, { face: "jp", align: "center", ...o }));
  }

  /** Largest single line that fits both limits. Returns its capital height. */
  fit(t: string, x: number, y: number, width: number, height: number, o: TextOptions = {}) {
    const m = document.createElement("canvas").getContext("2d")!;
    m.font = `${o.weight ?? 800} 200px ${this.faces[o.face ?? "display"]}`;
    const size = Math.min(height, (width * m.measureText("H").actualBoundingBoxAscent) / m.measureText(t).width);
    this.text(t, x, y, size, o);
    return size;
  }
}
