"use server";

import { refresh } from "next/cache";
import { STATUSES } from "@/lib/inquiry";
import { requireArchivist } from "@/lib/server/archive/session";
import type { ActionResult } from "../actions";

/*
 * Mutations on order slips. Each re-verifies the session and the allowlist, and
 * runs as the signed-in archivist, so RLS applies. What a visitor wrote is never
 * writable; only read state, status, archived and the private note are.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const valid = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

async function annotate(id: unknown, patch: Record<string, unknown>): Promise<ActionResult> {
  const { db } = await requireArchivist();
  if (!valid(id)) return { ok: false, error: "Invalid transmission." };
  const { data, error } = await db.from("inquiries").update(patch).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "Update failed. Try again." };
  refresh();
  return { ok: true };
}

export async function setInquiryRead(id: string, read: boolean) {
  return annotate(id, { is_read: read === true });
}

export async function setInquiryArchived(id: string, archived: boolean) {
  return annotate(id, archived === true ? { is_archived: true, is_read: true } : { is_archived: false });
}

export async function setInquiryStatus(id: string, status: string): Promise<ActionResult> {
  if (!STATUSES.some((s) => s === status)) return { ok: false, error: "Unknown status." };
  return annotate(id, status === "new" ? { status } : { status, is_read: true });
}

export async function saveInquiryNote(id: string, note: string): Promise<ActionResult> {
  if (typeof note !== "string") return { ok: false, error: "Invalid note." };
  const clean = note.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (clean.length > 4000) return { ok: false, error: "Notes are limited to 4000 characters." };
  return annotate(id, { note: clean || null });
}

export async function purgeInquiries(ids: string[]): Promise<ActionResult> {
  const { db } = await requireArchivist();
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(valid)) return { ok: false, error: "Nothing to delete." };
  const { data, error } = await db.from("inquiries").delete().in("id", [...new Set(ids)]).select("id");
  if (error) return { ok: false, error: "Deletion failed. Nothing was removed. Try again." };
  refresh();
  return { ok: true, count: data.length };
}
