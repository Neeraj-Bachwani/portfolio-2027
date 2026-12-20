import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client, authenticated with the project's secret key.
 * The `server-only` import makes any attempt to bundle this into client code a
 * build error, so the key can never reach the browser.
 *
 * Env (set in .env.local and in Vercel; never NEXT_PUBLIC_):
 *   SUPABASE_URL         https://<ref>.supabase.co
 *   SUPABASE_SECRET_KEY  sb_secret_… (or the legacy service_role key)
 */
let client: SupabaseClient | null | undefined;

export function supabaseAdmin(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}

export const SKETCH_BUCKET = "unbuilt-sketches";
