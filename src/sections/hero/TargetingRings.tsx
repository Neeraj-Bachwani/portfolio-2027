import { heroDom } from "@/lib/heroState";

const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

/**
 * Crimson targeting reticle locked to the sculpture's head (the "core" anchor).
 * Pure SVG; the 3D scene moves the wrapper every frame.
 */
export function TargetingRings() {
  return (
    <div
      ref={(el) => {
        if (el) heroDom.anchors.set("core", el);
        return () => void heroDom.anchors.delete("core");
      }}
      className="pointer-events-none absolute top-0 left-0 will-change-transform"
    >
      <div data-scroll="rings">
        <svg
          data-intro="rings"
          viewBox="-260 -260 520 520"
          className="h-[min(78vw,560px)] w-[min(78vw,560px)] -translate-x-1/2 -translate-y-1/2 overflow-visible text-signal"
          fill="none"
          stroke="currentColor"
        >
          {/* Outer ring with degree ticks */}
          <circle r="235" strokeWidth="0.6" opacity="0.35" />
          <g className="origin-center animate-[spin_90s_linear_infinite]" opacity="0.55">
            {TICKS.map((a) => (
              <line
                key={a}
                x1="0"
                y1={a % 45 === 0 ? -235 : -235}
                x2="0"
                y2={a % 45 === 0 ? -222 : -229}
                strokeWidth={a % 45 === 0 ? 1 : 0.5}
                transform={`rotate(${a})`}
              />
            ))}
          </g>
          {/* Dashed tracking ring, counter-rotating */}
          <circle
            r="200"
            strokeWidth="0.7"
            strokeDasharray="2 10"
            opacity="0.6"
            className="origin-center animate-[spin_60s_linear_infinite_reverse]"
          />
          {/* Arc segments */}
          <g strokeWidth="1.2" opacity="0.8">
            <path d="M -150 -150 A 212 212 0 0 1 150 -150" pathLength="1" strokeDasharray="0.18 0.82" />
            <path d="M 150 150 A 212 212 0 0 1 -150 150" pathLength="1" strokeDasharray="0.18 0.82" />
          </g>
          {/* Crosshair with a gap around the face */}
          <g strokeWidth="0.6" opacity="0.5">
            <line x1="-258" y1="0" x2="-150" y2="0" />
            <line x1="150" y1="0" x2="258" y2="0" />
            <line x1="0" y1="-258" x2="0" y2="-170" />
            <line x1="0" y1="170" x2="0" y2="258" />
          </g>
          {/* Corner brackets */}
          <g strokeWidth="0.8" opacity="0.7">
            <path d="M -250 -215 V -250 H -215" />
            <path d="M 215 -250 H 250 V -215" />
            <path d="M 250 215 V 250 H 215" />
            <path d="M -215 250 H -250 V 215" />
          </g>
          <text x="244" y="-6" fill="currentColor" stroke="none" fontSize="11" fontWeight="800" fontFamily="var(--font-mono)" letterSpacing="1">
            TRK-00
          </text>
          <text x="-258" y="-12" fill="currentColor" stroke="none" fontSize="11" fontWeight="800" fontFamily="var(--font-mono)" letterSpacing="1" opacity="0.7">
            045°
          </text>
        </svg>
      </div>
    </div>
  );
}
