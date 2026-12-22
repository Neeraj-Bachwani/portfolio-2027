import type { Tier } from "./device";

/**
 * What the two live worlds are made of, in parts that can be shown on their
 * own. Read by the loader (lib/depot), which fetches it ahead, and by the
 * worlds, which build it. No three.js in here.
 */
export type Part = "T" | "P" | "H" | "C" | "R" | "phone" | "room" | "market";
type Kit = {
  /** The section it belongs to, and from where to where it can be seen there (`w`: lib/builtState, lib/endState). */
  axis: "work" | "end";
  from: number;
  to: number;
  dir: "built" | "end";
  models: readonly string[];
  maps: readonly string[];
};
export const KIT: Record<Part, Kit> = {
  // the shrine: threshold, passage, hall, cairn, receiver gate
  T: { axis: "work", from: 0, to: 0.32, dir: "built", models: ["T"], maps: ["T_tex_l", "T_tex_c", "T_floor_l", "T_floor_c", "T_rough", "screens", "prints"] },
  P: { axis: "work", from: 0, to: 0.63, dir: "built", models: ["P"], maps: ["P_tex_l", "P_tex_c", "P_floor_l", "P_floor_c", "P_rough", "screens", "prints"] },
  H: { axis: "work", from: 0.3, to: 1, dir: "built", models: ["H"], maps: ["H_tex_l", "H_tex_c", "H_floor_l", "H_floor_c", "H_rough", "H_paper_l", "H_paper_c", "prints"] },
  C: { axis: "work", from: 0.3, to: 0.9, dir: "built", models: ["C"], maps: ["C_tex_l", "C_tex_c", "C_screen_l", "screens"] },
  R: { axis: "work", from: 0.5, to: 1, dir: "built", models: ["R"], maps: ["R_tex_l", "R_tex_c", "R_floor_l", "R_floor_c", "R_rough", "screens", "prints"] },
  // the other end: the telephone (which is seen all the way), the white room, the market
  phone: { axis: "end", from: 0, to: 5, dir: "end", models: ["phone"], maps: [] },
  room: { axis: "end", from: 0, to: 0.42, dir: "end", models: [], maps: ["room_floor", "room_top"] },
  market: { axis: "end", from: 0.3, to: 5, dir: "end", models: ["S", "V"], maps: ["S_tex_l", "S_tex_c", "S_floor_l", "S_floor_c", "S_rough", "V_tex_l", "V_tex_c", "signs", "lanterns"] },
};
export const PARTS = Object.keys(KIT) as Part[];
/** Can it be seen from there? */
export const spans = (p: Part, w: number) => w >= KIT[p].from && w <= KIT[p].to;
/** Every part that uses a picture: it is needed as soon as the first of them is. */
export const sharing = (map: string) => PARTS.filter((p) => KIT[p].maps.includes(map));
export const SHRINE: readonly Part[] = ["T", "P", "H", "C", "R"];
export const FINALE: readonly Part[] = ["phone", "room", "market"];

const lo = (t: Tier) => (t === "low" ? "-lo" : "");
export const modelFile = (dir: string, name: string, t: Tier) => `/models/${dir}/${name}${lo(t)}.glb`;
export const mapFile = (dir: string, name: string, t: Tier) => `/textures/${dir}/${name}${lo(t)}.avif`;
/** Everything one part needs. */
export const filesOf = (p: Part, t: Tier) => [...KIT[p].models.map((n) => modelFile(KIT[p].dir, n, t)), ...KIT[p].maps.map((n) => mapFile(KIT[p].dir, n, t))];
