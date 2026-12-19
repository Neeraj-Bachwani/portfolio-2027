/**
 * Full-viewport film grain. Pure SVG turbulence, no image asset, no JS.
 * Sits above content and ignores pointer events.
 */
export function GrainOverlay() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none fixed inset-0 z-50 h-full w-full mix-blend-overlay"
      style={{ opacity: "var(--grain-opacity)" }}
    >
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#grain)" />
    </svg>
  );
}
