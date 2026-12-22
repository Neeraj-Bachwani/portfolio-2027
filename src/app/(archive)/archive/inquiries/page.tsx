import { Suspense } from "react";
import Link from "next/link";
import { KINDS, STATUSES } from "@/lib/inquiry";
import { PAGE_SIZE } from "@/lib/server/archive/entries";
import { inquiryHref, loadInquiries, loadInquiryStats, parseInquiryFilters, type InquiryFilters } from "@/lib/server/archive/inquiries";
import { requireArchivist } from "@/lib/server/archive/session";
import { ArchiveHead, Rooms } from "../Head";
import { InquiryList } from "./InquiryList";
import { STATUS_LABEL } from "./labels";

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
  const base: InquiryFilters = { kind: "all", status: "all", unread: false, archived: false, page: 1 };
  const cells = [
    { label: "Inbox", v: stats.total, href: inquiryHref(base) },
    { label: "Unread", v: stats.unread, href: inquiryHref(base, { unread: true }), hot: stats.unread > 0 },
    { label: "Replied", v: stats.replied, href: inquiryHref(base, { status: "replied" }) },
    { label: "Archived", v: stats.archived, href: inquiryHref(base, { archived: true }) },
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

      <section aria-label="Filters" className="grid gap-3 border-b border-graphite py-5">
        <div className="flex flex-wrap items-center gap-2">
          {[{ id: "all" as const, label: "All" }, ...KINDS].map((k) => (
            <Link key={k.id} href={inquiryHref(f, { kind: k.id })} className={chip(f.kind === k.id)} aria-current={f.kind === k.id ? "true" : undefined}>
              {k.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["all", ...STATUSES] as const).map((s) => (
            <Link key={s} href={inquiryHref(f, { status: s })} className={chip(f.status === s)} aria-current={f.status === s ? "true" : undefined}>
              {s === "all" ? "Any status" : STATUS_LABEL[s]}
            </Link>
          ))}
          <Link href={inquiryHref(f, { unread: !f.unread })} className={chip(f.unread)}>
            Unread only
          </Link>
          <Link href={inquiryHref(f, { archived: !f.archived })} className={chip(f.archived)}>
            Archived
          </Link>
        </div>
        <p className="annotation text-smoke">
          {pad(count)} {count === 1 ? "transmission" : "transmissions"}
        </p>
      </section>

      <InquiryList key={inquiryHref(f, { page: f.page })} inquiries={inquiries} />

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
