import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

const GLYPHS = {
  /** the receiver, lifted */
  answer: <path d="M9.2 17.4c-1.3-3 2.9-8.6 6.6-9.2l1.5 2.6-1.9 1.7c-1.2.7-2.4 2.3-2.5 3.7l.3 2.4-3 .9z" />,
  down: <path d="M13 8.4v9.2M9.6 14.4 13 17.8l3.4-3.4" />,
  again: <path d="M17.4 13a4.4 4.4 0 1 1-1.6-3.4M16.2 7.4v2.6h-2.6" />,
  slip: <path d="M9.6 8.4h6.8v9.2H9.6zM11.6 11.4h2.8M11.6 14h2.8" />,
  sound: (
    <g className="ctl-bars">
      <path d="M9 11.6v2.8" />
      <path d="M11.7 9.6v6.8" />
      <path d="M14.4 10.8v4.4" />
      <path d="M17.1 11.9v2.2" />
    </g>
  ),
};
export type Glyph = keyof typeof GLYPHS;

/** The small dial every secondary control carries: its arc winds when you reach for it. */
export function CtlGlyph({ glyph }: { glyph: Glyph }) {
  return (
    <svg aria-hidden viewBox="0 0 26 26" className="ctl-glyph">
      <circle cx="13" cy="13" r="12.25" className="ctl-ring" />
      <circle cx="13" cy="13" r="12.25" pathLength={1} className="ctl-arc" />
      {GLYPHS[glyph]}
    </svg>
  );
}

type Props = { glyph: Glyph; children: ReactNode } & ({ href: string } & AnchorHTMLAttributes<HTMLAnchorElement> | ({ href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>));
/** A quiet, lowercase control: small dial, then what it does. */
export function Ctl({ glyph, children, className = "", ...rest }: Props) {
  const inner = (
    <>
      <CtlGlyph glyph={glyph} />
      <span className="ctl-label">{children}</span>
    </>
  );
  if (rest.href !== undefined)
    return (
      <a {...rest} className={`ctl ${className}`}>
        {inner}
      </a>
    );
  return (
    <button type="button" {...rest} className={`ctl ${className}`}>
      {inner}
    </button>
  );
}
