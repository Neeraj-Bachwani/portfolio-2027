import "server-only";
import { CONTACT } from "@/content/contact";
import { SITE } from "@/content/site";
import { KINDS } from "@/lib/inquiry";
import { supabaseAdmin } from "@/lib/server/supabase";

/**
 * The email alert for a new order slip, sent through Resend's REST API.
 *
 * The slip is already stored when this runs, so nothing here can lose one. A
 * slip whose alert didn't go out keeps `notified_at` empty: THE_ARCHIVE says so,
 * and the next slip that comes in tries it again.
 *
 * Without a verified domain Resend only delivers to the address its own account
 * is registered with, which is exactly where these go. See docs/SETUP.md.
 *
 * Env (server only; never NEXT_PUBLIC_):
 *   RESEND_API_KEY       a key with "Sending access"
 *   INQUIRY_ALERT_FROM   optional; a sender on a verified domain, once there is one
 */
const TO = CONTACT.email;
const FROM = () => process.env.INQUIRY_ALERT_FROM || "SPECIMEN <onboarding@resend.dev>";
const RETRY_DAYS = 3;

export const alertsOn = () => Boolean(process.env.RESEND_API_KEY && TO);

type Row = {
  id: string;
  number: number;
  created_at: string;
  kind: string;
  name: string;
  email: string;
  role: string | null;
  project_type: string | null;
  message: string;
  budget: string | null;
  timeline: string | null;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const line = (s: string) => s.replace(/\s+/g, " ").trim();

function letter(r: Row) {
  const no = String(r.number).padStart(4, "0");
  const kind = KINDS.find((k) => k.id === r.kind)?.label ?? r.kind;
  const when = new Date(r.created_at).toLocaleString("en-CA", { dateStyle: "long", timeStyle: "short", timeZone: "America/Edmonton" });
  const facts = (
    [
      ["From", r.name],
      ["Email", r.email],
      ["Role", r.role],
      ["What", r.project_type],
      ["Budget, CAD", r.budget],
      ["Timeline", r.timeline],
      ["Received", when],
    ] as const
  ).filter((f): f is [(typeof f)[0], string] => Boolean(f[1]));
  const archive = `${SITE.url}/archive/inquiries`;
  return {
    subject: line(`${kind} from ${r.name} (No. ${no})`).slice(0, 200),
    text: `${kind}, No. ${no}\n\n${facts.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${r.message}\n\n--\nReply to this email to answer ${r.name}.\nAll inquiries: ${archive}\n`,
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#fff;color:#111;font:16px/1.5 Arial,Helvetica,sans-serif">
<div style="max-width:600px;margin:0 auto">
<h1 style="margin:0 0 20px;padding-bottom:14px;border-bottom:3px solid #d31724;font-size:22px;line-height:1.25">${esc(kind)}, No. ${no}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;font-size:15px">${facts
      .map(([k, v]) => `<tr><td style="padding:3px 20px 3px 0;color:#666;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:3px 0;word-break:break-word">${esc(v)}</td></tr>`)
      .join("")}</table>
<p style="margin:0 0 24px;white-space:pre-wrap;word-break:break-word">${esc(r.message)}</p>
<p style="margin:0;padding-top:14px;border-top:1px solid #ddd;color:#666;font-size:14px">Reply to this email to answer ${esc(r.name)}. <a href="${esc(archive)}" style="color:#b0101c">All inquiries</a></p>
</div></body></html>`,
  };
}

async function send(r: Row): Promise<"sent" | "retry" | "refused"> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `inquiry-${r.id}`, // two attempts at one slip are one email
    },
    // The visitor's address is only ever where a reply goes, never the sender.
    body: JSON.stringify({ from: FROM(), to: [TO], reply_to: r.email, ...letter(r) }),
    signal: AbortSignal.timeout(8000),
  });
  if (res.ok) return "sent";
  // The provider's reason names no visitor; its message could, so only the code is logged.
  const why = ((await res.json().catch(() => null)) as { name?: string } | null)?.name;
  console.error("[inquiry] alert not sent", res.status, why ?? "");
  return res.status === 429 || res.status >= 500 ? "retry" : "refused";
}

/** Sends the alert for every recent slip that hasn't had one, newest first. Never throws. */
export async function sendAlerts() {
  const db = supabaseAdmin();
  if (!db || !alertsOn()) return;
  try {
    const { data, error } = await db
      .from("inquiries")
      .select("id, number, created_at, kind, name, email, role, project_type, message, budget, timeline")
      .is("notified_at", null)
      .gte("created_at", new Date(Date.now() - RETRY_DAYS * 864e5).toISOString())
      .order("created_at", { ascending: false })
      .limit(5);
    if (error) throw error;
    for (const r of data as Row[]) {
      let went = await send(r).catch(() => "retry" as const);
      if (went === "retry") {
        await new Promise((ok) => setTimeout(ok, 1500));
        went = await send(r).catch(() => "retry" as const);
      }
      if (went !== "sent") return; // the service is refusing: the rest wait for the next slip
      const done = await db.from("inquiries").update({ notified_at: new Date().toISOString() }).eq("id", r.id);
      if (done.error) throw done.error;
    }
  } catch (err) {
    console.error("[inquiry] alert failed", (err as { code?: string })?.code ?? (err instanceof Error ? err.name : "unknown"));
  }
}
