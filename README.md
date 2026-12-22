# Portfolio

Experimental, dark editorial portfolio. Next.js (App Router) · TypeScript · Tailwind v4 · React Three Fiber · GSAP + ScrollTrigger · Lenis · Framer Motion.

## Develop

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # production build
npm run lint
npm run resume  # rebuild the résumé PDF from docs/resume/content.mjs
```

Accounts, environment variables and email alerts: [docs/SETUP.md](docs/SETUP.md).

## Structure

```
src/
  app/                 routes, root layout, globals.css
  components/
    canvas/            R3F scenes (client-only, loaded via next/dynamic)
    providers/         app-wide client providers (Lenis smooth scroll)
    ui/                small reusable UI (grain overlay, annotations…)
  sections/            page sections (hero, work, about…) — built incrementally
  hooks/               React hooks (useReducedMotion…)
  lib/                 fonts, gsap plugin registration, utilities
  styles/tokens.css    design tokens (Tailwind @theme)
public/
  images/ models/ textures/   static assets (photos, .glb, maps)
```

## Conventions

- Import GSAP from `@/lib/gsap` so plugins register once; use `useGSAP` for cleanup.
- Anything WebGL goes in `components/canvas` and is imported through `SceneLoader` (no SSR).
- Colours, type scale and easing live in `src/styles/tokens.css` → Tailwind classes like `bg-void`, `text-signal`, `font-display`, `text-giant`.
