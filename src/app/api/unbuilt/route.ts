import { createHmac, randomUUID } from "node:crypto";
import sharp from "sharp";
import { SKETCH_BUCKET, supabaseAdmin } from "@/lib/server/supabase";
import { PROMPTS } from "@/sections/about/prompts";

/**
 * THE_UNBUILT // 02 — anonymous idea archive.
 *
 * The notebook posts multipart form data here; this route is the only writer.
 * Text and metadata go to Postgres (public.unbuilt_submissions), sketches are
 * re-encoded server-side to lossless WebP and stored in the private
 * `unbuilt-sketches` bucket. Public roles are denied everything by RLS; this
 * route uses the secret key (see src/lib/server/supabase.ts).
 *
 * No personal data is stored. The visitor's IP is only HMAC-hashed (with
 * UNBUILT_HASH_SECRET) to rate-limit, in a short-lived throttle table.
 * Success is reported only after the row is committed; a sketch whose row
 * fails to save is deleted before the failure is reported.
 *
 * Schema: supabase/migrations/20261220000000_unbuilt_archive.sql
 */

const MAX_TEXT = 1000;
const MAX_UPLOAD = 640_000; // the PNG the notebook sends
const MAX_BODY = 720_000; // multipart overhead included
const MAX_STORED = 524_288; // the bucket's own limit
const MAX_W = 2000;
const MAX_H = 3000;
const PER_IP = { limit: 3, windowSec: 600 };
const DAILY_CAP = 400;
const MIN_COMPOSE_MS = 2500; // humans don't write and send in under 2.5s
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Fail =
  | "offline"
  | "forbidden"
  | "invalid"
  | "too_large"
  | "empty"
  | "rate_limited"
  | "full"
  | "archive";

const fail = (error: Fail, status: number, headers?: HeadersInit) =>
  Response.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store", ...headers } });

const done = (no: number, status = 201) =>
  Response.json({ ok: true, no }, { status, headers: { "Cache-Control": "no-store" } });

/** Same-origin only: the notebook is the only legitimate client. */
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

/** Keeps line breaks and tabs; drops other control and invisible formatting characters. */
const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : null;
};

type Sketch = { webp: Buffer; width: number; height: number };

/** Decodes the uploaded PNG, checks it, and re-encodes it as lossless WebP (which also strips any metadata). */
async function readSketch(file: File): Promise<Sketch | "invalid" | "too_large" | "empty"> {
  if (file.size > MAX_UPLOAD) return "too_large";
  if (file.type !== "image/png") return "invalid";
  const input = Buffer.from(await file.arrayBuffer());
  try {
    // Header first (no decode), so oversize is reported as such before the pixel limit trips.
    const meta = await sharp(input, { limitInputPixels: false }).metadata();
    if (meta.format !== "png" || !meta.width || !meta.height || (meta.pages ?? 1) > 1) return "invalid";
    if (meta.width > MAX_W || meta.height > MAX_H) return "too_large";
    const img = sharp(input, { limitInputPixels: MAX_W * MAX_H, failOn: "error" });
    const stats = await img.stats();
    const alpha = stats.channels[3];
    if (alpha && alpha.max === 0) return "empty"; // a blank sheet
    const webp = await img.webp({ lossless: true, effort: 4 }).toBuffer();
    if (webp.length > MAX_STORED) return "too_large";
    return { webp, width: meta.width, height: meta.height };
  } catch {
    return "invalid";
  }
}

export async function POST(req: Request) {
  const db = supabaseAdmin();
  const secret = process.env.UNBUILT_HASH_SECRET;
  if (!db || !secret) return fail("offline", 503);
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data")) return fail("invalid", 415);
  const length = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(length)) return fail("invalid", 411);
  if (length > MAX_BODY) return fail("too_large", 413);

  // ---- Parse and validate everything before touching storage or the rate limit.
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("invalid", 400);
  }
  // Honeypot: a field people never see. Anything in it is a bot.
  if (field(form, "website")) return fail("invalid", 400);
  const key = field(form, "key");
  if (!key || !UUID.test(key)) return fail("invalid", 400);
  const composed = Number(field(form, "elapsed"));
  if (!Number.isFinite(composed) || composed < MIN_COMPOSE_MS) return fail("invalid", 400);

  const rawText = form.get("text");
  if (rawText !== null && typeof rawText !== "string") return fail("invalid", 400);
  const note = clean(rawText ?? "");
  if (note.length > MAX_TEXT) return fail("too_large", 413);

  const rawPrompt = field(form, "prompt");
  const promptIndex = rawPrompt === null ? null : Number(rawPrompt);
  if (promptIndex !== null && !(Number.isInteger(promptIndex) && promptIndex >= 0 && promptIndex < PROMPTS.length))
    return fail("invalid", 400);
  const prompt = promptIndex === null ? null : PROMPTS[promptIndex];

  const upload = form.get("sketch");
  if (upload !== null && !(upload instanceof File)) return fail("invalid", 400);
  let sketch: Sketch | null = null;
  if (upload) {
    const read = await readSketch(upload);
    if (read === "invalid") return fail("invalid", 400);
    if (read === "too_large") return fail("too_large", 413);
    if (read !== "empty") sketch = read;
  }
  if (note.length < 3 && !sketch) return fail("empty", 400);

  try {
    // ---- A retry of a draft that already landed gets the same answer, and costs nothing.
    const prior = await db.from("unbuilt_submissions").select("number").eq("idempotency_key", key).maybeSingle();
    if (prior.error) throw prior.error;
    if (prior.data) return done(prior.data.number, 200);

    // ---- Rate limit (per hashed IP, plus a daily cap), atomically in Postgres.
    const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
    const who = createHmac("sha256", secret).update(ip).digest("hex").slice(0, 40);
    const take = await db.rpc("unbuilt_take", {
      p_key: who,
      p_limit: PER_IP.limit,
      p_window_seconds: PER_IP.windowSec,
      p_daily_cap: DAILY_CAP,
    });
    if (take.error) throw take.error;
    if (take.data === "rate_limited") return fail("rate_limited", 429, { "Retry-After": String(PER_IP.windowSec) });
    if (take.data === "full") return fail("full", 503);

    // ---- Store: sketch first, then the row. If the row fails, the sketch goes too.
    const id = randomUUID();
    const path = sketch ? `${id}.webp` : null;
    if (sketch && path) {
      const up = await db.storage
        .from(SKETCH_BUCKET)
        .upload(path, sketch.webp, { contentType: "image/webp", upsert: false, cacheControl: "31536000" });
      if (up.error) throw up.error;
    }

    const row = await db
      .from("unbuilt_submissions")
      .insert({
        id,
        body: note.length ? note : null,
        sketch_path: path,
        sketch_width: sketch?.width ?? null,
        sketch_height: sketch?.height ?? null,
        prompt,
        idempotency_key: key,
      })
      .select("number")
      .single();

    if (row.error) {
      if (path) await db.storage.from(SKETCH_BUCKET).remove([path]).catch(() => undefined);
      // Two copies of the same draft raced: the other one won; answer with it.
      if (row.error.code === "23505") {
        const won = await db.from("unbuilt_submissions").select("number").eq("idempotency_key", key).maybeSingle();
        if (won.data) return done(won.data.number, 200);
      }
      throw row.error;
    }
    return done(row.data.number);
  } catch (err) {
    console.error("[unbuilt] archive failed", err instanceof Error ? err.message : err);
    return fail("archive", 502);
  }
}
