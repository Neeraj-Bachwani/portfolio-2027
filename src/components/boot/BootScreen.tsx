"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { boot, BOOT_ORDER, type BootSnapshot, type BootTask } from "@/lib/boot";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/**
 * SPECIMEN_NB // SYSTEM BOOT. Covers the page from the first byte of HTML
 * until the hero has actually rendered (see lib/boot), then hands over.
 *
 * - Progress is the real state of real work; nothing here runs on a timer
 *   except the escape hatches (a way in after 5 s, an automatic hand-over
 *   after 25 s, both onto a still of the sculpture that comes alive when the
 *   real one is ready), so no visitor is ever trapped.
 * - The text only fades in after 300 ms: a warm, fast load is a moment of
 *   black and then the sculpture, never a flash of boot copy.
 * - Rendered once per page load (the site layout persists across client
 *   navigation, and the store remembers it has finished).
 */
const LABEL: Record<BootTask, string> = {
  fonts: "Typefaces",
  runtime: "WebGL runtime",
  model: "Specimen_00",
  scene: "Shaders + first frame",
};
const SLOW_AFTER = 5_000;
const GIVE_UP_AFTER = 25_000;

const serverSnap = () => boot.get();

export function BootScreen() {
  const snap = useSyncExternalStore(boot.subscribe, boot.get, serverSnap);
  const reducedMotion = useReducedMotion();
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(() => boot.isDone());

  // Fonts are the one task the screen owns. Pages without a hero still boot.
  useEffect(() => {
    clearTimeout((window as Window & { __stuck?: number }).__stuck); // from here on this code sees to it
    document.fonts.ready.then(() => boot.ok("fonts"));
    const plan = window.setTimeout(() => boot.plan(["fonts"]), 1500);
    // Counted from the start of the visit: this code may itself have been a while on its way.
    const slow = window.setTimeout(boot.slow, Math.max(0, SLOW_AFTER - performance.now()));
    // (Came after all, but the visitor has already been let in: don't close the page again.)
    const late = "unbooted" in document.documentElement.dataset;
    const giveUp = window.setTimeout(() => setLeaving(true), late ? 0 : GIVE_UP_AFTER);
    return () => [plan, slow, giveUp].forEach(clearTimeout);
  }, []);

  // Complete: let 100% paint for one frame, then leave.
  useEffect(() => {
    if (!snap.complete || leaving) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setLeaving(true)));
    return () => cancelAnimationFrame(id);
  }, [snap.complete, leaving]);

  // The hero entrance starts as the screen begins to fade, so one flows into the other.
  useEffect(() => {
    if (!leaving) return;
    boot.finish();
    const id = window.setTimeout(() => setGone(true), reducedMotion ? 250 : 900);
    return () => clearTimeout(id);
  }, [leaving, reducedMotion]);

  if (gone) return null;

  const pct = Math.floor(snap.progress * 100);
  return (
    <div
      data-boot-screen
      data-leaving={leaving ? "" : undefined}
      data-lenis-prevent
      className="boot fixed inset-0 z-[45] bg-void text-bone"
    >
      <p className="sr-only" role="status">
        {leaving ? "Loaded." : "Loading the site."}
      </p>

      <div aria-hidden className="boot-content absolute inset-0 flex flex-col justify-between p-(--grid-gutter)">
        <header className="annotation flex justify-between gap-6">
          <span className="text-bone/85">
            SPECIMEN_NB <span className="text-ash">{"//"}</span> System boot
          </span>
          <span className="hidden text-ash sm:inline">Human after all.</span>
        </header>

        <div>
          <ol className="annotation mb-8 space-y-1.5 md:mb-10">
            {BOOT_ORDER.filter((t) => !snap.plan || snap.plan.includes(t)).map((t) => (
              <TaskLine key={t} task={t} state={snap.tasks[t]} />
            ))}
          </ol>

          <div className="flex items-end justify-between gap-6">
            <p className="annotation pb-1 text-fog">
              {snap.complete ? "Specimen ready" : "Initializing"}
              <span className="boot-caret text-signal">_</span>
            </p>
            <p className="boot-count font-mono leading-[0.8] tabular-nums text-bone">
              {String(pct).padStart(3, "0")}
              <span className="text-signal">%</span>
            </p>
          </div>

          <div
            role="progressbar"
            aria-label="Loading"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="relative mt-4 h-px w-full bg-ash/60"
          >
            <div
              className="boot-bar absolute inset-x-0 -top-px h-[3px] origin-left bg-signal shadow-[0_0_10px_rgb(255_31_45/0.55)]"
              style={{ transform: `scaleX(${snap.progress})` }}
            />
          </div>

          <div className="annotation mt-3 flex min-h-5 flex-wrap justify-between gap-x-6 gap-y-3 text-ash">
            {snap.plan ? (
              <span className={snap.slow ? "text-fog" : undefined}>{tierLine(snap)}</span>
            ) : (
              // Until the page's code is here only the stylesheet can tell the time.
              <span className="grid *:[grid-area:1/1]">
                <span className="boot-probe">Probing device</span>
                <span className="boot-probe-slow text-fog">{SLOW_LINE}</span>
              </span>
            )}
            {snap.slow && !leaving && (
              <button
                type="button"
                onClick={() => setLeaving(true)}
                className="pointer-events-auto text-bone uppercase underline decoration-signal underline-offset-4 hover:text-signal focus-visible:outline-1 focus-visible:outline-signal"
              >
                Continue without waiting
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function TaskLine({ task, state }: { task: BootTask; state: BootSnapshot["tasks"][BootTask] }) {
  const status =
    state.status === "ok" ? "OK" : state.status === "fail" ? "FAIL" : state.status === "skip" ? "SKIP" : state.status === "load" ? "" : "WAIT";
  const tone = state.status === "ok" ? "text-bone/85" : state.status === "fail" ? "text-signal" : state.status === "load" ? "text-fog" : "text-ash";
  return (
    <li className={`flex gap-3 ${state.status === "wait" ? "text-ash" : "text-fog"}`}>
      <span className="text-signal">{">"}</span>
      <span className="shrink-0">{LABEL[task]}</span>
      <span aria-hidden className="mb-[0.3em] min-w-4 flex-1 self-end border-b-2 border-dotted border-ash/45" />
      <span className={`shrink-0 tabular-nums ${tone}`}>{[state.detail, status].filter(Boolean).join(" ")}</span>
    </li>
  );
}

const SLOW_LINE = "Slow connection, still receiving";

/** Real, useful metadata: what this device will render. */
function tierLine(snap: BootSnapshot) {
  if (snap.slow && !snap.complete) return SLOW_LINE;
  if (!snap.plan?.includes("model")) return "Static specimen (no WebGL)";
  return "Real-time specimen (WebGL)";
}

/**
 * Makes the page behind the boot screen inert (no focus, no clicks) until it
 * hands over. React renders the attribute itself, and only after hydration
 * (the server snapshot says "not booting"), so the server HTML and the first
 * client render match, and without JavaScript nothing is ever inert.
 */
export function BootGate({ children }: { children: ReactNode }) {
  const booting = useSyncExternalStore(boot.subscribe, () => !boot.get().done, () => false);
  return (
    <div className="contents" inert={booting}>
      {children}
    </div>
  );
}
