import { Suspense } from "react";
import Link from "next/link";
import { KINDS, STATES } from "@/lib/inquiry";
import { alertsOn } from "@/lib/server/notify";
import { PAGE_SIZE } from "@/lib/server/archive/entries";
import { inquiryHref, loadInquiries, loadInquiryStats, parseInquiryFilters, type InquiryFilters } from "@/lib/server/archive/inquiries";
import { requireArchivist } from "@/lib/server/archive/session";
import { ArchiveHead, Rooms } from "../Head";
import { InquiryList } from "./InquiryList";

export default function InquiriesPage({ searchParams }: PageProps<"/archive/inquiries">) {
  return (
    <main className="mx-auto min-h-dvh max-w-[1500px] px-4 pb-16 pt-4 md:px-10 md:pt-7">
      <ArchiveHead />
      <section className="border-b border-graphite py-8 md:py-12">
        <h1 className="display text-[clamp(2.6rem,9.5vw,8rem)] leading-[0.84]">Incoming transmissions</h1>
      </section>
      <Suspense fallback={<p className="annotation py-16 text-smoke">Reading the line</p>}>
        <Index searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const pad = (n: number, w = 4) => String(n).padStart(w, "0");

async function Index({ searchParams }: { searchParams: PageProps<"/archive/inquiries">["searchParams"] }) {
  const who = await requireArchivist();
  const f = parseInquiryFilters(await searchParams);
  const stats = await loadInquiryStats(who);
  if (!stats)
    return (
      <>
        <Rooms here="inquiries" unread={0} />
        <p role="alert" className="max-w-[60ch] py-12 font-sans text-base text-fog">
          The inquiries table can&apos;t be read. If this is a new setup, apply the migration 20261222000000_inquiries.sql, then reload.
        </p>
      </>
    );
  const { inquiries, count } = await loadInquiries(who, f);
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const base: InquiryFilters = { q: "", kind: "all", state: "all", unread: false, page: 1 };
  const narrowed = f.q !== "" || f.kind !== "all" || f.state !== "all" || f.unread;
  const cells = [
    { label: "Inbox", v: stats.total, href: inquiryHref(base) },
    { label: "Unread", v: stats.unread, href: inquiryHref(base, { unread: true }), hot: stats.unread > 0 },
    { label: "Replied", v: stats.replied, href: inquiryHref(base, { state: "replied" }) },
    { label: "Archived", v: stats.archived, href: inquiryHref(base, { state: "archived" }) },
  ];
  const chip = (on: boolean) =>
    `annotation inline-flex h-9 items-center border px-3 transition-colors ${on ? "border-bone bg-bone text-void!" : "border-graphite text-fog! hover:border-ash hover:text-bone!"}`;
  const page = "annotation inline-flex h-10 items-center border border-graphite px-4 text-bone! hover:bg-carbon";

  return (
    <>
      <Rooms here="inquiries" unread={stats.unread} />
      <section aria-label="Overview" className="grid grid-cols-2 gap-px border-b border-graphite bg-graphite sm:grid-cols-4">
        {cells.map((c) => (
          <Link key={c.label} href={c.href} className="grid gap-1 bg-void py-5 pl-1 pr-4 transition-colors hover:bg-carbon sm:pl-5 sm:first:pl-0">
            <span className="annotation text-smoke">{c.label}</span>
            <span className={`display text-[clamp(2.4rem,5vw,4rem)] leading-none ${c.hot ? "text-signal" : "text-bone"}`}>{pad(c.v)}</span>
          </Link>
        ))}
      </section>

      <section aria-label="Search and filters" className="grid gap-3 border-b border-graphite py-5">
        <form action="/archive/inquiries" method="get" role="search" className="flex items-stretch">
          {f.kind !== "all" && <input type="hidden" name="type" value={f.kind} />}
          {f.state !== "all" && <input type="hidden" name="status" value={f.state} />}
          {f.unread && <input type="hidden" name="unread" value="1" />}
          <label className="annotation flex items-center border border-r-0 border-graphite px-3 text-smoke" htmlFor="inquiry-q">
            Query
          </label>
          <input
            id="inquiry-q"
            name="q"
            type="search"
            defaultValue={f.q}
            key={f.q}
            maxLength={100}
            placeholder="Name, address, number or words"
            className="h-10 min-w-0 flex-1 border border-graphite bg-ink px-3 font-sans text-sm text-bone outline-none placeholder:text-smoke focus:border-signal"
          />
          <button type="submit" className="annotation h-10 border border-l-0 border-graphite px-4 text-bone! hover:bg-carbon">
            Run
          </button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          {[{ id: "all" as const, label: "All" }, ...KINDS].map((k) => (
            <Link key={k.id} href={inquiryHref(f, { kind: k.id })} className={chip(f.kind === k.id)} aria-current={f.kind === k.id ? "true" : undefined}>
              {k.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[{ id: "all" as const, label: "Inbox" }, ...STATES].map((s) => (
            <Link key={s.id} href={inquiryHref(f, { state: s.id })} className={chip(f.state === s.id)} aria-current={f.state === s.id ? "true" : undefined}>
              {s.label}
            </Link>
          ))}
          <Link href={inquiryHref(f, { unread: !f.unread })} className={chip(f.unread)}>
            Unread only
          </Link>
        </div>
        <p className="annotation text-smoke">
          {pad(count)} {count === 1 ? "transmission" : "transmissions"}
          {f.q && (
            <>
              {" "}
              matching “<span className="text-bone">{f.q}</span>”
            </>
          )}
          {narrowed && (
            <Link href={inquiryHref(base)} className="ml-4 text-bone! underline decoration-ash underline-offset-4 hover:text-signal!">
              Clear
            </Link>
          )}
        </p>
      </section>

      <InquiryList key={inquiryHref(f, { page: f.page })} inquiries={inquiries} shelf={f.state === "archived"} alerts={alertsOn()} searching={narrowed} />

      {(pages > 1 || f.page > 1) && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3 pt-6">
          {f.page > 1 ? <Link href={inquiryHref(f, { page: f.page - 1 })} className={page}>Newer</Link> : <span />}
          <span className="annotation text-smoke">
            Page {Math.min(f.page, pages)} of {pages}
          </span>
          {f.page < pages ? <Link href={inquiryHref(f, { page: f.page + 1 })} className={page}>Older</Link> : <span />}
        </nav>
      )}
    </>
  );
}
