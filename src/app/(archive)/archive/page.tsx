import { Suspense } from "react";
import Link from "next/link";
import { requireArchivist } from "@/lib/server/archive/session";
import { hrefFor, loadEntries, loadStats, PAGE_SIZE, parseFilters, type Filters, type Kind, type Stats } from "@/lib/server/archive/entries";
import { signOut } from "./login/actions";
import { EntryList } from "./EntryList";

export default function ArchivePage({ searchParams }: PageProps<"/archive">) {
  return (
    <main className="mx-auto min-h-dvh max-w-[1500px] px-4 pb-16 pt-4 md:px-10 md:pt-7">
      <header className="annotation flex items-center justify-between gap-4 border-b border-graphite pb-3 text-smoke">
        <span>SPECIMEN_NB // Internal system</span>
        <Suspense fallback={<span>Session // verifying</span>}>
          <SessionBadge />
        </Suspense>
      </header>

      <section className="grid gap-3 border-b border-graphite py-8 md:grid-cols-[1fr_auto] md:items-end md:py-12">
        <div>
          <p className="annotation mb-3 text-smoke">Restricted index // 00</p>
          <h1 className="display text-[clamp(3rem,13vw,9.5rem)] leading-[0.82]">
            THE_ARCHIVE<span className="text-signal">_</span>
          </h1>
        </div>
        <p className="annotation text-fog md:max-w-56 md:text-right">An index of things yet to exist.</p>
      </section>

      <Suspense fallback={<Loading />}>
        <Index searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SessionBadge() {
  const who = await requireArchivist();
  return (
    <span className="flex items-center gap-4">
      <span className="hidden max-w-[28ch] truncate sm:inline">Archivist // {who.email}</span>
      <form action={signOut}>
        <button type="submit" className="annotation text-bone! underline decoration-ash underline-offset-4 hover:text-signal!">
          Log out
        </button>
      </form>
    </span>
  );
}

function Loading() {
  return (
    <p className="annotation py-16 text-smoke" aria-live="polite">
      Retrieving index…
    </p>
  );
}

async function Index({ searchParams }: { searchParams: PageProps<"/archive">["searchParams"] }) {
  const who = await requireArchivist();
  const f = parseFilters(await searchParams);
  const [stats, { entries, count }] = await Promise.all([loadStats(who), loadEntries(who, f)]);
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  return (
    <>
      <Overview stats={stats} f={f} />
      <Controls f={f} count={count} />
      <EntryList key={hrefFor(f, {})} entries={entries} />
      <Pager f={f} pages={pages} count={count} />
    </>
  );
}

const pad = (n: number, w = 4) => String(n).padStart(w, "0");

function Overview({ stats, f }: { stats: Stats; f: Filters }) {
  const cells: { k: string; label: string; v: number; href: string; hot?: boolean }[] = [
    { k: "01", label: "Total", v: stats.total, href: "/archive" },
    { k: "02", label: "Written", v: stats.written, href: hrefFor(f, { kind: "written", page: 1 }) },
    { k: "03", label: "Sketches", v: stats.sketches, href: hrefFor(f, { kind: "sketch", page: 1 }) },
    { k: "04", label: "Unread", v: stats.unread, href: hrefFor(f, { unread: true, page: 1 }), hot: stats.unread > 0 },
    { k: "05", label: "Favourites", v: stats.favourites, href: hrefFor(f, { fav: true, page: 1 }) },
  ];
  return (
    // Hairlines come from the 1px gaps over a graphite ground.
    <section aria-label="Overview" className="grid grid-cols-2 gap-px border-b border-graphite bg-graphite sm:grid-cols-5">
      {cells.map((c, i) => (
        <Link
          key={c.k}
          href={c.href}
          className={`grid gap-1 bg-void py-5 pl-1 pr-4 transition-colors hover:bg-carbon sm:pl-5 sm:first:pl-0 ${
            i === 0 ? "col-span-2 sm:col-span-1" : ""
          }`}
        >
          <span className="annotation text-smoke">
            [{c.k}] {c.label}
          </span>
          <span className={`display text-[clamp(2.4rem,5vw,4rem)] leading-none ${c.hot ? "text-signal" : "text-bone"}`}>
            {pad(c.v)}
          </span>
        </Link>
      ))}
    </section>
  );
}

const KIND_LABEL: Record<Kind, string> = { all: "All", written: "Written", sketch: "Sketch", combined: "Combined" };

function Controls({ f, count }: { f: Filters; count: number }) {
  const chip = (on: boolean) =>
    `annotation inline-flex h-9 items-center border px-3 transition-colors ${
      on ? "border-bone bg-bone text-void!" : "border-graphite text-fog! hover:border-ash hover:text-bone!"
    }`;
  return (
    <section aria-label="Search and filters" className="grid gap-4 border-b border-graphite py-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <form action="/archive" method="get" role="search" className="flex items-stretch gap-0">
        {f.kind !== "all" && <input type="hidden" name="type" value={f.kind} />}
        {f.unread && <input type="hidden" name="unread" value="1" />}
        {f.fav && <input type="hidden" name="fav" value="1" />}
        <label className="annotation flex items-center border border-r-0 border-graphite px-3 text-smoke" htmlFor="archive-q">
          Query
        </label>
        <input
          id="archive-q"
          name="q"
          type="search"
          defaultValue={f.q}
          maxLength={100}
          placeholder="Search written ideas"
          className="h-10 min-w-0 flex-1 border border-graphite bg-ink px-3 font-sans text-sm text-bone outline-none placeholder:text-ash focus:border-signal"
        />
        <button type="submit" className="annotation h-10 border border-l-0 border-graphite px-4 text-bone! hover:bg-carbon">
          Run
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
          <Link key={k} href={hrefFor(f, { kind: k, page: 1 })} className={chip(f.kind === k)} aria-current={f.kind === k ? "true" : undefined}>
            {KIND_LABEL[k]}
          </Link>
        ))}
        <span aria-hidden className="mx-1 hidden h-5 w-px bg-graphite sm:block" />
        <Link href={hrefFor(f, { unread: !f.unread, page: 1 })} className={chip(f.unread)} aria-pressed={f.unread}>
          Unread
        </Link>
        <Link href={hrefFor(f, { fav: !f.fav, page: 1 })} className={chip(f.fav)} aria-pressed={f.fav}>
          ★ Favourites
        </Link>
      </div>

      <p className="annotation text-smoke lg:col-span-2">
        {pad(count)} {count === 1 ? "entry" : "entries"}
        {f.q && (
          <>
            {" "}
            matching “<span className="text-bone">{f.q}</span>”
          </>
        )}
        {(f.q || f.kind !== "all" || f.unread || f.fav) && (
          <>
            {" // "}
            <Link href="/archive" className="text-bone! underline decoration-ash underline-offset-4 hover:text-signal!">
              Clear
            </Link>
          </>
        )}
      </p>
    </section>
  );
}

function Pager({ f, pages, count }: { f: Filters; pages: number; count: number }) {
  if (count <= PAGE_SIZE && f.page === 1) return null;
  const link = "annotation inline-flex h-10 items-center border border-graphite px-4 text-bone! hover:bg-carbon";
  const off = "annotation inline-flex h-10 items-center border border-graphite/50 px-4 text-ash";
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 pt-6">
      {f.page > 1 ? (
        <Link href={hrefFor(f, { page: f.page - 1 })} className={link}>
          ← Newer
        </Link>
      ) : (
        <span className={off}>← Newer</span>
      )}
      <span className="annotation text-smoke">
        Page {pad(Math.min(f.page, pages), 2)} / {pad(pages, 2)}
      </span>
      {f.page < pages ? (
        <Link href={hrefFor(f, { page: f.page + 1 })} className={link}>
          Older →
        </Link>
      ) : (
        <span className={off}>Older →</span>
      )}
    </nav>
  );
}
