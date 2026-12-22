"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { audio } from "@/lib/audio/engine";
import { desk, deskCue, unbuilt } from "@/lib/audio/unbuilt";
import { gsap } from "@/lib/gsap";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Inspiration } from "./Inspiration";

/*
 * THE_UNBUILT // 02 — an open notebook. Visitors write an idea, sketch one, or
 * both, and archive it anonymously (see app/api/unbuilt/route.ts).
 *
 * Both sheets stay mounted, so switching modes never loses work. Strokes are
 * kept as data in coordinates relative to the sheet, so the sketch redraws
 * crisply after a resize and can be undone stroke by stroke.
 */

const MAX_TEXT = 1000;
// "metal" is the chrome ink, drawn as silver foil (see paint); the others are flat inks.
const INK = { silver: "metal", ink: "#121212", crimson: "#ff1f2d" } as const;
const FOIL = ["#585c63", "#b4b7bc", "#6a6e75", "#dcdee1", "#53575e", "#a5a8ae", "#62666d"];
type InkName = keyof typeof INK;
type Tool = InkName | "eraser";

type Pt = { x: number; y: number; w: number }; // x, y and width relative to the sheet's width/height
type Stroke =
  { kind: "ink" | "erase"; color: string; pts: Pt[] } | { kind: "clear" };
type Status =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "error"; message: string }
  | { state: "done"; no: number };

const ERRORS: Record<string, string> = {
  offline: "Archive offline. Nothing was saved. Try again later.",
  rate_limited: "Too many marks from here. Try again in a few minutes.",
  full: "Today's archive is full. Nothing was saved. Try tomorrow.",
  too_large:
    "That mark is too large to archive. Try a shorter note or a simpler sketch.",
  invalid: "That mark couldn't be read. Nothing was saved.",
  empty: "Write a few words or draw something first.",
  forbidden: "That request wasn't accepted. Nothing was saved.",
  archive: "Transmission failed. Try again.",
};

/** crypto.randomUUID only exists on https and localhost; a phone testing over http://192.168… has neither. */
const uuid = () =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

const mono = "annotation";
const mid = (a: Pt, b: Pt): Pt => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  w: (a.w + b.w) / 2,
});

/** Visible strokes: everything after the last clear. */
function visible(history: Stroke[]) {
  const i = history.findLastIndex((s) => s.kind === "clear");
  return history.slice(i + 1) as Exclude<Stroke, { kind: "clear" }>[];
}

