import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * THE_ARCHIVE data access layer.
 *
 * Every archive page, query and server action goes through `requireArchivist()`.
 * It asks Supabase Auth to verify the session (not just decode the cookie) and
 * then checks the allowlist (public.archive_admins). The returned client acts
 * as that user, so Postgres RLS (private.is_archivist()) is the final gate.
 *
 * Env (server only; never NEXT_PUBLIC_):
 *   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
 */

/** Session cookies: HTTP-only, scoped to /archive, a week at most. */
export const ARCHIVE_COOKIE_OPTIONS = {
  path: "/archive",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 7,
};

export function archiveEnv() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

/** A Supabase client bound to the visitor's archive session cookies. */
export async function archiveClient(): Promise<SupabaseClient | null> {
  const env = archiveEnv();
  if (!env) return null;
  const jar = await cookies();
  // The auth client reads the clock as soon as it is created: keep it out of any prerender.
  await io();
  return createServerClient(env.url, env.key, {
    cookieOptions: ARCHIVE_COOKIE_OPTIONS,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, { ...options, ...ARCHIVE_COOKIE_OPTIONS, maxAge: options.maxAge === 0 ? 0 : ARCHIVE_COOKIE_OPTIONS.maxAge });
        } catch {
          // Rendering cannot set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type Archivist = { id: string; email: string | null; db: SupabaseClient };

/** Verified user + allowlist check. Null when either fails. Memoised per request. */
export const getArchivist = cache(async (): Promise<Archivist | null> => {
  const db = await archiveClient();
  if (!db) return null;
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  const { data: row, error: rowError } = await db
    .from("archive_admins")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (rowError || !row) return null;
  return { id: data.user.id, email: data.user.email ?? null, db };
});

/** Use at the top of every protected page and action. Redirects anyone else to the login page. */
export async function requireArchivist(): Promise<Archivist> {
  const who = await getArchivist();
  if (!who) redirect("/archive/login");
  return who;
}
