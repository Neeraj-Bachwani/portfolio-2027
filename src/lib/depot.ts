"use client";

import { asset } from "./asset";
import { boot } from "./boot";
import { device } from "./device";
import { route, soonest } from "./route";
import type { Part } from "./scenery";

/**
 * Everything the visitor hasn't reached yet is fetched and prepared here, in
 * the background, while they look at something else: always what they will need
 * first, first (lib/route), and never before the opening scene has what it needs.
 *
 * Three queues. `fetching` runs a few downloads side by side. `opening` unpacks
 * them off the main thread, never many at once: a picture is ten times its
 * file. `making` does what keeps the page or the graphics card busy (building,
 * uploading, compiling), one small piece at a time, so that whoever is needed
 * soonest never waits long.
 */
type Job = { parts: readonly Part[]; first?: boolean; run: (signal: AbortSignal) => Promise<unknown>; ok: (v: never) => void; no: (e: unknown) => void; abort?: AbortController };

/** Screens until it is needed. Code comes before the files it is for. */
const due = (j: Job) => soonest(j.parts) - (j.first ? 1 : 0);

class Queue {
  private waiting: Job[] = [];
  private busy = new Set<Job>();
  constructor(
    private size: () => number,
    private open: (rank: number) => boolean,
    private recall = false,
  ) {}

  add<T>(parts: readonly Part[], run: (signal: AbortSignal) => Promise<T>, first = false) {
    const p = new Promise<T>((ok, no) => this.waiting.push({ parts, first, run, ok, no }));
    this.go();
    return p;
  }

  go = () => {
    while (this.waiting.length) {
      const first = this.waiting.reduce((a, b) => (due(b) < due(a) ? b : a));
      const r = due(first);
      if (!this.open(r)) return;
      if (this.busy.size >= this.size()) return void (this.recall && this.makeWay(r));
      this.waiting.splice(this.waiting.indexOf(first), 1);
      void this.start(first);
    }
  };

  private async start(job: Job) {
    job.abort = new AbortController();
    this.busy.add(job);
    try {
      job.ok((await job.run(job.abort.signal)) as never);
    } catch (e) {
      if (job.abort.signal.aborted) this.waiting.push(job); // recalled, not failed
      else job.no(e);
    }
    this.busy.delete(job);
    this.go();
  }

  /** On a slow line, what is needed now doesn't share it with what may be needed later. */
  private makeWay(r: number) {
    if (pace.fast()) return;
    for (const j of this.busy) if (soonest(j.parts) > r + 1.2) return j.abort!.abort();
  }
}

/** Kilobytes per second, as measured on what has been fetched so far; before that, what the browser believes. */
const pace = {
  bytes: 0,
  ms: 0,
  since: 0,
  open: 0,
  start() {
    if (!this.open++) this.since = performance.now();
  },
  stop(bytes: number) {
    this.bytes += bytes;
    if (--this.open) return;
    this.ms += performance.now() - this.since;
  },
  rate() {
    const ms = this.ms + (this.open ? performance.now() - this.since : 0);
    return this.bytes > 150_000 ? this.bytes / 1.024 / ms : ["slow-2g", "2g", "3g"].includes(line()?.effectiveType ?? "") ? 100 : 800;
  },
  fast() {
    return this.rate() > 450;
  },
};
type Line = { saveData?: boolean; effectiveType?: string };
const line = () => (navigator as Navigator & { connection?: Line }).connection;
/** The visitor has asked their browser to save data: only what is close by is fetched. */
export const sparing = () => !!line()?.saveData;

/** The opening scene has everything it has to download. */
const served = () => {
  const { plan, tasks, done } = boot.get();
  return done || (!!plan && plan.every((t) => t === "scene" || ["ok", "skip", "fail"].includes(tasks[t].status)));
};
let pictures = false;
let doneAt = 0;
/** Seconds the entrance of the opening scene lasts. Nothing heavy happens next to it, unless the visitor is already leaving. */
const ENTRANCE = 4.6;

const fetching = new Queue(
  () => (pace.fast() ? 5 : 2),
  (r) => pictures && served() && (!sparing() || r < 2.5),
  true,
);
const calm = (r: number) => boot.isDone() && (r < 2.5 || route.gone() > 0.15 || performance.now() - doneAt > ENTRANCE * 1000);
const opening = new Queue(() => (device().tier === "high" ? 3 : 2), calm);
const making = new Queue(() => 1, calm);
const go = () => {
  fetching.go();
  opening.go();
  making.go();
};

