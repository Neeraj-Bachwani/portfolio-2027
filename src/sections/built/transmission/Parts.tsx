import type { CSSProperties } from "react";
import type { Project } from "@/content/projects";

/** How far each place lies to the right on the survey route, in percent. */
const ROUTE = [0, 24, 9, 38, 17, 46, 28, 6, 33, 14];

/** What it is built with. One list; its arrangement belongs to the style (transmission.css). */
export function Parts({ project: { stack, transmission } }: { project: Project }) {
  const survey = transmission.style === "survey";
  return (
    <div className="tx-parts" style={{ "--n": stack.length } as CSSProperties}>
      <h4 className="tx-label">Built with</h4>
      <div className="relative">
        {survey && (
          <svg aria-hidden viewBox={`0 0 100 ${stack.length}`} preserveAspectRatio="none" className="tx-route">
            <polyline points={stack.map((_, i) => `${ROUTE[i % 10]},${i + 0.5}`).join(" ")} />
          </svg>
        )}
        <ul>
          {stack.map((t, i) => (
            <li key={t} data-part style={survey ? ({ "--x": `${ROUTE[i % 10]}%` } as CSSProperties) : undefined}>
              <i aria-hidden>{i + 1}</i>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
