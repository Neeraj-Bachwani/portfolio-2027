"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Ctl } from "@/components/ui/Ctl";
import { BUDGETS, EMPTY, KINDS, LIMITS, LINES, PROJECT_TYPES, readSlip, TIMELINES, type Errors, type Field, type Kind, type Slip } from "@/lib/inquiry";

const NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const PRINT: Record<Field, { label: string; jp: string; hint?: string }> = {
  name: { label: "Name", jp: "氏名" },
  email: { label: "Email", jp: "返信先" },
  company: { label: "Company", jp: "会社" },
  role: { label: "Role", jp: "職種" },
  projectType: { label: "What is it", jp: "品目" },
  message: { label: "Description", jp: "内容" },
  budget: { label: "Budget, CAD", jp: "予算", hint: "An estimate. It doesn't commit you to anything." },
  timeline: { label: "Timeline", jp: "納期" },
  links: { label: "Links", jp: "参考", hint: "References, a brief, a listing. One per line." },
};
const ASK: Record<Kind, string> = { project: "What should exist that doesn't yet?", job: "What would I be doing, and with whom?", collab: "What are you making, and where do I come in?", message: "Say anything." };
const TROUBLE: Record<string, string> = {
  rate_limited: "You have sent a few slips already. Wait ten minutes, then send this one.",
  full: "The shop has taken all it can today. Your words are still here: try again tomorrow.",
  too_large: "That is longer than the slip can hold. Shorten the description or the links.",
  offline: "The order desk isn't connected right now. Your words are still here.",
  network: "The line dropped before the slip arrived. Check your connection and send it again.",
  default: "The slip didn't go through. Nothing was lost: send it again.",
};

/** One hand-drawn circle; each use is turned a little so no two look alike. */
const Ring = ({ seed }: { seed: number }) => (
  <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none" className="slip-ring" style={{ transform: `rotate(${((seed * 37) % 5) - 2}deg) scale(${1 + ((seed * 13) % 4) / 100})` }}>
    <path pathLength={1} d="M60 3C30 0 6 7 3 19c-2 12 22 19 49 18 26-1 46-8 45-20C96 6 70 1 38 5" />
  </svg>
);

function Choices({ name, options, value, onPick, describedBy }: { name: string; options: readonly string[]; value: string; onPick: (v: string) => void; describedBy?: string }) {
  return (
    <div className="slip-choices">
      {options.map((o, i) => (
        <label key={o} className="slip-choice">
          <input type="radio" name={name} value={o} checked={value === o} onChange={() => onPick(o)} aria-describedby={describedBy} className="sr-only" />
          <Ring seed={i + name.length} />
          <span>{o}</span>
        </label>
      ))}
    </div>
  );
}

type Sent = { no: number; at: string };

