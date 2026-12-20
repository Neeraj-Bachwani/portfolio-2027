import { createHash, randomUUID } from "node:crypto";

/**
 * THE_UNBUILT // 02 — anonymous idea archive.
 *
 * Stores a visitor's written idea and/or sketch in Upstash Redis over its REST
 * API (no SDK). Nothing identifying is stored: no name, no email, no IP (the IP
 * is only hashed, with a secret, to rate-limit). Without storage configured the
 * route says so (503) and stores nothing; it never reports a fake success.
 *
 * Env (set automatically by the Upstash integration on Vercel):
 *   KV_REST_API_URL + KV_REST_API_TOKEN  or  UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 * Optional: UNBUILT_SALT, a secret for hashing IPs (falls back to the token).
 *
 * Redis layout:
 *   unbuilt:idea:<id>  JSON { id, text, sketch, at }
 *   unbuilt:ideas      list of ids, newest first
 *   unbuilt:count      total archived (the visitor's archive number)
 */

const MAX_TEXT = 1000;
const MAX_SKETCH_BYTES = 320_000; // decoded PNG
const MAX_BODY = 480_000; // the base64 sketch plus text and JSON overhead
const PER_IP = { limit: 3, windowSec: 600 };
const DAILY_CAP = 400;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

type Fail = "offline" | "forbidden" | "invalid" | "too_large" | "empty" | "rate_limited" | "full" | "archive";

const fail = (error: Fail, status: number, headers?: HeadersInit) =>
  Response.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store", ...headers } });

function storage() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

/** Runs Redis commands in one round trip; throws if any fails. */
async function redis(db: { url: string; token: string }, commands: (string | number)[][]) {
  const res = await fetch(`${db.url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${db.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  const bad = out.find((r) => r.error);
  if (bad) throw new Error(`redis ${bad.error}`);
  return out.map((r) => r.result);
}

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

/** Keeps line breaks and tabs, drops other control characters. */
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();

function validSketch(data: string) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!m) return false;
  const bytes = Buffer.from(m[1], "base64");
  return bytes.length > PNG_SIGNATURE.length && bytes.length <= MAX_SKETCH_BYTES && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

export async function POST(req: Request) {
  const db = storage();
  if (!db) return fail("offline", 503);
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!req.headers.get("content-type")?.includes("application/json")) return fail("invalid", 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail("too_large", 413);

  // Parse and validate before spending any rate-limit budget.
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail("too_large", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("invalid", 400);
  }
  if (!body || typeof body !== "object") return fail("invalid", 400);
  const { text, sketch, website } = body as Record<string, unknown>;
  // Honeypot: a field people never see. Anything in it is a bot.
  if (typeof website === "string" && website.length > 0) return fail("invalid", 400);
  if (text !== undefined && typeof text !== "string") return fail("invalid", 400);
  if (sketch !== undefined && sketch !== null && typeof sketch !== "string") return fail("invalid", 400);

  const note = clean(text ?? "");
  if (note.length > MAX_TEXT) return fail("too_large", 413);
  if (sketch && !validSketch(sketch)) return fail("invalid", 400);
  if (note.length < 3 && !sketch) return fail("empty", 400);

  const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
  const who = createHash("sha256")
    .update(`${process.env.UNBUILT_SALT ?? db.token}:${ip}`)
    .digest("hex")
    .slice(0, 32);
  const day = new Date().toISOString().slice(0, 10);
  const ipKey = `unbuilt:rl:${who}`;
  const dayKey = `unbuilt:day:${day}`;

  try {
    const [hits, today, ttl] = (await redis(db, [
      ["INCR", ipKey],
      ["INCR", dayKey],
      ["TTL", ipKey],
    ])) as number[];
    // Start the windows on first use (and repair a key that lost its expiry).
    const expiries: (string | number)[][] = [];
    if (hits === 1 || ttl < 0) expiries.push(["EXPIRE", ipKey, PER_IP.windowSec]);
    if (today === 1) expiries.push(["EXPIRE", dayKey, 60 * 60 * 26]);
    if (expiries.length) await redis(db, expiries);

    if (hits > PER_IP.limit) return fail("rate_limited", 429, { "Retry-After": String(ttl > 0 ? ttl : PER_IP.windowSec) });
    if (today > DAILY_CAP) return fail("full", 503);

    const id = randomUUID();
    const record = JSON.stringify({ id, text: note || null, sketch: sketch || null, at: new Date().toISOString() });
    const [, , count] = (await redis(db, [
      ["SET", `unbuilt:idea:${id}`, record],
      ["LPUSH", "unbuilt:ideas", id],
      ["INCR", "unbuilt:count"],
    ])) as [string, number, number];

    return Response.json({ ok: true, no: count }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[unbuilt] archive failed", err instanceof Error ? err.message : err);
    return fail("archive", 502);
  }
}
