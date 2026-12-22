"use server";

import { refresh } from "next/cache";
import { factsOf, STATES, type State } from "@/lib/inquiry";
import { requireArchivist } from "@/lib/server/archive/session";
import type { ActionResult } from "../actions";

/*
 * Mutations on order slips. Each re-verifies the session and the allowlist, and
 * runs as the signed-in archivist, so RLS applies. What a visitor wrote is never
 * writable; only read state, status, archived and the private note are.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 100;
/** The distinct ids, or null when the list isn't one the archive could have sent. */
const some = (ids: unknown): string[] | null =>
  Array.isArray(ids) && ids.length > 0 && ids.length <= MAX && ids.every((id) => typeof id === "string" && UUID.test(id)) ? [...new Set<string>(ids)] : null;

async function annotate(ids: unknown, patch: Record<string, unknown>): Promise<ActionResult> {
  const { db } = await requireArchivist();
  const list = some(ids);
  if (!list) return { ok: false, error: "Invalid transmission." };
  const { data, error } = await db.from("inquiries").update(patch).in("id", list).select("id");
  if (error || !data?.length) return { ok: false, error: "Update failed. Try again." };
  refresh();
  return { ok: true, count: data.length };
}

export async function setInquiriesRead(ids: string[], read: boolean) {
  return annotate(ids, { is_read: read === true });
}

export async function setInquiriesArchived(ids: string[], archived: boolean) {
  return annotate(ids, archived === true ? { is_archived: true, is_read: true } : { is_archived: false });
}

export async function setInquiryState(id: string, state: State): Promise<ActionResult> {
  if (!STATES.some((s) => s.id === state)) return { ok: false, error: "Unknown status." };
  const f = factsOf(state);
  return annotate([id], { is_archived: f.archived, is_read: f.read, ...(f.status && { status: f.status }) });
}

export async function saveInquiryNote(id: string, note: string): Promise<ActionResult> {
  if (typeof note !== "string") return { ok: false, error: "Invalid note." };
  const clean = note.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (clean.length > 4000) return { ok: false, error: "Notes are limited to 4000 characters." };
  return annotate([id], { note: clean || null });
}

export async function purgeInquiries(ids: string[]): Promise<ActionResult> {
  const { db } = await requireArchivist();
  const list = some(ids);
  if (!list) return { ok: false, error: "Nothing to delete." };
  const { data, error } = await db.from("inquiries").delete().in("id", list).select("id");
  if (error) return { ok: false, error: "Deletion failed. Nothing was removed. Try again." };
  refresh();
  return { ok: true, count: data.length };
}
