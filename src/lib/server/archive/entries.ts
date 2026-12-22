import "server-only";
import type { Archivist } from "./session";
import { SKETCH_BUCKET } from "@/lib/server/supabase";

export const PAGE_SIZE = 20;
/** Signed preview links live this long; a page reload issues fresh ones. */
export const SIGNED_TTL = 600;

export type Kind = "all" | "written" | "sketch" | "combined";
export type Filters = { q: string; kind: Kind; unread: boolean; fav: boolean; page: number };

export type Entry = {
  id: string;
  no: number;
  createdAt: string;
  body: string | null;
  prompt: string | null;
  sketch: { url: string | null; width: number | null; height: number | null } | null;
  read: boolean;
  fav: boolean;
  note: string;
};

export type Stats = { total: number; written: number; sketches: number; unread: number; favourites: number };

const KINDS: Kind[] = ["all", "written", "sketch", "combined"];

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export const searchText = (s: string) => s.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 100);

export function parseFilters(sp: Raw): Filters {
  const kind = one(sp.type) as Kind;
  const page = Number.parseInt(one(sp.page), 10);
  return {
    q: searchText(one(sp.q)),
    kind: KINDS.includes(kind) ? kind : "all",
    unread: one(sp.unread) === "1",
    fav: one(sp.fav) === "1",
    page: Number.isFinite(page) && page > 0 && page < 10_000 ? page : 1,
  };
}

/** Builds an /archive URL for these filters with some fields overridden. */
export function hrefFor(f: Filters, patch: Partial<Filters>) {
  const n = { ...f, ...patch };
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.kind !== "all") p.set("type", n.kind);
  if (n.unread) p.set("unread", "1");
  if (n.fav) p.set("fav", "1");
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return s ? `/archive?${s}` : "/archive";
}

/** Escapes LIKE wildcards so a search is always literal. */
export const likeLiteral = (s: string) => s.replace(/[\\%_*]/g, (c) => `\\${c}`);

export async function loadStats({ db }: Archivist): Promise<Stats> {
  const { data, error } = await db.rpc("archive_stats").single<Record<keyof Stats, number>>();
  if (error || !data) throw new Error("archive_stats failed");
  return {
    total: Number(data.total),
    written: Number(data.written),
    sketches: Number(data.sketches),
    unread: Number(data.unread),
    favourites: Number(data.favourites),
  };
}

export async function loadEntries({ db }: Archivist, f: Filters): Promise<{ entries: Entry[]; count: number }> {
  const from = (f.page - 1) * PAGE_SIZE;
  let query = db
    .from("unbuilt_submissions")
    .select("id, number, created_at, body, prompt, sketch_path, sketch_width, sketch_height, is_read, is_favourite, note", {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .order("number", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  if (f.kind === "written") query = query.not("body", "is", null).is("sketch_path", null);
  if (f.kind === "sketch") query = query.is("body", null).not("sketch_path", "is", null);
  if (f.kind === "combined") query = query.not("body", "is", null).not("sketch_path", "is", null);
  if (f.unread) query = query.eq("is_read", false);
  if (f.fav) query = query.eq("is_favourite", true);
  if (f.q) query = query.ilike("body", `%${likeLiteral(f.q)}%`);

  const { data, error, count } = await query;
  // A page past the end comes back as a range error: treat it as empty.
  if (error && error.code !== "PGRST103") throw new Error("archive query failed");
  const rows = data ?? [];

  // Short-lived signed links for the private sketches on this page only.
  const paths = rows.map((r) => r.sketch_path).filter((p): p is string => Boolean(p));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await db.storage.from(SKETCH_BUCKET).createSignedUrls(paths, SIGNED_TTL);
    for (const u of urls ?? []) if (u.path && u.signedUrl && !u.error) signed.set(u.path, u.signedUrl);
  }

  return {
    count: count ?? 0,
    entries: rows.map((r) => ({
      id: r.id,
      no: Number(r.number),
      createdAt: r.created_at,
      body: r.body,
      prompt: r.prompt,
      sketch: r.sketch_path
        ? { url: signed.get(r.sketch_path) ?? null, width: r.sketch_width, height: r.sketch_height }
        : null,
      read: r.is_read,
      fav: r.is_favourite,
      note: r.note ?? "",
    })),
  };
}
