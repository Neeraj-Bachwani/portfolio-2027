import "server-only";
import { KINDS, STATUSES, type Kind } from "@/lib/inquiry";
import { PAGE_SIZE } from "./entries";
import type { Archivist } from "./session";

export type Status = (typeof STATUSES)[number];
export type InquiryFilters = { kind: Kind | "all"; status: Status | "all"; unread: boolean; archived: boolean; page: number };
export type Inquiry = {
  id: string;
  no: number;
  createdAt: string;
  kind: Kind;
  name: string;
  email: string;
  /** The remaining lines of the slip, label and value, in printed order. */
  lines: { label: string; value: string }[];
  message: string;
  links: string | null;
  read: boolean;
  archived: boolean;
  status: Status;
  note: string;
};
export type InquiryStats = { total: number; unread: number; open: number; replied: number; archived: number };

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseInquiryFilters(sp: Raw): InquiryFilters {
  const page = Number.parseInt(one(sp.page), 10);
  return {
    kind: KINDS.find((k) => k.id === one(sp.type))?.id ?? "all",
    status: STATUSES.find((s) => s === one(sp.status)) ?? "all",
    unread: one(sp.unread) === "1",
    archived: one(sp.archived) === "1",
    page: page > 0 && page < 10_000 ? page : 1,
  };
}

export function inquiryHref(f: InquiryFilters, patch: Partial<InquiryFilters> = {}) {
  const n = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (n.kind !== "all") p.set("type", n.kind);
  if (n.status !== "all") p.set("status", n.status);
  if (n.unread) p.set("unread", "1");
  if (n.archived) p.set("archived", "1");
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return `/archive/inquiries${s ? `?${s}` : ""}`;
}

/** Null when the table isn't there yet or can't be read: the rest of the archive carries on. */
export async function loadInquiryStats({ db }: Archivist): Promise<InquiryStats | null> {
  const { data, error } = await db.rpc("inquiry_stats").single<Record<keyof InquiryStats, number>>();
  if (error || !data) return null;
  return { total: Number(data.total), unread: Number(data.unread), open: Number(data.open), replied: Number(data.replied), archived: Number(data.archived) };
}

export async function loadInquiries({ db }: Archivist, f: InquiryFilters): Promise<{ inquiries: Inquiry[]; count: number }> {
  const from = (f.page - 1) * PAGE_SIZE;
  let query = db
    .from("inquiries")
    .select("id, number, created_at, kind, name, email, company, role, project_type, message, budget, timeline, links, is_read, is_archived, status, note", { count: "exact" })
    .eq("is_archived", f.archived)
    .order("created_at", { ascending: false })
    .order("number", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (f.kind !== "all") query = query.eq("kind", f.kind);
  if (f.status !== "all") query = query.eq("status", f.status);
  if (f.unread) query = query.eq("is_read", false);

  const { data, error, count } = await query;
  if (error && error.code !== "PGRST103") throw new Error("inquiry query failed");
  return {
    count: count ?? 0,
    inquiries: (data ?? []).map((r) => ({
      id: r.id,
      no: Number(r.number),
      createdAt: r.created_at,
      kind: r.kind,
      name: r.name,
      email: r.email,
      lines: [
        { label: "Company", value: r.company },
        { label: "Role", value: r.role },
        { label: "What", value: r.project_type },
        { label: "Budget, CAD", value: r.budget },
        { label: "Timeline", value: r.timeline },
      ].filter((l) => l.value),
      message: r.message,
      links: r.links,
      read: r.is_read,
      archived: r.is_archived,
      status: r.status,
      note: r.note ?? "",
    })),
  };
}
