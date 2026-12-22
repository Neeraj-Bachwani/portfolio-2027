import { createHmac } from "node:crypto";
import { after } from "next/server";
import { EMPTY, KINDS, readSlip, type Errors, type Field, type Kind, type Slip } from "@/lib/inquiry";
import { sendAlerts } from "@/lib/server/notify";
import { supabaseAdmin } from "@/lib/server/supabase";

/**
 * THE_OTHER_END // 04 — order slips.
 *
 * The contact form posts JSON here; this route is the only writer. It judges
 * the slip with the same rules as the form (src/lib/inquiry.ts), rate-limits by
 * an HMAC of the visitor's IP (never the IP itself), and answers with success
 * only once the row is committed. Reading is for THE_ARCHIVE alone. The email
 * alert goes out after the answer and can't change it (src/lib/server/notify.ts).
 *
 * Schema: supabase/migrations/20261222000000_inquiries.sql
 */
const MAX_BODY = 32_000;
const PER_IP = { limit: 4, windowSec: 600 };
const DAILY_CAP = 150;
const MIN_COMPOSE_MS = 2500; // the form itself never sends sooner
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NO_STORE = { "Cache-Control": "no-store" };

type Fail = "offline" | "forbidden" | "invalid" | "too_large" | "rate_limited" | "full" | "archive";
const fail = (error: Fail, status: number, extra?: { errors?: Errors; headers?: HeadersInit }) =>
  Response.json({ ok: false, error, errors: extra?.errors }, { status, headers: { ...NO_STORE, ...extra?.headers } });
const done = (no: number, status = 201) => Response.json({ ok: true, no }, { status, headers: NO_STORE });

/** Same-origin only: the form is the only legitimate client. */
function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const db = supabaseAdmin();
  const secret = process.env.UNBUILT_HASH_SECRET;
  if (!db || !secret) return fail("offline", 503);
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail("invalid", 415);
  const length = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(length)) return fail("invalid", 411);
  if (length > MAX_BODY) return fail("too_large", 413);

  let raw: Record<string, unknown>;
  try {
    raw = await req.json();
  } catch {
    return fail("invalid", 400);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("invalid", 400);
  if (raw.website) return fail("invalid", 400); // a field people never see
  if (typeof raw.key !== "string" || !UUID.test(raw.key)) return fail("invalid", 400);
  if (typeof raw.elapsed !== "number" || !(raw.elapsed >= MIN_COMPOSE_MS)) return fail("invalid", 400);
  if (!KINDS.some((k) => k.id === raw.kind)) return fail("invalid", 400);

  const given: Slip = { ...EMPTY, kind: raw.kind as Kind };
  for (const f of Object.keys(EMPTY) as (keyof Slip)[]) {
    if (f === "kind" || raw[f] === undefined) continue;
    if (typeof raw[f] !== "string") return fail("invalid", 400);
    given[f as Field] = raw[f];
  }
  const { slip, errors } = readSlip(given);
  if (Object.keys(errors).length) return fail("invalid", 422, { errors });

  const key = raw.key;
  const prior = () => db.from("inquiries").select("number").eq("idempotency_key", key).maybeSingle();
  try {
    // A retry of a slip that already landed gets the same answer, and costs nothing.
    const before = await prior();
    if (before.error) throw before.error;
    if (before.data) return done(before.data.number, 200);

    const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
    const take = await db.rpc("unbuilt_take", {
      p_key: createHmac("sha256", secret).update(ip).digest("hex").slice(0, 40),
      p_limit: PER_IP.limit,
      p_window_seconds: PER_IP.windowSec,
      p_daily_cap: DAILY_CAP,
      p_scope: "inquiry",
    });
    if (take.error) throw take.error;
    if (take.data === "rate_limited") return fail("rate_limited", 429, { headers: { "Retry-After": String(PER_IP.windowSec) } });
    if (take.data === "full") return fail("full", 503);

    const row = await db
      .from("inquiries")
      .insert({
        idempotency_key: key,
        kind: slip.kind,
        name: slip.name,
        email: slip.email,
        role: slip.role || null,
        project_type: slip.projectType || null,
        message: slip.message,
        budget: slip.budget || null,
        timeline: slip.timeline || null,
      })
      .select("number")
      .single();
    if (row.error) {
      if (row.error.code === "23505") {
        const won = await prior(); // two copies of one slip raced: answer with the one that landed
        if (won.data) return done(won.data.number, 200);
      }
      throw row.error;
    }
    after(sendAlerts);
    return done(row.data.number);
  } catch (err) {
    // The code only: a database message could quote what the visitor wrote.
    console.error("[inquiry] not stored", (err as { code?: string })?.code ?? (err instanceof Error ? err.name : "unknown"));
    return fail("archive", 502);
  }
}
