import { Suspense } from "react";
import Link from "next/link";
import { requireArchivist } from "@/lib/server/archive/session";
import { signOut } from "./login/actions";

/** The strip at the top of every archive page: whose session this is, and the way out. */
export function ArchiveHead() {
  return (
    <header className="annotation flex items-center justify-between gap-4 border-b border-graphite pb-3 text-smoke">
      <span>SPECIMEN_NB // Internal system</span>
      <Suspense fallback={<span>Session // verifying</span>}>
        <SessionBadge />
      </Suspense>
    </header>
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

/** The two collections. */
export function Rooms({ here, unread }: { here: "unbuilt" | "inquiries"; unread: number }) {
  const cls = (on: boolean) => `annotation inline-flex h-12 items-center gap-2 border-b-2 ${on ? "border-signal text-bone!" : "border-transparent text-fog! hover:text-bone!"}`;
  return (
    <nav aria-label="Collections" className="flex gap-6 border-b border-graphite">
      <Link href="/archive" className={cls(here === "unbuilt")} aria-current={here === "unbuilt" ? "page" : undefined}>
        The unbuilt
      </Link>
      <Link href="/archive/inquiries" className={cls(here === "inquiries")} aria-current={here === "inquiries" ? "page" : undefined}>
        Incoming transmissions
        {unread > 0 && <span className="shrink-0 whitespace-nowrap bg-signal px-1.5 text-void">{unread} unread</span>}
      </Link>
    </nav>
  );
}
