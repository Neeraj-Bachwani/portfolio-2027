"use server";

import { refresh } from "next/cache";
import { requireArchivist } from "@/lib/server/archive/session";
import { SKETCH_BUCKET } from "@/lib/server/supabase";

/*
 * THE_ARCHIVE mutations. Each one re-verifies the session and the allowlist on
 * the server, validates its input, and runs as the signed-in archivist so RLS
 * applies. Only is_read, is_favourite and note are writable at all.
 */

export type ActionResult = { ok: true; count?: number } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NOTE = 4000;
const MAX_PURGE = 100;

async function annotate(id: unknown, patch: Record<string, unknown>): Promise<ActionResult> {
  const { db } = await requireArchivist();
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Invalid entry." };
  const { data, error } = await db.from("unbuilt_submissions").update(patch).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "Update failed. Try again." };
  refresh();
  return { ok: true };
}

export async function setRead(id: string, read: boolean) {
  return annotate(id, { is_read: read === true });
}

export async function setFavourite(id: string, fav: boolean) {
  return annotate(id, { is_favourite: fav === true });
}

export async function saveNote(id: string, note: string) {
  if (typeof note !== "string") return { ok: false, error: "Invalid note." } satisfies ActionResult;
  const clean = note.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (clean.length > MAX_NOTE) return { ok: false, error: `Notes are limited to ${MAX_NOTE} characters.` } satisfies ActionResult;
  return annotate(id, { note: clean || null });
}

/**
 * Permanent deletion. Sketch files go first, then the rows (which carry the
 * notes and flags with them). If the files cannot be removed, nothing is
 * deleted. If the rows then fail, the entries stay listed and purging again
 * finishes the job: removing an already-removed file is not an error.
 */
export async function purge(ids: string[]): Promise<ActionResult> {
  const { db } = await requireArchivist();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_PURGE) return { ok: false, error: "Nothing to purge." };
  const unique = [...new Set(ids)];
  if (!unique.every((id) => typeof id === "string" && UUID.test(id))) return { ok: false, error: "Invalid entry." };

  const { data: rows, error: readError } = await db.from("unbuilt_submissions").select("id, sketch_path").in("id", unique);
  if (readError) return { ok: false, error: "Purge failed. Nothing was removed. Try again." };
  if (!rows.length) {
    refresh();
    return { ok: true, count: 0 };
  }

  const paths = rows.map((r) => r.sketch_path).filter((p): p is string => Boolean(p));
  if (paths.length) {
    const { error: fileError } = await db.storage.from(SKETCH_BUCKET).remove(paths);
    if (fileError) return { ok: false, error: "Sketch files could not be removed. Nothing was purged. Try again." };
  }

  const { data: gone, error: rowError } = await db
    .from("unbuilt_submissions")
    .delete()
    .in(
      "id",
      rows.map((r) => r.id),
    )
    .select("id");
  if (rowError || (gone?.length ?? 0) !== rows.length) {
    refresh();
    return { ok: false, error: "Files removed, but some entries remain. Purge again to finish." };
  }

  refresh();
  return { ok: true, count: gone.length };
}
