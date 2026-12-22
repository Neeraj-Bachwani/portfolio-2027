"use client";

import { useState, useTransition } from "react";
import { KINDS, STATUSES } from "@/lib/inquiry";
import type { Inquiry } from "@/lib/server/archive/inquiries";
import type { ActionResult } from "../actions";
import { NoteEditor, PurgeDialog, TrashIcon, stamp, type Purging } from "../EntryList";
import { purgeInquiries, saveInquiryNote, setInquiryArchived, setInquiryRead, setInquiryStatus } from "./actions";
import { STATUS_LABEL } from "./labels";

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

export function InquiryList({ inquiries }: { inquiries: Inquiry[] }) {
  const [confirm, setConfirm] = useState<Purging>(null);
  const [notice, setNotice] = useState<{ bad: boolean; text: string } | null>(null);
  return (
    <section aria-label="Transmissions">
      {notice && (
        <p role={notice.bad ? "alert" : "status"} className={`annotation border-b border-graphite py-3 ${notice.bad ? "text-signal" : "text-bone"}`}>
          {notice.text}
        </p>
      )}
      {inquiries.length ? (
        <ol className="divide-y divide-graphite">
          {inquiries.map((q) => (
            <Row key={q.id} q={q} onError={(text) => setNotice({ bad: true, text })} onPurge={() => setConfirm({ ids: [q.id], single: true })} />
          ))}
        </ol>
      ) : (
        <p className="annotation py-16 text-center text-smoke">Nothing here. The line is quiet.</p>
      )}
      <PurgeDialog
        request={confirm}
        action={purgeInquiries}
        verb="Delete"
        title="Delete transmission?"
        text="This message, the sender's details and your note will be permanently deleted. This can't be undone. To keep it out of the way instead, archive it."
        onClose={() => setConfirm(null)}
        onDone={(r) => {
          setConfirm(null);
          setNotice(r.ok ? { bad: false, text: "Transmission deleted." } : { bad: true, text: r.error });
        }}
      />
    </section>
  );
}

function Row({ q, onError, onPurge }: { q: Inquiry; onError: (t: string) => void; onPurge: () => void }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState(Boolean(q.note));
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) onError(r.error);
    });
  const btn = "annotation inline-flex h-9 items-center gap-2 border border-graphite px-3 text-fog! hover:border-ash hover:text-bone! disabled:opacity-40";
  const kind = KINDS.find((k) => k.id === q.kind)?.label ?? q.kind;
  const subject = encodeURIComponent(`Re: your ${kind.toLowerCase()} (No. ${pad(q.no)})`);

  return (
    <li className={`grid gap-x-8 gap-y-5 py-7 md:grid-cols-[13rem_minmax(0,1fr)_auto] ${pending ? "opacity-70" : ""}`}>
      <div>
        <p className="display text-2xl leading-none md:text-3xl">
          No.&nbsp;{pad(q.no)}
          {!q.read && <span className="ml-2 inline-block size-2 translate-y-[-0.35em] bg-signal" role="img" aria-label="Unread" />}
        </p>
        <p className="annotation mt-2 text-smoke">
          <time dateTime={q.createdAt}>{stamp(q.createdAt)}</time>
        </p>
        <p className="annotation mt-1 text-fog">{kind}</p>
      </div>

      <div className="min-w-0">
        <h2 className="break-words font-sans text-xl font-semibold text-bone">{q.name}</h2>
        <a href={`mailto:${encodeURIComponent(q.email).replace("%40", "@")}?subject=${subject}`} className="break-all font-sans text-[0.98rem] text-bone underline decoration-signal underline-offset-4">
          {q.email}
        </a>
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
          <select value={q.status} disabled={pending} onChange={(e) => run(() => setInquiryStatus(q.id, e.target.value))} className="h-full bg-ink pr-2 text-bone outline-none focus-visible:outline-1 focus-visible:outline-bone">
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={pending} onClick={() => run(() => setInquiryRead(q.id, !q.read))} className={btn}>
          {q.read ? "Mark unread" : "Mark read"}
        </button>
        <button type="button" onClick={() => setNote((o) => !o)} aria-expanded={note} className={btn}>
          Note
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => setInquiryArchived(q.id, !q.archived))} className={btn}>
          {q.archived ? "Return to inbox" : "Archive"}
        </button>
        <button type="button" onClick={onPurge} className={`${btn} hover:text-signal!`}>
          <TrashIcon /> Delete
        </button>
      </div>
    </li>
  );
}
