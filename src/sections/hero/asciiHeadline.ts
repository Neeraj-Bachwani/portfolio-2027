/**
 * ASCII construction of the main headline.
 *
 * The real <h1> stays the source of truth. We read where the browser actually
 * laid out each letter (Range rects, so letter-spacing and the condensed face
 * are exact), rasterise that into a coverage mask, and fill it with a grid of
 * small Doto glyphs on a canvas laid over the heading:
 *
 *   build    0 -> 1  glyphs rise in (noise + bottom-up), scrambling, then
 *                    settle into a density ramp that follows the letterforms
 *   resolve  0 -> 1  a left-to-right front (red, fast-flickering at its edge)
 *                    eats the glyphs while a CSS mask reveals the solid type
 *                    behind it
 *
 * Per-line mode (opts.perLine): instead of one front, state.lines[i] resolves
 * line i on its own (glyphs burn off in crimson, the solid line is unmasked so
 * the caller can animate it), for staggered, kinetic entrances.
 *
 * finish() removes the canvas and the masks, leaving the untouched heading.
 */

const RAMP = " .:-=+*#%@";
const NOISE = "01<>/\\|_-+=*#%:;[]";

type Cell = { x: number; y: number; cov: number; n: number; xn: number; yn: number; li: number; ch: string; next: number };

const pick = (s: string) => s[(Math.random() * s.length) | 0];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createAsciiHeadline(h1: HTMLElement, opts: { perLine?: boolean } = {}) {
  const lines = Array.from(h1.querySelectorAll<HTMLElement>("[data-headline]"));
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;pointer-events:none;";
  h1.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;

  const state = { build: 0, resolve: 0, lines: lines.map(() => 0) };
  const root = getComputedStyle(document.documentElement);
  const signal = root.getPropertyValue("--color-signal").trim() || "#ff1f2d";
  const bone = getComputedStyle(h1).color;

  let cells: Cell[] = [];
  let cell = 8, pad = 0, w = 0, h = 0, dpr = 1;
  let glyphFont = "";
  let ready = false;
  let done = false;

  const setMask = (value: string) =>
    lines.forEach((l) => {
      l.style.maskImage = value;
      l.style.webkitMaskImage = value;
    });
  // Solid type hidden until the resolve front passes over it.
  setMask("linear-gradient(90deg, transparent, transparent)");

  function layout() {
    const box = h1.getBoundingClientRect();
    if (!box.width) return;
    const fontSize = parseFloat(getComputedStyle(h1).fontSize);
    cell = Math.max(5, Math.round(fontSize / 15));
    pad = cell * 2;
    w = box.width + pad * 2;
    h = box.height + pad * 2;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(w * dpr);
    canvas.height = Math.ceil(h * dpr);
    Object.assign(canvas.style, { left: `${-pad}px`, top: `${-pad}px`, width: `${w}px`, height: `${h}px` });

    // Coverage mask: every letter drawn at its exact laid-out position.
    const off = document.createElement("canvas");
    off.width = Math.ceil(w);
    off.height = Math.ceil(h);
    const o = off.getContext("2d", { willReadFrequently: true })!;
    o.fillStyle = "#fff";
    o.textBaseline = "alphabetic";
    const range = document.createRange();
    const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const cs = getComputedStyle(node.parentElement!);
      o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const ascent = o.measureText("H").fontBoundingBoxAscent;
      const upper = cs.textTransform === "uppercase";
      for (let i = 0; i < node.data.length; i++) {
        const ch = node.data[i];
        if (!ch.trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        o.fillText(upper ? ch.toUpperCase() : ch, r.left - box.left + pad, r.top - box.top + pad + ascent);
      }
    }

    // Which line each cell belongs to (by vertical band).
    const bands = lines.map((l) => {
      const r = l.getBoundingClientRect();
      return { top: r.top - box.top + pad, bottom: r.bottom - box.top + pad };
    });

    const data = o.getImageData(0, 0, off.width, off.height).data;
    const at = (x: number, y: number) =>
      data[(Math.min(off.height - 1, y | 0) * off.width + Math.min(off.width - 1, x | 0)) * 4 + 3] / 255;
    cells = [];
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const cov =
          (at(x + cell * 0.25, y + cell * 0.25) + at(x + cell * 0.75, y + cell * 0.25) + at(x + cell * 0.5, y + cell * 0.5) +
            at(x + cell * 0.25, y + cell * 0.75) + at(x + cell * 0.75, y + cell * 0.75)) / 5;
        if (cov < 0.1) continue;
        cells.push({
          x, y, cov,
          n: Math.random(),
          xn: (x + cell / 2 - pad) / box.width,
          yn: (y + cell / 2 - pad) / box.height,
          li: Math.max(0, bands.findIndex((b) => y + cell / 2 < b.bottom)),
          ch: pick(NOISE),
          next: 0,
        });
      }
    }
    glyphFont = `800 ${Math.round(cell * 1.2)}px ${root.getPropertyValue("--font-mono")}`;
  }

  function render() {
    if (done) return;
    // Resolve front, in units of heading width (overshoots both ends).
    const front = opts.perLine ? -1 : state.resolve * 1.3 - 0.15;
    if (opts.perLine) {
      lines.forEach((l, i) => {
        const v = state.lines[i] > 0 ? "" : "linear-gradient(90deg, transparent, transparent)";
        l.style.maskImage = v;
        l.style.webkitMaskImage = v;
      });
    } else if (state.resolve > 0) {
      const pct = front * 100;
      setMask(`linear-gradient(90deg, #000 ${pct - 5}%, transparent ${pct + 1}%)`);
    } else setMask("linear-gradient(90deg, transparent, transparent)");
    if (!ready) return;

    const t = performance.now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = glyphFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const c of cells) {
      // Rise in from the bottom with noise.
      const key = 0.55 * c.n + 0.45 * (1 - c.yn);
      const a = clamp01((state.build * 1.4 - key) / 0.4);
      if (a <= 0) continue;
      let edge: boolean;
      if (opts.perLine) {
        const p = state.lines[c.li] ?? 0;
        if (c.n < p * 1.5 - 0.3) continue; // burnt off: the solid line has it
        edge = p > 0 && c.n < p * 1.5;
      } else {
        const d = c.xn + (c.n - 0.5) * 0.14 - front;
        if (d < -0.05) continue; // solid type has taken over here
        edge = state.resolve > 0 && d < 0.05;
      }
      if (t > c.next) {
        const settled = a >= 1 && !edge;
        c.ch = !settled || Math.random() < 0.1 ? pick(NOISE) : RAMP[Math.round(c.cov * (RAMP.length - 1))];
        c.next = t + (edge ? 35 : !settled ? 55 : 140 + Math.random() * 420);
      }
      ctx.globalAlpha = a * (edge ? 1 : 0.5 + 0.5 * c.cov);
      ctx.fillStyle = edge ? signal : bone;
      ctx.fillText(c.ch, c.x + cell / 2, c.y + cell / 2);
    }
    ctx.globalAlpha = 1;
  }

  /** Leave the heading exactly as authored. */
  function finish() {
    if (done) return;
    done = true;
    ro.disconnect();
    canvas.remove();
    setMask("");
    cells = [];
  }

  const ro = new ResizeObserver(() => {
    if (!ready || done) return;
    layout();
    render();
  });
  ro.observe(h1);

  // Fonts must be in before we measure letter positions.
  document.fonts.ready.then(() => {
    if (done) return;
    layout();
    ready = true;
    render();
  });

  return { state, render, finish, destroy: finish };
}
