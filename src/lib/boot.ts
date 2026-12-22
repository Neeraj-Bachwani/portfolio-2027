"use client";

/**
 * SYSTEM BOOT: what the hero needs before it may be shown, and how far along
 * each piece is. Progress is reported by the code that does the work (font
 * loading, the WebGL runtime chunk, the model's bytes, shader warm-up), never
 * by a timer. Everything else (the later scenes, the cursor sprite, About's
 * images) loads after the reveal so it never competes for bandwidth.
 * Plain module state, read by the boot screen through useSyncExternalStore;
 * no three.js here, so it costs the initial bundle a few hundred bytes.
 */
export type BootTask = "fonts" | "runtime" | "model" | "scene";
export type TaskState = { progress: number; status: "wait" | "load" | "ok" | "skip" | "fail"; detail?: string };

/** Share of the bar per task (renormalised over the tasks a visit needs). */
const WEIGHT: Record<BootTask, number> = { fonts: 0.1, runtime: 0.2, model: 0.5, scene: 0.2 };
export const BOOT_ORDER: BootTask[] = ["fonts", "runtime", "model", "scene"];

/** Fired once, as the boot screen starts to leave: the hero entrance may begin. */
export const BOOT_DONE_EVENT = "boot:done";

export type BootSnapshot = {
  /** Which tasks this visit waits for; null until the hero has decided. */
  plan: BootTask[] | null;
  tasks: Record<BootTask, TaskState>;
  /** 0..1 over the planned tasks. */
  progress: number;
  /** Every planned task is ok, skipped or failed. */
  complete: boolean;
  /** It is taking long enough to say so, to offer a way in, and to get the still picture ready. */
  slow: boolean;
  /** The boot screen has handed over to the hero (once per page load). */
  done: boolean;
};

const fresh = (): TaskState => ({ progress: 0, status: "wait" });
let snap: BootSnapshot = {
  plan: null,
  tasks: { fonts: fresh(), runtime: fresh(), model: fresh(), scene: fresh() },
  progress: 0,
  complete: false,
  slow: false,
  done: false,
};
const listeners = new Set<() => void>();

function commit(tasks: BootSnapshot["tasks"], plan = snap.plan, done = snap.done, slow = snap.slow) {
  let progress = 0;
  let complete = false;
  if (plan) {
    const total = plan.reduce((s, t) => s + WEIGHT[t], 0);
    progress = plan.reduce((s, t) => s + WEIGHT[t] * tasks[t].progress, 0) / total;
    complete = plan.every((t) => tasks[t].status === "ok" || tasks[t].status === "skip" || tasks[t].status === "fail");
  }
  snap = { plan, tasks, progress: complete ? 1 : Math.min(progress, 0.999), complete, slow, done };
  listeners.forEach((l) => l());
}

function set(task: BootTask, next: TaskState) {
  const prev = snap.tasks[task];
  if (prev.status === "ok" || prev.status === "skip" || prev.status === "fail") return;
  if (next.progress < prev.progress && next.status === "load") next = { ...next, progress: prev.progress };
  if (next.status !== prev.status) performance.mark?.(`boot:${task}:${next.status}`); // shows up in the browser's own profiler
  commit({ ...snap.tasks, [task]: next });
}

export const boot = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  get: () => snap,

  /** Decide which tasks this visit waits for (first call wins). */
  plan(tasks: BootTask[]) {
    if (snap.plan || snap.done) return;
    commit(snap.tasks, BOOT_ORDER.filter((t) => tasks.includes(t)));
  },
  progress(task: BootTask, progress: number, detail?: string) {
    set(task, { progress: Math.max(0, Math.min(1, progress)), status: "load", detail });
  },
  ok(task: BootTask, detail?: string) {
    set(task, { progress: 1, status: "ok", detail });
  },
  skip(task: BootTask) {
    set(task, { progress: 1, status: "skip" });
  },
  /** Counts as finished (never traps the visitor); the owner shows a fallback. */
  fail(task: BootTask, detail?: string) {
    set(task, { progress: 1, status: "fail", detail });
  },

  slow() {
    if (!snap.complete && !snap.done) commit(snap.tasks, snap.plan, snap.done, true);
  },

  /** Hand over to the hero. Idempotent. */
  finish() {
    if (snap.done) return;
    commit(snap.tasks, snap.plan, true);
    window.dispatchEvent(new Event(BOOT_DONE_EVENT));
  },
  isDone: () => snap.done,
};

/** Runs `fn` once the boot screen has handed over (immediately if it has). */
export function onBootDone(fn: () => void) {
  if (snap.done) {
    fn();
    return () => {};
  }
  window.addEventListener(BOOT_DONE_EVENT, fn, { once: true });
  return () => window.removeEventListener(BOOT_DONE_EVENT, fn);
}