/** The order slip left on the counter. */
export function OrderSlip() {
  const id = useId();
  const [slip, setSlip] = useState<Slip>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [trouble, setTrouble] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const receipt = useRef<HTMLDivElement>(null);
  const began = useRef(0);
  const key = useRef("");
  const sentKey = useRef("");

  const put = (field: Field, v: string) => {
    began.current ||= performance.now();
    setSlip((s) => ({ ...s, [field]: v }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const check = (field: Field) => {
    if (!slip[field].trim()) return; // an empty line is only a problem once it's sent
    const e = readSlip(slip).errors[field];
    setErrors((all) => ({ ...all, [field]: e }));
  };

  useEffect(() => {
    if (state === "sent") receipt.current?.focus({ preventScroll: true });
  }, [state]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    const read = readSlip(slip);
    setErrors(read.errors);
    setTrouble("");
    const first = LINES[slip.kind].find((l) => read.errors[l.field])?.field;
    if (first) {
      const el = form.current?.querySelector<HTMLElement>(`[data-line="${first}"] :is(input, textarea)`);
      el?.focus({ preventScroll: true });
      el?.closest("[data-line]")?.scrollIntoView({ block: "center", behavior: "instant" });
      return;
    }
    // the same words are the same slip, however often they are sent
    const print = JSON.stringify(read.slip);
    if (!key.current || sentKey.current !== print) {
      key.current = crypto.randomUUID();
      sentKey.current = print;
    }
    setState("sending");
    // Autofill can finish a slip faster than a person writes; the server takes such speed for a machine.
    const early = 2600 - (performance.now() - began.current);
    if (early > 0) await new Promise((r) => setTimeout(r, early));
    try {
      const res = await fetch("/api/inquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...read.slip, key: key.current, elapsed: Math.round(performance.now() - began.current), website: (form.current?.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "" }),
        signal: AbortSignal.timeout(20_000),
      });
      const body = (await res.json().catch(() => null)) as { ok: boolean; no?: number; error?: string; errors?: Errors } | null;
      if (res.ok && body?.ok && body.no) {
        setSent({ no: body.no, at: new Date().toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }) });
        setState("sent");
        return;
      }
      if (body?.errors) setErrors(body.errors);
      setTrouble(TROUBLE[body?.error ?? "default"] ?? TROUBLE.default);
    } catch {
      setTrouble(TROUBLE.network);
    }
    setState("idle");
  };

  const again = () => {
    setSlip({ ...EMPTY, name: slip.name, email: slip.email });
    setSent(null);
    setState("idle");
    began.current = 0;
    key.current = "";
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("input[type=radio]:checked")?.focus({ preventScroll: true }));
  };

  const line = (field: Field, optional: boolean | undefined, i: number) => {
    const p = PRINT[field];
    const fid = `${id}-${field}`;
    const error = errors[field];
    const note = [error && `${fid}-e`, p.hint && `${fid}-h`].filter(Boolean).join(" ") || undefined;
    const options = field === "projectType" ? PROJECT_TYPES : field === "budget" ? BUDGETS : field === "timeline" ? TIMELINES : null;
    const long = field === "message" || field === "links";
    const common = {
      id: fid,
      name: field,
      value: slip[field],
      required: !optional,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": note,
      onBlur: () => check(field),
    };
    const head: ReactNode = (
      <>
        <span aria-hidden lang="ja" className="slip-no">
          {NUMERALS[i]}
        </span>
        <span>
          {p.label}
          {optional && <span className="slip-opt"> (optional)</span>}
        </span>
        <span aria-hidden lang="ja" className="slip-jp">
          {p.jp}
        </span>
      </>
    );
    const body = (
      <div className="slip-cell">
        {options ? (
          <Choices name={field} options={options} value={slip[field]} onPick={(v) => put(field, v)} describedBy={note} />
        ) : long ? (
          <textarea {...common} rows={field === "message" ? 5 : 2} maxLength={LIMITS[field as "message" | "links"]} placeholder={field === "message" ? ASK[slip.kind] : undefined} onChange={(e) => put(field, e.target.value)} className="slip-input slip-long" />
        ) : (
          <input {...common} type={field === "email" ? "email" : "text"} inputMode={field === "email" ? "email" : undefined} autoComplete={field === "email" ? "email" : field === "name" ? "name" : field === "company" ? "organization" : "off"} maxLength={LIMITS[field as "name"]} onChange={(e) => put(field, e.target.value)} className="slip-input" />
        )}
        {p.hint && (
          <p id={`${fid}-h`} className="slip-hint">
            {p.hint}
          </p>
        )}
        {error && (
          <p id={`${fid}-e`} className="slip-error">
            {error}
          </p>
        )}
      </div>
    );
    return options ? (
      <fieldset key={field} data-line={field} data-bad={!!error} className="slip-line">
        <legend className="sr-only">
          {p.label}
          {optional ? " (optional)" : ""}
        </legend>
        <div aria-hidden className="slip-head">
          {head}
        </div>
        {body}
      </fieldset>
    ) : (
      <div key={field} data-line={field} data-bad={!!error} className="slip-line">
        <label htmlFor={fid} className="slip-head">
          {head}
        </label>
        {body}
      </div>
    );
  };

  return (
    <section id="order" data-end="form" aria-labelledby={`${id}-t`} className="end-order relative z-10">
      <div className="slip" data-state={state}>
        <header className="slip-top">
          <p aria-hidden lang="ja" className="slip-title-jp">
            注文票
          </p>
          <div>
            <h2 id={`${id}-t`} className="display slip-title">
              Let&apos;s make something.
            </h2>
            <p className="slip-lead">Nobody is at the counter, but every slip gets read. Fill this in and I&apos;ll write back.</p>
          </div>
        </header>

        {state === "sent" && sent ? (
          <div ref={receipt} tabIndex={-1} role="status" className="slip-receipt outline-none">
            <div className="slip-stamp">
              <span aria-hidden lang="ja">
                受付済
              </span>
              <strong className="display">
                Transmission
                <br />
                received.
              </strong>
              <span className="slip-stamp-no">No. {String(sent.no).padStart(4, "0")}</span>
            </div>
            <p className="slip-lead mt-14!">
              Thank you, {slip.name.trim().split(/\s+/)[0]}. It arrived {sent.at}, and the reply will go to {slip.email.trim()}.
            </p>
            <Ctl glyph="slip" onClick={again} className="mt-5">
              fill in another slip
            </Ctl>
          </div>
        ) : (
          <form ref={form} onSubmit={send} noValidate aria-busy={state === "sending"}>
            <fieldset className="slip-kinds">
              <legend className="sr-only">What is this about?</legend>
              {KINDS.map((k, i) => (
                <label key={k.id} className="slip-kind">
                  <input type="radio" name="kind" value={k.id} checked={slip.kind === k.id} onChange={() => { setSlip((s) => ({ ...s, kind: k.id })); setErrors({}); setTrouble(""); }} className="sr-only" />
                  <Ring seed={i * 3 + 1} />
                  <span aria-hidden lang="ja" className="slip-kind-jp">
                    {k.jp}
                  </span>
                  <span>{k.label}</span>
                </label>
              ))}
            </fieldset>

            <div className="slip-lines">{LINES[slip.kind].map((l, i) => line(l.field, l.optional, i))}</div>

            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Leave this empty
                <input name="website" type="text" tabIndex={-1} autoComplete="off" />
              </label>
            </div>

            <div className="slip-foot">
              <button type="submit" disabled={state === "sending"} className="slip-send">
                <span className="display">{state === "sending" ? "Sending" : "Send the slip"}</span>
                <span aria-hidden lang="ja">
                  {state === "sending" ? "送信中" : "送信"}
                </span>
              </button>
              <p role="alert" className="slip-error">
                {trouble}
              </p>
            </div>
          </form>
        )}
        <p className="slip-small">Your details are kept privately and only used to answer you.</p>
      </div>
    </section>
  );
}