/** Draws segments [from, end) of a stroke as quadratic curves through midpoints. */
function paint(
  ctx: CanvasRenderingContext2D,
  s: Exclude<Stroke, { kind: "clear" }>,
  W: number,
  H: number,
  from = 0,
) {
  const p = s.pts;
  ctx.globalCompositeOperation =
    s.kind === "erase" ? "destination-out" : "source-over";
  const metal = s.kind === "ink" && s.color === "metal";
  if (metal) {
    // Foil: silver bands laid across the sheet, so a stroke shifts tone as it travels.
    const g = ctx.createLinearGradient(0, 0, W * 0.55, H);
    FOIL.forEach((c, i) => g.addColorStop(i / (FOIL.length - 1), c));
    ctx.strokeStyle = ctx.fillStyle = g;
  } else ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.lineCap = ctx.lineJoin = "round";
  if (p.length === 1) {
    ctx.beginPath();
    ctx.arc(p[0].x * W, p[0].y * H, (p[0].w * W) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const seg = (i: number, o = 0) => {
    const a = p[i - 1];
    const m0 = i > 1 ? mid(p[i - 2], a) : a;
    const m1 = mid(a, p[i]);
    ctx.beginPath();
    ctx.moveTo(m0.x * W - o, m0.y * H - o);
    ctx.quadraticCurveTo(a.x * W - o, a.y * H - o, m1.x * W - o, m1.y * H - o);
    return Math.max(0.6, a.w * W * (metal ? 1.3 : 1));
  };
  for (let i = Math.max(1, from); i < p.length; i++) {
    ctx.lineWidth = seg(i);
    ctx.stroke();
  }
  if (!metal) return;
  // Second pass, after the base: a fine bright line riding the upper-left edge,
  // redrawn from one segment back so the newest base never cuts through it.
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.72)";
  for (let i = Math.max(1, from - 1); i < p.length; i++) {
    const w = Math.max(0.6, p[i - 1].w * W * 1.3);
    if (w < 1.6) continue;
    seg(i, w * 0.2);
    ctx.lineWidth = Math.max(0.5, w * 0.24);
    ctx.stroke();
  }
  ctx.restore();
}

/** Printer's registration mark. */
function Reg({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={`pointer-events-none absolute size-3.5 text-ink ${className}`}
    >
      <circle
        cx="10"
        cy="10"
        r="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.9"
      />
      <path d="M10 0v20M0 10h20" stroke="currentColor" strokeWidth="0.9" />
    </svg>
  );
}

function ToolButton({
  on,
  onClick,
  children,
  label,
  disabled,
}: {
  on?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`${mono} flex min-h-10 items-center gap-1.5 border-b px-1.5 transition-colors outline-none focus-visible:bg-ink focus-visible:text-paper disabled:opacity-35 ${
        on
          ? "border-ink text-ink"
          : "border-transparent text-ash hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

export function Notebook() {
  const reducedMotion = useReducedMotion();
  const [mode, setMode] = useState<"write" | "sketch">("write");
  const [text, setText] = useState("");
  const [history, setHistory] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<Tool>("ink");
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [honey, setHoney] = useState("");
  const [promptIndex, setPromptIndex] = useState(0);
  // One key per draft: a retry of the same draft can never archive it twice.
  const draftKey = useRef<string>("");
  const openedAt = useRef(0);

  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const historyRef = useRef(history);
  const live = useRef<{
    id: number;
    stroke: Exclude<Stroke, { kind: "clear" }>;
    drawn: number;
    last: { x: number; y: number; t: number };
  } | null>(null);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    openedAt.current = performance.now();
  }, []);

  // A changed draft is a new draft.
  useEffect(() => {
    draftKey.current = uuid();
  }, [text, history]);

  // The table's sound: a pencil as fast as the hand, a sheet turned over, the stamp. Nothing for typing.
  const travelled = useRef(0);
  useEffect(() => {
    const seat = audio.join(unbuilt);
    const tick = (_: number, ms: number) => {
      const r = wrap.current?.getBoundingClientRect();
      if (!r) return;
      const dt = Math.max(ms, 1) / 1000;
      desk.pen += (travelled.current / dt - desk.pen) * (1 - Math.exp(-dt * 22));
      if (!live.current || desk.pen < 0.004) desk.pen = 0;
      travelled.current = 0;
      const vh = window.innerHeight;
      const seen = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      desk.near = Math.min(1, Math.max(0, (seen / Math.min(vh, r.height || vh)) * 1.5 - 0.35));
      seat.tick(dt, desk.near > 0, r.top < vh * 2.5 && r.bottom > -vh);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      seat.leave();
    };
  }, []);

  const strokes = visible(history);
  const hasSketch = strokes.some((s) => s.kind === "ink");
  const note = text.trim();
  const canSend = (note.length >= 3 || hasSketch) && status.state !== "sending";

  /** Full redraw at the sheet's current size. */
  const redraw = useCallback(() => {
    const c = canvas.current;
    if (!c || !c.width) return;
    const ctx = c.getContext("2d")!;
    const dpr = c.width / c.clientWidth;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const s of visible(historyRef.current))
      paint(ctx, s, c.clientWidth, c.clientHeight);
  }, []);

  // Keep the backing store matched to the sheet (it is 0×0 while hidden).
  useEffect(() => {
    const c = canvas.current!;
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(c.clientWidth * dpr),
        h = Math.round(c.clientHeight * dpr);
      if (w && h && (w !== c.width || h !== c.height)) {
        c.width = w;
        c.height = h;
        redraw();
      }
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [redraw]);

  useEffect(redraw, [history, redraw]);

  // ---- Drawing ----
  const point = (
    e: {
      clientX: number;
      clientY: number;
      pressure: number;
      pointerType: string;
      timeStamp: number;
    },
    prevW?: number,
  ): Pt => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    let px: number;
    if (tool === "eraser") px = 26;
    else if (e.pointerType === "pen" && e.pressure > 0)
      px = 1 + e.pressure * 4.6;
    else {
      // Mouse and finger: faster strokes thin out, like a nib dragged quickly.
      const l = live.current?.last;
      const v = l
        ? Math.hypot(e.clientX - l.x, e.clientY - l.y) /
          Math.max(1, e.timeStamp - l.t)
        : 0;
      const target = Math.min(4.4, Math.max(1.5, 4.4 - v * 1.6));
      px = prevW === undefined ? target : prevW * r.width * 0.7 + target * 0.3;
    }
    return { x, y, w: px / r.width };
  };

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (live.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId); // keep the stroke if the pointer leaves the sheet
    } catch {}
    const stroke: Exclude<Stroke, { kind: "clear" }> = {
      kind: tool === "eraser" ? "erase" : "ink",
      color: tool === "eraser" ? "#000" : INK[tool],
      pts: [],
    };
    live.current = {
      id: e.pointerId,
      stroke,
      drawn: 0,
      last: { x: e.clientX, y: e.clientY, t: e.timeStamp },
    };
    stroke.pts.push(point(e.nativeEvent));
    const c = canvas.current!;
    paint(c.getContext("2d")!, stroke, c.clientWidth, c.clientHeight);
  };

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const L = live.current;
    if (!L || e.pointerId !== L.id) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const prev = L.stroke.pts[L.stroke.pts.length - 1];
      const p = point(ev, prev.w);
      const r = canvas.current!.getBoundingClientRect();
      if (Math.hypot((p.x - prev.x) * r.width, (p.y - prev.y) * r.height) < 1.2)
        continue;
      travelled.current += Math.hypot(p.x - prev.x, (p.y - prev.y) * (r.height / r.width));
      L.stroke.pts.push(p);
      L.last = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
    }
    const c = canvas.current!;
    paint(
      c.getContext("2d")!,
      L.stroke,
      c.clientWidth,
      c.clientHeight,
      L.drawn + 1,
    );
    L.drawn = L.stroke.pts.length - 1;
  };

  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const L = live.current;
    if (!L || e.pointerId !== L.id) return;
    live.current = null;
    const done = L.stroke;
    setHistory((h) => [...h, done]);
    if (status.state === "error") setStatus({ state: "idle" });
  };

  const undo = () => setHistory((h) => h.slice(0, -1));
  const clear = () =>
    strokes.length && setHistory((h) => [...h, { kind: "clear" }]);

  /** The sketch as a compact PNG (ink on transparent), or null. The server re-encodes it to WebP. */
  const exportSketch = async (): Promise<Blob | null> => {
    if (!hasSketch) return null;
    const src = canvas.current!;
    const aspect = (src.clientHeight || 1) / (src.clientWidth || 1);
    for (const width of [960, 720, 520]) {
      const out = document.createElement("canvas");
      out.width = width;
      out.height = Math.round(width * aspect);
      const ctx = out.getContext("2d")!;
      for (const s of strokes) paint(ctx, s, out.width, out.height);
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
      if (blob && blob.size < 600_000) return blob;
    }
    return null;
  };

  // ---- Archive ----
  const submit = async () => {
    if (!canSend) return;
    setStatus({ state: "sending" });
    const sketch = await exportSketch();
    if (hasSketch && !sketch)
      return setStatus({ state: "error", message: ERRORS.too_large });
    const form = new FormData();
    form.set("key", draftKey.current);
    form.set("text", note);
    form.set("prompt", String(promptIndex));
    form.set("elapsed", String(Math.round(performance.now() - openedAt.current)));
    form.set("website", honey);
    if (sketch) form.set("sketch", sketch, "sketch.png");
    try {
      const res = await fetch("/api/unbuilt", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20000),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        no?: number;
        error?: string;
      };
      if (res.ok && data.ok && typeof data.no === "number")
        setStatus({ state: "done", no: data.no });
      else
        setStatus({
          state: "error",
          message: ERRORS[data.error ?? ""] ?? ERRORS.archive,
        });
    } catch {
      setStatus({
        state: "error",
        message: ERRORS.archive,
      });
    }
  };

  // The archival stamp lands.
  useEffect(() => {
    if (status.state !== "done" || !stamp.current) return;
    const landed = window.setTimeout(() => deskCue("stamp"), reducedMotion ? 0 : 130);
    if (reducedMotion) return () => clearTimeout(landed);
    const tl = gsap.timeline();
    tl.fromTo(
      stamp.current,
      { scale: 1.35, rotation: -9, autoAlpha: 0 },
      {
        scale: 1,
        rotation: -3,
        autoAlpha: 1,
        duration: 0.42,
        ease: "back.out(2.2)",
      },
    ).fromTo(
      stamp.current.querySelectorAll("[data-stamp-line]"),
      { autoAlpha: 0, y: 6 },
      { autoAlpha: 1, y: 0, stagger: 0.08, duration: 0.3, ease: "power2.out" },
      0.3,
    );
    return () => {
      clearTimeout(landed);
      tl.kill();
    };
  }, [status, reducedMotion]);

  const another = () => {
    setText("");
    setHistory([]);
    setStatus({ state: "idle" });
    deskCue("leaf");
    setMode("write");
  };

  const done = status.state === "done";

  return (
    <div className="relative lg:grid lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-x-[6vw] lg:items-start">
      {/* Head (beside the sheet on large screens) */}
      <div className="lg:pt-1">
        <p className={`${mono} text-signal`}>[02] — An open invitation</p>
        <h3 className="display mt-3 text-[clamp(2.6rem,5vw,4.6rem)] leading-[0.86] lg:text-[min(3.6vw,6.4svh)]">
          What if<span className="text-signal">…?</span>
        </h3>
        <p className="mt-4 max-w-[34rem] md:max-lg:max-w-[20rem] text-[clamp(1rem,1.15vw,1.15rem)] leading-snug text-graphite">
          Have a strange idea, an interesting problem, or something you wish
          existed? Leave it here.
        </p>
        <Inspiration onChange={setPromptIndex} />
      </div>

      <div className="relative">
        {/* The sheet */}
        <div className="relative mt-7 border border-ink bg-paper lg:mt-0">
          <Reg className="-top-[7px] -left-[7px]" />
          <Reg className="-top-[7px] -right-[7px]" />
          <Reg className="-bottom-[7px] -left-[7px]" />
          <Reg className="-right-[7px] -bottom-[7px]" />

          {/* Mode tabs */}
          <div className="flex items-stretch justify-between border-b border-ink">
            <div role="tablist" aria-label="Notebook mode" className="flex">
              {(["write", "sketch"] as const).map((m, i) => (
                <button
                  key={m}
                  id={`nb-tab-${m}`}
                  role="tab"
                  type="button"
                  aria-selected={mode === m}
                  aria-controls={`nb-panel-${m}`}
                  disabled={done}
                  onClick={() => {
                    if (m !== mode) deskCue("leaf");
                    setMode(m);
                  }}
                  className={`${mono} relative flex min-h-11 items-center gap-2 border-r border-ink px-4 transition-colors outline-none focus-visible:underline ${
                    mode === m ? "bg-ink text-paper" : "text-ash hover:text-ink"
                  }`}
                >
                  <span className={mode === m ? "text-signal" : ""}>
                    {i ? "B" : "A"}
                  </span>
                  {m}
                  {(m === "write" ? note.length > 0 : hasSketch) && (
                    <span
                      aria-label="(has content)"
                      className="size-1.5 bg-signal"
                    />
                  )}
                </button>
              ))}
            </div>
            <p
              className={`${mono} flex items-center px-3 text-ash max-sm:hidden`}
            >
              Sheet 02 / Anonymous
            </p>
          </div>

          {/* Surfaces (both stay mounted) */}
          <div
            ref={wrap}
            className="relative h-[min(56svh,25rem)] md:h-[clamp(15rem,38svh,26rem)] lg:h-[clamp(11rem,calc(100svh-38rem),24rem)]"
          >
            <div
              id="nb-panel-write"
              role="tabpanel"
              aria-labelledby="nb-tab-write"
              hidden={mode !== "write"}
              className="absolute inset-0"
            >
              <label htmlFor="nb-text" className="sr-only">
                Your idea
              </label>
              {/* overscroll-auto: lenis.css contains overscroll on [data-lenis-prevent], and Chrome applies that
                  even with nothing to scroll, so a swipe starting here could never move the page. */}
              <textarea
                id="nb-text"
                data-lenis-prevent
                value={text}
                maxLength={MAX_TEXT}
                disabled={done}
                onChange={(e) => {
                  setText(e.target.value);
                  if (status.state === "error") setStatus({ state: "idle" });
                }}
                placeholder="I've always wondered what would happen if..."
                className="nb-ruled size-full overscroll-auto! resize-none bg-transparent py-[0.55rem] pr-5 pl-14 text-[1.05rem] leading-8 text-ink outline-none placeholder:text-ash/70 md:pl-16"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-10 w-px bg-signal/50 md:left-12"
              />
            </div>

            <div
              id="nb-panel-sketch"
              role="tabpanel"
              aria-labelledby="nb-tab-sketch"
              hidden={mode !== "sketch"}
              className="nb-dots absolute inset-0"
            >
              <canvas
                ref={canvas}
                aria-label="Sketch pad. Draw with a mouse, finger or stylus."
                role="img"
                onPointerDown={done ? undefined : down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                className="size-full cursor-crosshair touch-none"
              />
              {!strokes.length && (
                <p
                  className={`${mono} pointer-events-none absolute inset-0 grid place-items-center text-ash/70`}
                >
                  Draw anything. It doesn&apos;t have to work.
                </p>
              )}
            </div>

            {/* Archived */}
            {done && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-paper/92 p-6">
                <div
                  ref={stamp}
                  role="status"
                  className="border-[3px] border-double border-signal px-6 py-5 text-center sm:px-10"
                >
                  <p className={`${mono} text-signal`} data-stamp-line>
                    No. {String(status.no).padStart(4, "0")} —{" "}
                    {new Date().toISOString().slice(0, 10)}
                  </p>
                  <p className="display mt-2 text-[clamp(2.2rem,4.6vw,3.8rem)] leading-[0.88] text-signal">
                    Idea archived.
                  </p>
                  <p
                    className="mt-3 text-[0.98rem] text-graphite"
                    data-stamp-line
                  >
                    Who knows? Maybe it&apos;ll exist someday.
                  </p>
                  <button
                    type="button"
                    data-stamp-line
                    onClick={another}
                    className={`${mono} mt-4 text-ink underline-offset-4 hover:text-signal hover:underline focus-visible:underline`}
                  >
                    Leave another →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Tools / counter */}
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-ink px-2 sm:px-3">
            {mode === "write" ? (
              <>
                <span className={`${mono} px-1.5 text-ash`}>
                  Ruled — plain text
                </span>
                <span
                  className={`${mono} px-1.5 tabular-nums ${text.length > MAX_TEXT * 0.9 ? "text-signal" : "text-ash"}`}
                  aria-live="polite"
                >
                  {String(text.length).padStart(4, "0")} / {MAX_TEXT}
                </span>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center">
                  <ToolButton
                    label="Chrome ink"
                    on={tool === "silver"}
                    onClick={() => setTool("silver")}
                  >
                    <span className="foil size-2.5" /> Chrome
                  </ToolButton>
                  <ToolButton
                    label="Black ink"
                    on={tool === "ink"}
                    onClick={() => setTool("ink")}
                  >
                    <span className="size-2.5 bg-ink" /> Ink
                  </ToolButton>
                  <ToolButton
                    label="Crimson ink"
                    on={tool === "crimson"}
                    onClick={() => setTool("crimson")}
                  >
                    <span className="size-2.5 bg-signal" /> Crimson
                  </ToolButton>
                  <ToolButton
                    label="Eraser"
                    on={tool === "eraser"}
                    onClick={() => setTool("eraser")}
                  >
                    <span className="size-2.5 border border-ink" /> Erase
                  </ToolButton>
                </div>
                <div className="flex items-center">
                  <ToolButton
                    label="Undo last stroke"
                    onClick={undo}
                    disabled={!history.length || done}
                  >
                    ↶ Undo
                  </ToolButton>
                  <ToolButton
                    label="Clear sketch"
                    onClick={clear}
                    disabled={!strokes.length || done}
                  >
                    × Clear
                  </ToolButton>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Honeypot: hidden from people, tempting to bots. */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={honey}
          onChange={(e) => setHoney(e.target.value)}
          className="absolute -left-[9999px] size-px opacity-0"
        />

        {/* Submit: a paper slip under the sheet, so it reads clearly over the printed rings. */}
        {/* Fixed min height: the row keeps its size when the button gives way to the archived state. */}
        <div className="mt-5 flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-3 md:mt-0 md:min-h-18 md:border-x md:border-b md:border-ink/20 md:bg-paper md:px-4 md:py-3">
          <p
            className={`${mono} flex min-h-5 min-w-0 flex-1 basis-64 items-center gap-2 ${status.state === "error" ? "text-signal" : "text-ash"}`}
            aria-live="polite"
          >
            {status.state === "sending" ? (
              <>
                <span className="size-2 animate-pulse bg-signal" /> Transmitting…
              </>
            ) : status.state === "error" ? (
              status.message
            ) : done ? (
              <>
                <span className="size-2 bg-signal" /> Idea archived.
              </>
            ) : (
              <>
                <span
                  className={`size-2 ${canSend ? "bg-signal" : "border border-ash"}`}
                />
                {note.length >= 3 && hasSketch
                  ? "Words + sketch"
                  : note.length >= 3
                    ? "Words"
                    : hasSketch
                      ? "Sketch"
                      : "Empty sheet"}{" "}
                — anonymous, no name or email
              </>
            )}
          </p>
          {!done && (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              className="group relative flex min-h-12 items-center gap-3 overflow-hidden border border-ink px-5 font-mono text-[0.8rem] font-bold tracking-[0.14em] text-ink uppercase transition-colors outline-none disabled:cursor-not-allowed disabled:border-ash/50 disabled:text-ash/60 enabled:hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 origin-left scale-x-0 bg-signal transition-transform duration-300 ease-out group-enabled:group-hover:scale-x-100"
              />
              <span className="relative">
                {status.state === "sending" ? "Transmitting" : "Leave your mark"}
              </span>
              <span
                aria-hidden="true"
                className="relative transition-transform duration-300 group-enabled:group-hover:translate-x-0.5 group-enabled:group-hover:-translate-y-0.5"
              >
                ↗
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
