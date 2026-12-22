import "server-only";
import { KINDS, STATES, stateOf, type Kind, type State } from "@/lib/inquiry";
import { likeLiteral, PAGE_SIZE, searchText } from "./entries";
import type { Archivist } from "./session";

/** `state: "all"` is the inbox: everything that isn't archived. */
export type InquiryFilters = { q: string; kind: Kind | "all"; state: State | "all"; unread: boolean; page: number };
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
  state: State;
  note: string;
  /** Whether the email alert for it was accepted for delivery. */
  alerted: boolean;
};
export type InquiryStats = { total: number; unread: number; open: number; replied: number; archived: number };

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseInquiryFilters(sp: Raw): InquiryFilters {
  const page = Number.parseInt(one(sp.page), 10);
  return {
    q: searchText(one(sp.q)),
    kind: KINDS.find((k) => k.id === one(sp.type))?.id ?? "all",
    state: STATES.find((s) => s.id === one(sp.status))?.id ?? "all",
    unread: one(sp.unread) === "1",
    page: page > 0 && page < 10_000 ? page : 1,
  };
}

export function inquiryHref(f: InquiryFilters, patch: Partial<InquiryFilters> = {}) {
  const n = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.kind !== "all") p.set("type", n.kind);
  if (n.state !== "all") p.set("status", n.state);
  if (n.unread) p.set("unread", "1");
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
    .select("id, number, created_at, kind, name, email, company, role, project_type, message, budget, timeline, links, is_read, is_archived, status, note, notified_at", { count: "exact" })
    .eq("is_archived", f.state === "archived")
    .order("created_at", { ascending: false })
    .order("number", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (f.kind !== "all") query = query.eq("kind", f.kind);
  if (f.state === "new" || f.state === "read") query = query.eq("status", "new").eq("is_read", f.state === "read");
  else if (f.state !== "all" && f.state !== "archived") query = query.eq("status", f.state);
  if (f.unread) query = query.eq("is_read", false);
  if (f.q) query = query.ilike("haystack", `%${likeLiteral(f.q)}%`);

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
      state: stateOf({ read: r.is_read, archived: r.is_archived, status: r.status }),
      note: r.note ?? "",
      alerted: r.notified_at !== null,
    })),
  };
}
