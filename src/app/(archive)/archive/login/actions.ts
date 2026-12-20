"use server";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { archiveClient } from "@/lib/server/archive/session";
import { supabaseAdmin } from "@/lib/server/supabase";

export type LoginState = { error: string | null; email?: string };

/** Per network: 5 attempts per 15 minutes. Whole archive: 60 attempts a day. */
const LOGIN_LIMIT = { limit: 5, windowSec: 15 * 60, daily: 60 };
const DENIED = "Access denied.";

async function throttled(): Promise<boolean> {
  const db = supabaseAdmin();
  const secret = process.env.UNBUILT_HASH_SECRET;
  if (!db || !secret) return true; // fail closed
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
  const who = createHmac("sha256", secret).update(`login:${ip}`).digest("hex").slice(0, 40);
  const { data, error } = await db.rpc("unbuilt_take", {
    p_key: who,
    p_limit: LOGIN_LIMIT.limit,
    p_window_seconds: LOGIN_LIMIT.windowSec,
    p_daily_cap: LOGIN_LIMIT.daily,
    p_scope: "login",
  });
  return Boolean(error) || data !== "ok";
}

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password || email.length > 254 || password.length > 256) return { error: DENIED, email };

  if (await throttled()) return { error: "Too many attempts. Try again later.", email };

  const db = await archiveClient();
  if (!db) return { error: "Archive offline.", email };

  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: DENIED, email };

  // Valid credentials are not enough: the account must be on the allowlist.
  const { data: row } = await db.from("archive_admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!row) {
    await db.auth.signOut({ scope: "local" });
    return { error: DENIED, email };
  }

  redirect("/archive");
}

export async function signOut() {
  const db = await archiveClient();
  if (db) await db.auth.signOut({ scope: "local" });
  redirect("/archive/login");
}
