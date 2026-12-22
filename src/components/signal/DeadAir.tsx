import type { ReactNode } from "react";
import { asset } from "@/lib/asset";
import "./dead-air.css";

type Props = {
  /** Which picture is on the set (the-built-lab/scripts/40_signal_lost.py, 41_interrupted.py). */
  picture: "lost" | "interrupted";
  code: string;
  title: ReactNode;
  children: ReactNode;
  /** The ways out. */
  controls: ReactNode;
};

/**
 * One television on a wet floor, in the dark: the site's page for when there is
 * nothing to show. A still with a few layers of CSS over its glass, so it
 * needs no WebGL, no loading screen and no script, and brings its own styles:
 * it also has to stand where the rest of the site couldn't be loaded.
 */
export function DeadAir({ picture, code, title, children, controls }: Props) {
  const at = (w: number, type: string) => asset(`/stills/${picture}-${w}.${type}`);
  const set = (type: string) => `${at(900, type)} 900w, ${at(1600, type)} 1600w`;
  const sizes = "(min-width: 48rem) 112vh, 150vw";
  const shot = (className: string) => (
    <picture>
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <img className={className} src={at(1600, "jpg")} srcSet={set("jpg")} sizes={sizes} alt="" width={1600} height={1600} fetchPriority="high" decoding="async" />
    </picture>
  );
  return (
    <main className="dead-air">
      <div aria-hidden className="da-scene">
        {shot("da-shot")}
        <i className="da-led" />
        <div className="da-tube">
          <div className="da-tear">{shot("da-slice")}</div>
          <i className="da-roll" />
          <i className="da-dim" />
          <i className="da-tune" />
        </div>
      </div>
      <div className="da-words">
        <p className="da-code">
          <i aria-hidden />
          {code}
        </p>
        <h1>{title}</h1>
        <p className="da-line">{children}</p>
        <div className="da-ways">{controls}</div>
      </div>
      <i aria-hidden className="da-grain" />
    </main>
  );
}
