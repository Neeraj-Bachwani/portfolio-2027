import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getArchivist } from "@/lib/server/archive/session";
import { LoginForm } from "./LoginForm";

export default function ArchiveLogin() {
  return (
    <main className="relative grid min-h-dvh grid-rows-[auto_1fr_auto] px-5 py-5 md:px-10 md:py-8">
      <Suspense>
        <AlreadyIn />
      </Suspense>

      <header className="annotation flex items-center justify-between gap-4 border-b border-graphite pb-3 text-smoke">
        <span>SPECIMEN_NB // Internal system</span>
        <span className="hidden sm:inline">Terminal 02-A</span>
      </header>

      <section className="grid content-center gap-12 py-14 md:grid-cols-[1.2fr_1fr] md:items-end md:gap-16">
        <div>
          <p className="annotation mb-5 text-smoke">Restricted index // 00</p>
          <h1 className="display text-[clamp(3.4rem,15vw,10rem)] leading-[0.82]">
            THE_ARCHIVE<span className="text-signal">_</span>
          </h1>
          <p className="annotation mt-6 flex items-center gap-3 text-signal">
            <span aria-hidden className="inline-block size-2 bg-signal" />
            Authorized personnel only.
          </p>
        </div>

        <div className="w-full max-w-md md:justify-self-end">
          <LoginForm />
        </div>
      </section>

      <footer className="annotation flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-graphite pt-3 text-ash">
        <span>No public registration</span>
        <span>Session // encrypted · HTTP-only</span>
      </footer>
    </main>
  );
}

/** A signed-in archivist who lands here goes straight to the index. */
async function AlreadyIn() {
  if (await getArchivist()) redirect("/archive");
  return null;
}