if (typeof window !== "undefined") {
  route.on(go);
  boot.subscribe(() => {
    if (boot.isDone() && !doneAt) {
      doneAt = performance.now();
      setTimeout(go, ENTRANCE * 1000 + 50);
    }
    go();
  });
}

/** Resolves when the opening scene no longer needs the line. */
export const afterOpening = () =>
  new Promise<void>((done) => {
    if (served()) return done();
    const off = boot.subscribe(() => served() && (off(), done()));
  });
/** Said by lib/frames: the photographs that stand in for everything else have arrived, so the rest may follow. */
export function picturesDone() {
  pictures = true;
  go();
}

/** A file couldn't be had: nothing is wrong with it, the connection is. */
export class Unreachable extends Error {}

async function get(path: string, signal: AbortSignal, near: boolean) {
  for (let n = 0; ; n++) {
    pace.start();
    let bytes = 0;
    try {
      const res = await fetch(asset(path), { signal, priority: near ? "high" : "low" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = await res.arrayBuffer(); // read here, so a connection lost half way is tried again too
      bytes = file.byteLength;
      return file;
    } catch (e) {
      if (signal.aborted) throw e;
      if (n >= 2) throw new Unreachable(`${path}: ${(e as Error).message}`);
    } finally {
      pace.stop(bytes);
    }
    await new Promise((r) => setTimeout(r, 600 * (n + 1)));
  }
}

const shelf = new Map<string, { parts: Part[]; file: Promise<ArrayBuffer> }>();
function order(path: string, wanted: readonly Part[]) {
  let it = shelf.get(path);
  if (it) {
    const { parts } = it;
    parts.push(...wanted.filter((p) => !parts.includes(p)));
  } else {
    const parts = [...wanted];
    it = { parts, file: fetching.add(parts, (signal) => get(path, signal, soonest(parts) < 1)) };
    it.file.catch(() => shelf.delete(path)); // asked for again, it is fetched again
    shelf.set(path, it);
  }
  return it.file;
}

/** The next moment at which the page has nothing more urgent to do. Not setTimeout: browsers hold that back by 4 ms. */
const bell = typeof MessageChannel === "undefined" ? null : new MessageChannel();
const rung: (() => void)[] = [];
if (bell) bell.port1.onmessage = () => rung.shift()?.();
const breath = () =>
  new Promise<void>((r) => {
    if (!bell) return void setTimeout(r, 0);
    rung.push(r);
    bell.port2.postMessage(0);
  });
let worked = -1e9;

export const depot = {
  /** Have it here before it is asked for. */
  stock(path: string, parts: readonly Part[]) {
    order(path, parts).catch(() => {});
  },
  /** A file, when it is here. It leaves the shelf with this: the browser keeps its own copy. */
  async take(path: string, parts: readonly Part[]) {
    try {
      return await order(path, parts);
    } finally {
      shelf.delete(path);
    }
  },
  /** Something else that is downloaded: code, for the most part. Not while the opening scene is being prepared. */
  async fetch<T>(parts: readonly Part[], run: () => Promise<T>) {
    if (!boot.isDone()) await new Promise<void>((r) => window.addEventListener("boot:done", () => r(), { once: true }));
    return fetching.add(parts, run, true);
  },
  /** Unpacking a file, and whatever it takes until its unpacked form can be let go of. */
  open: <T>(parts: readonly Part[], run: () => Promise<T>) => opening.add(parts, run),
  /** One piece of work for the page itself or the graphics card. Keep it small: nothing else happens meanwhile. */
  make<T>(parts: readonly Part[], piece: () => T) {
    return making.add(parts, async () => {
      // Somebody is waiting for it: only let the page breathe. Otherwise one piece per picture, after the picture.
      if (soonest(parts) >= 1 && !document.hidden) await new Promise((r) => requestAnimationFrame(r));
      await breath();
      worked = performance.now();
      try {
        return { it: piece() }; // wrapped: a promise in here is the caller's to wait for, not the queue's
      } finally {
        worked = performance.now();
      }
    }).then((r) => r.it);
  },
  /** Something was made just now: a slow picture says nothing about the device. */
  working: () => performance.now() - worked < 500,
};
