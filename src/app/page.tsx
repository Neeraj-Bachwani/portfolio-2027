import { SystemCheckScene } from "@/components/canvas/SceneLoader";

const swatches = [
  ["void", "bg-void"],
  ["carbon", "bg-carbon"],
  ["graphite", "bg-graphite"],
  ["ash", "bg-ash"],
  ["smoke", "bg-smoke"],
  ["bone", "bg-bone"],
  ["signal", "bg-signal"],
] as const;

/**
 * Phase-1 placeholder. Confirms fonts, tokens, grain, Lenis and R3F all work.
 * The real hero replaces this in Phase 2.
 */
export default function Home() {
  return (
    <main className="relative grid min-h-dvh grid-rows-[auto_1fr_auto] gap-8 p-(--grid-gutter)">
      <header className="flex justify-between">
        <p className="annotation">45.019° N // 0xDEADBEEF</p>
        <p className="annotation">
          <span className="text-signal">[•]</span> sys.check / phase_01
        </p>
      </header>

      <section className="grid items-center gap-8 md:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="display text-giant">
            Foundation
            <br />
            <span className="text-smoke">Online_</span>
          </h1>
          <p className="mt-6 max-w-md text-fog">
            Next.js, Tailwind, R3F, GSAP, Lenis and Framer Motion are wired up. The hero lands in
            the next phase.
          </p>
        </div>
        <div className="relative aspect-square w-full max-w-xl justify-self-center border border-graphite">
          <span className="annotation absolute top-2 left-2 z-10">fig.00 — r3f probe</span>
          <SystemCheckScene />
        </div>
      </section>

      <footer className="flex flex-wrap items-end justify-between gap-6">
        <ul className="flex gap-2">
          {swatches.map(([name, cls]) => (
            <li key={name} className="flex flex-col gap-1">
              <span className={`block h-8 w-12 border border-ash ${cls}`} />
              <span className="annotation">{name}</span>
            </li>
          ))}
        </ul>
        <p className="font-mono text-xs text-smoke">Big Shoulders / Inter Tight / JetBrains Mono</p>
      </footer>
    </main>
  );
}
