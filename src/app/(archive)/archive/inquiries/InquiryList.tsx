"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { KINDS, STATES, type State } from "@/lib/inquiry";
import type { Inquiry } from "@/lib/server/archive/inquiries";
import type { ActionResult } from "../actions";
import { Check, NoteEditor, PurgeDialog, TrashIcon, stamp, type Purging } from "../EntryList";
import { purgeInquiries, saveInquiryNote, setInquiriesArchived, setInquiriesRead, setInquiryState } from "./actions";

const pad = (n: number) => String(n).padStart(4, "0");

/** Only plain web addresses become links; anything else a visitor typed stays text. */
function Links({ text }: { text: string }) {
  return (
    <ul className="mt-4 grid gap-1 font-sans text-[0.98rem]">
      {text.split(/\s+/).filter(Boolean).map((t, i) => (
        <li key={i} className="break-all">
          {/^https?:\/\/[^\s"'<>]+$/i.test(t) ? (
            <a href={t} target="_blank" rel="noreferrer noopener nofollow" className="text-bone underline decoration-signal underline-offset-4">
              {t}
            </a>
          ) : (
            <span className="text-fog">{t}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The description may carry links too, since the slip has no line of its own for them any more. */
const withLinks = (text: string) =>
  text.split(/(https?:\/\/[^\s"'<>]+[^\s"'<>.,;:!?)])/i).map((t, i) =>
    i % 2 ? (
      <a key={i} href={t} target="_blank" rel="noreferrer noopener nofollow" className="break-all underline decoration-signal underline-offset-4">
        {t}
      </a>
    ) : (
      t
    ),
  );

const count = (n: number) => `${n} ${n === 1 ? "transmission" : "transmissions"}`;
const btn = "annotation inline-flex h-9 items-center gap-2 border border-graphite px-3 text-fog! hover:border-ash hover:text-bone! disabled:cursor-not-allowed disabled:opacity-40";

/** `shelf`: the archived ones are being looked at. `alerts`: email alerts are set up, so a missing one is worth saying. */
export function InquiryList({ inquiries, shelf, alerts, searching }: { inquiries: Inquiry[]; shelf: boolean; alerts: boolean; searching: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState<Purging>(null);
  const [notice, setNotice] = useState<{ bad: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  // Forget selections that are no longer on the page (after an action moved them away).
  const chosen = inquiries.filter((q) => selected.has(q.id));
  const ids = chosen.map((q) => q.id);
  const allOn = inquiries.length > 0 && chosen.length === inquiries.length;
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const bulk = (fn: () => Promise<ActionResult>, did: string) =>
    start(async () => {
      const r = await fn();
      setNotice(r.ok ? { bad: false, text: `${count(r.count ?? ids.length)} ${did}.` } : { bad: true, text: r.error });
      if (r.ok) setSelected(new Set());
    });
  const anyUnread = chosen.some((q) => !q.read);

  return (
    <section aria-label="Transmissions">
      <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-graphite bg-void/95 py-3 backdrop-blur-[2px]">
        <label className="annotation flex cursor-pointer items-center gap-3 text-fog">
          <Check
            checked={allOn}
            indeterminate={!allOn && chosen.length > 0}
            disabled={!inquiries.length}
            onChange={() => setSelected(allOn ? new Set() : new Set(inquiries.map((q) => q.id)))}
            label="Select all transmissions on this page"
          />
          {chosen.length ? `${chosen.length} selected` : "Select page"}
        </label>
        <div role="group" aria-label="Selected transmissions" className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={pending || !ids.length} onClick={() => bulk(() => setInquiriesRead(ids, anyUnread), anyUnread ? "marked read" : "marked unread")} className={btn}>
            {anyUnread || !ids.length ? "Mark read" : "Mark unread"}
          </button>
          <button type="button" disabled={pending || !ids.length} onClick={() => bulk(() => setInquiriesArchived(ids, !shelf), shelf ? "returned to the inbox" : "archived")} className={btn}>
            {shelf ? "Return to inbox" : "Archive"}
          </button>
          <button
            type="button"
            disabled={pending || !ids.length}
            onClick={() => setConfirm({ ids, single: false })}
            className="annotation inline-flex h-9 items-center gap-2 bg-signal px-4 text-void! transition-opacity hover:bg-signal/85 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <TrashIcon /> Delete selected
          </button>
        </div>
      </div>

      {notice && (
        <p role={notice.bad ? "alert" : "status"} className={`annotation flex items-center justify-between gap-4 border-b border-graphite py-3 ${notice.bad ? "text-signal" : "text-bone"}`}>
          {notice.text}
          <button type="button" onClick={() => setNotice(null)} className="annotation text-smoke! hover:text-bone!">
            Dismiss
          </button>
        </p>
      )}
      {inquiries.length ? (
        <ol className="divide-y divide-graphite">
          {inquiries.map((q) => (
            <Row
              key={q.id}
              q={q}
              alerts={alerts}
              selected={selected.has(q.id)}
              onSelect={() => toggle(q.id)}
              onError={(text) => setNotice({ bad: true, text })}
              onPurge={() => setConfirm({ ids: [q.id], single: true })}
            />
          ))}
        </ol>
      ) : (
        <p className="annotation py-16 text-center text-smoke">{searching ? "Nothing matches. Clear the search or the filters to see everything." : "Nothing here. The line is quiet."}</p>
      )}
      <PurgeDialog
        request={confirm}
        action={purgeInquiries}
        verb="Delete"
        title={(confirm?.ids.length ?? 1) === 1 ? "Delete transmission?" : `Delete ${confirm?.ids.length} transmissions?`}
        text={
          (confirm?.ids.length ?? 1) === 1
            ? "This message, the sender's details and your note will be permanently deleted. This can't be undone. To keep it out of the way instead, archive it."
            : "These messages, the senders' details and your notes will be permanently deleted. This can't be undone. To keep them out of the way instead, archive them."
        }
        onClose={() => setConfirm(null)}
        onDone={(r, gone) => {
          setConfirm(null);
          if (r.ok) setSelected((s) => new Set([...s].filter((id) => !gone.includes(id))));
          setNotice(r.ok ? { bad: false, text: `${count(r.count ?? gone.length)} deleted.` } : { bad: true, text: r.error });
        }}
      />
    </section>
  );
}

/** Copies the address; where the browser refuses the clipboard, says so instead of pretending. */
function CopyAddress({ email }: { email: string }) {
  const [said, setSaid] = useState("");
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    const ok = await navigator.clipboard?.writeText(email).then(
      () => true,
      () => false,
    );
    setSaid(ok ? "Copied" : "Couldn't copy");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaid(""), 2200);
  };
  return (
    <button type="button" onClick={copy} className={btn}>
      <span aria-live="polite">{said || "Copy address"}</span>
    </button>
  );
}

function Row({ q, alerts, selected, onSelect, onError, onPurge }: { q: Inquiry; alerts: boolean; selected: boolean; onSelect: () => void; onError: (t: string) => void; onPurge: () => void }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState(Boolean(q.note));
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) onError(r.error);
    });
  const kind = KINDS.find((k) => k.id === q.kind)?.label ?? q.kind;
  const subject = encodeURIComponent(`Re: your ${kind.toLowerCase()} (No. ${pad(q.no)})`);
  const reply = `mailto:${encodeURIComponent(q.email).replace("%40", "@")}?subject=${subject}`;
  const shelved = q.state === "archived";

  return (
    <li className={`grid gap-x-8 gap-y-5 py-7 md:grid-cols-[13rem_minmax(0,1fr)_auto] ${selected ? "bg-carbon/60" : ""} ${pending ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        <span className="pt-1">
          <Check checked={selected} onChange={onSelect} label={`Select transmission ${pad(q.no)}`} />
        </span>
        <div>
          <p className="display text-2xl leading-none md:text-3xl">
            No.&nbsp;{pad(q.no)}
            {!q.read && <span className="ml-2 inline-block size-2 translate-y-[-0.35em] bg-signal" role="img" aria-label="Unread" />}
          </p>
          <p className="annotation mt-2 text-smoke">
            <time dateTime={q.createdAt}>{stamp(q.createdAt)}</time>
          </p>
          <p className="annotation mt-1 text-fog">{kind}</p>
          {alerts && !q.alerted && <p className="annotation mt-1 text-smoke">No email alert</p>}
        </div>
      </div>

      <div className="min-w-0">
        <h2 className="break-words font-sans text-xl font-semibold text-bone">{q.name}</h2>
        <p className="break-all font-sans text-[0.98rem] text-bone">{q.email}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={reply} className="annotation inline-flex h-9 items-center bg-bone px-4 text-void! hover:bg-paper">
            Reply by email
          </a>
          <CopyAddress email={q.email} />
        </div>
        {q.lines.length > 0 && (
          <dl className="mt-4 grid max-w-[68ch] grid-cols-[auto_1fr] gap-x-6 gap-y-1 font-sans text-[0.98rem]">
            {q.lines.map((l) => (
              <div key={l.label} className="contents">
                <dt className="text-smoke">{l.label}</dt>
                <dd className="break-words text-bone">{l.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-4 max-w-[68ch] whitespace-pre-wrap break-words font-sans text-[0.98rem] leading-relaxed text-bone">{withLinks(q.message)}</p>
        {q.links && <Links text={q.links} />}
        {note && <NoteEditor id={q.id} initial={q.note} save={saveInquiryNote} onError={onError} onEmptyClose={() => setNote(false)} className="mt-5 max-w-[68ch]" />}
      </div>

      <div className="flex flex-wrap content-start items-start gap-2 md:w-40 md:flex-col">
        <label className="annotation flex h-9 items-center border border-graphite bg-ink pl-3 text-smoke">
          <span className="sr-only">Status of transmission {pad(q.no)}</span>
          <select value={q.state} disabled={pending} onChange={(e) => run(() => setInquiryState(q.id, e.target.value as State))} className="h-full bg-ink pr-2 text-bone outline-none focus-visible:outline-1 focus-visible:outline-bone">
            {STATES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={pending} onClick={() => run(() => setInquiriesRead([q.id], !q.read))} className={btn}>
          {q.read ? "Mark unread" : "Mark read"}
        </button>
        <button type="button" onClick={() => setNote((o) => !o)} aria-expanded={note} className={btn}>
          Note
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => setInquiriesArchived([q.id], !shelved))} className={btn}>
          {shelved ? "Return to inbox" : "Archive"}
        </button>
        <button type="button" onClick={onPurge} className={`${btn} hover:text-signal!`}>
          <TrashIcon /> Delete
        </button>
      </div>
    </li>
  );
}
