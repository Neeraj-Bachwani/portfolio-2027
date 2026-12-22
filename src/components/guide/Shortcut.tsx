import type { ButtonHTMLAttributes } from "react";

/** The walk ahead, as a plan: gate, gate, gate, the pile of televisions, and the way out. */
const GATES = [26, 58, 90];

/**
 * Straight to the projects: the shrine's own floor plan, with the visitor's
 * mark at its entrance. Reach for it and the mark walks the passage; the
 * televisions at the end of it switch on.
 */
export function Shortcut(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...props} className="cut pointer-events-auto">
      <span className="cut-id annotation">
        The_built <b>{"// 03"}</b>
      </span>
      <svg aria-hidden viewBox="0 0 220 44" className="cut-plan">
        <path d="M6 32H214" className="cut-floor" />
        <path d="M6 32H146" pathLength={1} className="cut-way" />
        {GATES.map((x, i) => (
          <path key={x} d={`M${x - 7} 14.5h20M${x - 5} 18.5h16M${x - 2} 14.5V32M${x + 8} 14.5V32`} className="cut-gate" style={{ transitionDelay: `${0.05 + i * 0.09}s` }} />
        ))}
        <g className="cut-sets">
          <path d="M150 21h12v11h-12zM164 23h11v9h-11zM154 11h13v9h-13zM157 3h9v7h-9z" />
        </g>
        <path d="M196 12h18M198 12V32M212 12V32" className="cut-gate cut-out" />
        <circle cx="6" cy="32" r="3.4" className="cut-you" />
      </svg>
      <span className="cut-say">go straight to projects</span>
    </button>
  );
}
