"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type { Entry } from "@/lib/server/archive/entries";
import { purge, saveNote, setFavourite, setRead, type ActionResult } from "./actions";

/* ----------------------------------------------------------------- blur preference (per device) */

const BLUR_KEY = "the-archive:blur-sketches";
const blurListeners = new Set<() => void>();
const blurStore = {
  get: () => (typeof localStorage === "undefined" ? false : localStorage.getItem(BLUR_KEY) === "1"),
  set: (v: boolean) => {
    localStorage.setItem(BLUR_KEY, v ? "1" : "0");
    blurListeners.forEach((l) => l());
  },
  subscribe: (l: () => void) => {
    blurListeners.add(l);
    return () => blurListeners.delete(l);
  },
};

/* ----------------------------------------------------------------- helpers */

const pad = (n: number) => String(n).padStart(4, "0");
export const stamp = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  // UTC, so server and browser render the same text (and the terminal reads one clock).
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
};
const kindOf = (e: Entry) => (e.body && e.sketch ? "Written + sketch" : e.sketch ? "Sketch" : "Written");

export type Purging = { ids: string[]; single: boolean } | null;

/* ----------------------------------------------------------------- list */

export function EntryList({ entries }: { entries: Entry[] }) {
  const blur = useSyncExternalStore(blurStore.subscribe, blurStore.get, () => false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState<Purging>(null);
  const [preview, setPreview] = useState<Entry | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  // Forget selections that are no longer on the page (after a purge or refresh).
  const visible = new Set(entries.map((e) => e.id));
  const chosen = [...selected].filter((id) => visible.has(id));
  const allOn = entries.length > 0 && chosen.length === entries.length;

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const done = (r: ActionResult, ids: string[]) => {
    if (r.ok) {
      setSelected((s) => new Set([...s].filter((id) => !ids.includes(id))));
      setNotice({ tone: "ok", text: `${r.count ?? ids.length} ${r.count === 1 ? "entry" : "entries"} purged from the archive.` });
    } else setNotice({ tone: "error", text: r.error });
  };

  return (
    <section aria-label="Entries">
      {/* Selection + display bar */}
      <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-graphite bg-void/95 py-3 backdrop-blur-[2px]">
        <label className="annotation flex cursor-pointer items-center gap-3 text-fog">
          <Check
            checked={allOn}
            indeterminate={!allOn && chosen.length > 0}
            disabled={!entries.length}
            onChange={() => setSelected(allOn ? new Set() : new Set(entries.map((e) => e.id)))}
            label="Select all entries on this page"
          />
          {chosen.length ? `${String(chosen.length).padStart(2, "0")} selected` : "Select page"}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => blurStore.set(!blur)}
            aria-pressed={blur}
            className="annotation inline-flex h-9 items-center gap-2 border border-graphite px-3 text-fog! hover:border-ash hover:text-bone!"
          >
            <span aria-hidden className={`inline-block size-2 ${blur ? "bg-signal" : "border border-ash"}`} />
            Blur sketches
          </button>
          <button
            type="button"
            disabled={!chosen.length}
            onClick={() => setConfirm({ ids: chosen, single: false })}
            className="annotation inline-flex h-9 items-center gap-2 bg-signal px-4 text-void! transition-opacity hover:bg-signal/85 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <TrashIcon /> Purge selected
          </button>
        </div>
      </div>

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={`annotation flex items-center justify-between gap-4 border-b border-graphite py-3 ${
            notice.tone === "error" ? "text-signal" : "text-bone"
          }`}
        >
          {notice.text}
          <button type="button" onClick={() => setNotice(null)} className="annotation text-smoke! hover:text-bone!">
            Dismiss
          </button>
        </p>
      )}

      {entries.length === 0 ? (
        <p className="annotation py-16 text-center text-smoke">No entries in this view. Nothing yet exists.</p>
      ) : (
        <ol className="divide-y divide-graphite">
          {entries.map((e) => (
            <Row
              key={e.id}
              entry={e}
              blur={blur}
              selected={selected.has(e.id)}
              onSelect={() => toggle(e.id)}
              onPurge={() => setConfirm({ ids: [e.id], single: true })}
              onPreview={() => setPreview(e)}
              onError={(text) => setNotice({ tone: "error", text })}
            />
          ))}
        </ol>
      )}

      <PurgeDialog
        request={confirm}
        onClose={() => setConfirm(null)}
        onDone={(r, ids) => {
          setConfirm(null);
          done(r, ids);
        }}
      />
      <PreviewDialog entry={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

/* ----------------------------------------------------------------- row */

function Row({
  entry: e,
  blur,
  selected,
  onSelect,
  onPurge,
  onPreview,
  onError,
}: {
  entry: Entry;
  blur: boolean;
  selected: boolean;
  onSelect: () => void;
  onPurge: () => void;
  onPreview: () => void;
  onError: (text: string) => void;
}) {
  const [pending, start] = useTransition();
  const [read, setReadLocal] = useState(e.read);
  const [fav, setFavLocal] = useState(e.fav);
  const [noteOpen, setNoteOpen] = useState(Boolean(e.note));

  const run = (fn: () => Promise<ActionResult>, undo: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        undo();
        onError(r.error);
      }
    });

  return (
    <li
      className={`grid gap-x-6 gap-y-4 py-6 md:grid-cols-[auto_9.5rem_minmax(0,1fr)_auto] ${selected ? "bg-carbon/60" : ""} ${
        pending ? "opacity-70" : ""
      }`}
    >
      {/* select */}
      <div className="row-span-2 hidden pt-1 md:block">
        <Check checked={selected} onChange={onSelect} label={`Select entry ${pad(e.no)}`} />
      </div>

      {/* metadata column */}
      <div className="flex items-start justify-between gap-3 md:block">
        <div className="flex items-start gap-3 md:block">
          <span className="md:hidden">
            <Check checked={selected} onChange={onSelect} label={`Select entry ${pad(e.no)}`} />
          </span>
          <div>
            <p className="display text-2xl leading-none md:text-3xl">
              No.&nbsp;{pad(e.no)}
              {!read && <span className="ml-2 inline-block size-2 translate-y-[-0.35em] bg-signal" aria-label="Unread" />}
            </p>
            <p className="annotation mt-2 text-smoke">
              <time dateTime={e.createdAt}>{stamp(e.createdAt)}</time>
            </p>
            <p className="annotation mt-1 text-ash">{kindOf(e)}</p>
          </div>
        </div>
        <Actions
          className="md:hidden"
          read={read}
          fav={fav}
          hasNote={noteOpen}
          onRead={() => {
            const v = !read;
            setReadLocal(v);
            run(() => setRead(e.id, v), () => setReadLocal(!v));
          }}
          onFav={() => {
            const v = !fav;
            setFavLocal(v);
            run(() => setFavourite(e.id, v), () => setFavLocal(!v));
          }}
          onNote={() => setNoteOpen((o) => !o)}
          onPurge={onPurge}
        />
      </div>

      {/* content */}
      <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          {e.prompt && (
            <p className="annotation mb-3 text-fog">
              <span className="text-signal">Q //</span> {e.prompt}
            </p>
          )}
          {e.body ? (
            <p className="max-w-[68ch] whitespace-pre-wrap break-words font-sans text-[0.98rem] leading-relaxed text-bone">{e.body}</p>
          ) : (
            <p className="annotation text-ash">— No written entry. Sketch only.</p>
          )}
        </div>

        {e.sketch && (
          <div className="w-40 sm:w-44">
            {e.sketch.url ? (
              <button
                type="button"
                onClick={onPreview}
                className="group relative block w-full overflow-hidden border border-graphite bg-paper"
                aria-label={`Open sketch for entry ${pad(e.no)}`}
              >
                {/* Signed, short-lived private URL: a plain img keeps it out of any image cache. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={e.sketch.url}
                  alt=""
                  width={e.sketch.width ?? undefined}
                  height={e.sketch.height ?? undefined}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className={`aspect-[4/3] w-full object-contain transition-[filter] duration-300 ${
                    blur ? "blur-xl group-hover:blur-lg" : ""
                  }`}
                />
                <span className="annotation absolute bottom-0 left-0 bg-void px-2 py-1 text-bone">
                  {blur ? "Hidden // view" : "Expand ↗"}
                </span>
              </button>
            ) : (
              <p className="annotation border border-dashed border-ash p-3 text-ash">Sketch file missing.</p>
            )}
          </div>
        )}

        {noteOpen && (
          <NoteEditor
            id={e.id}
            initial={e.note}
            onError={onError}
            onEmptyClose={() => setNoteOpen(false)}
            className="sm:col-span-2"
          />
        )}
      </div>

      <Actions
        className="hidden md:flex md:flex-col md:items-end"
        read={read}
        fav={fav}
        hasNote={noteOpen}
        onRead={() => {
          const v = !read;
          setReadLocal(v);
          run(() => setRead(e.id, v), () => setReadLocal(!v));
        }}
        onFav={() => {
          const v = !fav;
          setFavLocal(v);
          run(() => setFavourite(e.id, v), () => setFavLocal(!v));
        }}
        onNote={() => setNoteOpen((o) => !o)}
        onPurge={onPurge}
        downloadHref={e.sketch ? `/archive/sketch/${e.id}` : undefined}
      />
    </li>
  );
}

function Actions({
  className = "",
  read,
  fav,
  hasNote,
  onRead,
  onFav,
  onNote,
  onPurge,
  downloadHref,
}: {
  className?: string;
  read: boolean;
  fav: boolean;
  hasNote: boolean;
  onRead: () => void;
  onFav: () => void;
  onNote: () => void;
  onPurge: () => void;
  downloadHref?: string;
}) {
  const btn = "annotation inline-flex h-8 items-center gap-2 px-2 text-fog! transition-colors hover:text-bone!";
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <button type="button" onClick={onRead} className={btn} aria-pressed={read} title={read ? "Mark unread" : "Mark read"}>
        <span aria-hidden className={`inline-block size-2 ${read ? "border border-ash" : "bg-signal"}`} />
        <span className="hidden md:inline">{read ? "Read" : "Unread"}</span>
        <span className="sr-only md:hidden">{read ? "Mark unread" : "Mark read"}</span>
      </button>
      <button type="button" onClick={onFav} className={`${btn} ${fav ? "text-signal!" : ""}`} aria-pressed={fav} title="Favourite">
        <span aria-hidden>{fav ? "★" : "☆"}</span>
        <span className="hidden md:inline">{fav ? "Favourite" : "Favour"}</span>
        <span className="sr-only md:hidden">Favourite</span>
      </button>
      <button type="button" onClick={onNote} className={btn} aria-expanded={hasNote} title="Private note">
        <span aria-hidden>✎</span>
        <span className="hidden md:inline">Note</span>
        <span className="sr-only md:hidden">Private note</span>
      </button>
      {downloadHref && (
        <a href={downloadHref} className={`${btn} hidden md:inline-flex`} download title="Download sketch">
          <span aria-hidden>↓</span> Sketch
        </a>
      )}
      <button type="button" onClick={onPurge} className={`${btn} hover:text-signal!`} title="Purge entry">
        <TrashIcon />
        <span className="sr-only">Purge entry</span>
      </button>
    </div>
  );
}

/* ----------------------------------------------------------------- private note */

export function NoteEditor({
  id,
  initial,
  onError,
  onEmptyClose,
  save = saveNote,
  className = "",
}: {
  id: string;
  initial: string;
  save?: (id: string, note: string) => Promise<ActionResult>;
  onError: (t: string) => void;
  onEmptyClose: () => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  const dirty = value.trim() !== saved.trim();

  return (
    <div className={`border-l-2 border-signal/70 bg-ink py-3 pl-4 pr-3 ${className}`}>
      <label className="annotation mb-2 flex items-center justify-between text-smoke" htmlFor={`note-${id}`}>
        <span>Private note // archivist only</span>
        <span className={value.length > 4000 ? "text-signal" : ""}>{value.length} / 4000</span>
      </label>
      <textarea
        id={`note-${id}`}
        value={value}
        onChange={(ev) => setValue(ev.target.value)}
        rows={3}
        maxLength={4000}
        placeholder="Why this one matters. What it could become."
        className="w-full resize-y border-0 bg-transparent font-sans text-sm leading-relaxed text-bone outline-none placeholder:text-ash"
      />
      <div className="mt-2 flex items-center justify-end gap-3">
        <span className="annotation text-smoke" aria-live="polite">
          {pending ? "Saving…" : dirty ? "Unsaved" : saved ? "Saved." : ""}
        </span>
        {!saved && !value && (
          <button type="button" onClick={onEmptyClose} className="annotation text-smoke! hover:text-bone!">
            Close
          </button>
        )}
        <button
          type="button"
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              const r = await save(id, value);
              if (r.ok) setSaved(value.trim());
              else onError(r.error);
            })
          }
          className="annotation h-8 border border-ash px-3 text-bone! hover:border-bone disabled:opacity-30"
        >
          Save note
        </button>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- dialogs */

function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return ref;
}

export function PurgeDialog({
  request,
  action = purge,
  title,
  text,
  verb = "Purge",
  onClose,
  onDone,
}: {
  request: Purging;
  action?: (ids: string[]) => Promise<ActionResult>;
  title?: string;
  text?: string;
  verb?: "Purge" | "Delete";
  onClose: () => void;
  onDone: (r: ActionResult, ids: string[]) => void;
}) {
  const ref = useModal(Boolean(request));
  const [pending, start] = useTransition();
  const n = request?.ids.length ?? 0;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(ev) => pending && ev.preventDefault()}
      aria-labelledby="purge-title"
      className="m-auto w-[min(34rem,calc(100vw-2rem))] border border-signal bg-void p-0 text-bone backdrop:bg-void/85"
    >
      <div className="border-b border-graphite px-6 py-3">
        <p className="annotation text-signal">Irreversible operation // {String(n).padStart(2, "0")}</p>
      </div>
      <div className="px-6 py-7">
        <h2 id="purge-title" className="display text-5xl leading-none">
          {title ?? (request?.single || n === 1 ? "PURGE ENTRY?" : `PURGE ${n} ENTRIES?`)}
        </h2>
        <p className="mt-4 max-w-[46ch] font-sans text-sm leading-relaxed text-fog">
          {text ??
            (request?.single || n === 1
            ? "This submission and its associated files will be permanently removed from THE_ARCHIVE. This action cannot be undone."
            : `These ${n} submissions and their associated files will be permanently removed from THE_ARCHIVE. This action cannot be undone.`)}
        </p>
      </div>
      <div className="flex justify-end gap-2 border-t border-graphite px-6 py-4">
        <button
          type="button"
          autoFocus
          disabled={pending}
          onClick={onClose}
          className="annotation h-10 border border-ash px-5 text-bone! hover:border-bone disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            request &&
            start(async () => {
              const r = await action(request.ids);
              onDone(r, request.ids);
            })
          }
          className="annotation inline-flex h-10 items-center gap-2 bg-signal px-5 text-void! hover:bg-signal/85 disabled:cursor-wait disabled:opacity-60"
        >
          <TrashIcon /> {pending ? (verb === "Purge" ? "Purging…" : "Deleting…") : verb}
        </button>
      </div>
    </dialog>
  );
}

function PreviewDialog({ entry, onClose }: { entry: Entry | null; onClose: () => void }) {
  const ref = useModal(Boolean(entry));
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(ev) => ev.target === ev.currentTarget && onClose()}
      aria-label={entry ? `Sketch, entry ${pad(entry.no)}` : "Sketch"}
      className="m-auto max-h-[94dvh] w-[min(64rem,calc(100vw-1.5rem))] border border-graphite bg-void p-0 text-bone backdrop:bg-void/90"
    >
      {entry?.sketch?.url && (
        <>
          <div className="flex items-center justify-between gap-4 border-b border-graphite px-4 py-3">
            <p className="annotation text-fog">
              No. {pad(entry.no)} {"//"} {stamp(entry.createdAt)} {"//"} {entry.sketch.width}×{entry.sketch.height}
            </p>
            <div className="flex items-center gap-4">
              <a href={`/archive/sketch/${entry.id}`} download className="annotation text-bone! hover:text-signal!">
                ↓ Download
              </a>
              <button type="button" onClick={onClose} className="annotation text-bone! hover:text-signal!">
                Close ✕
              </button>
            </div>
          </div>
          <div className="bg-paper p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={entry.sketch.url}
              alt={`Sketch submitted as entry ${pad(entry.no)}`}
              referrerPolicy="no-referrer"
              className="mx-auto max-h-[80dvh] w-auto object-contain"
            />
          </div>
        </>
      )}
    </dialog>
  );
}

/* ----------------------------------------------------------------- bits */

export function Check({
  checked,
  indeterminate = false,
  disabled = false,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      aria-label={label}
      className="size-4 cursor-pointer appearance-none border border-ash bg-transparent checked:border-signal checked:bg-signal indeterminate:border-signal indeterminate:bg-[linear-gradient(var(--color-signal),var(--color-signal))] indeterminate:bg-[length:60%_2px] indeterminate:bg-center indeterminate:bg-no-repeat focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-bone disabled:opacity-30"
    />
  );
}

export function TrashIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5" />
    </svg>
  );
}
