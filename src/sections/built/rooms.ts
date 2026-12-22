import { CAIRN_STOP } from "@/lib/builtState";

type Glass = readonly [left: number, top: number, width: number, height: number, down: number, across: number];
type Still = { src: string; width: number; height: number };

const wide = (n: string): Still => ({ src: `/images/built/${n}.webp`, width: 1920, height: 1080 });
const tall = (n: string): Still => ({ src: `/images/built/${n}-tall.webp`, width: 1080, height: 2340 });

/** The four rooms, in walking order. `stop` is where the live camera stands (0 → 1); `from` is where the room begins. */
export const ROOMS = [
  { id: "threshold", name: "Threshold", stop: 0.1, from: 0, wide: wide("threshold"), tall: tall("threshold"), alt: "A monumental vermilion torii at night, flanked by two televisions showing a mouth and a pair of eyes." },
  { id: "passage", name: "Passage", stop: 0.42, from: 0.29, wide: wide("passage"), tall: tall("passage"), alt: "A passage of red gates lit by darkroom safelights, hung with drying photographic prints." },
  { id: "cairn", name: "Cairn", stop: CAIRN_STOP, from: 0.56, wide: wide("cairn-dark"), tall: tall("cairn-dark"), alt: "A cairn of stacked televisions in a paper-walled hall. Five of the screens carry project names." },
  { id: "gate", name: "Receiver gate", stop: 0.94, from: 0.86, wide: wide("gate"), tall: tall("gate"), alt: "A gate built from receivers with a satellite dish behind its lintel, standing against white light." },
] as const;

export const roomAt = (w: number) => ROOMS.reduce((k, r, i) => (w >= r.from ? i : k), 0);

/**
 * The glass of the five televisions in the two photographs of the cairn, in
 * channel order: left, top, width, height in percent, then its slant down and
 * across. In the photographs these sets are switched off, so they never need
 * to be taken again when a project changes. From the render cameras, by
 * the-built-lab/world/scripts/hotspots.mjs.
 */
export const GLASS: { wide: Glass; tall: Glass }[] = [
  { wide: [42.86,68.59,11.48,15.96,-0.016,-0.0023], tall: [36.6,59.08,21.54,7.75,-0.009,-0.0019] },
  { wide: [61.03,73.24,6.51,11.35,-0.0561,0.023], tall: [70.68,61.38,12.5,5.53,-0.0343,0.0194] },
  { wide: [46.23,53.43,7.36,9.88,0.0015,-0.0002], tall: [42.87,51.68,13.89,4.84,0.0017,-0.0001] },
  { wide: [46.12,40.56,6.53,9.08,0.0536,-0.001], tall: [42.65,45.35,12.37,4.48,0.0517,-0.0009] },
  { wide: [28.11,64.31,8.2,11.6,0.0163,-0.0403], tall: [9.14,56.93,15.37,5.6,0.0126,-0.0356] },
];
