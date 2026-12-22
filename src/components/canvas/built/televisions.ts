/**
 * The five project televisions of the cairn, in channel order. Purely
 * physical: `set` is the place in world.json, `tube` the number written into
 * the glass geometry. What they show is decided in content/projects.ts.
 */
export const TELEVISIONS = [
  { set: "base", tube: 0 },
  { set: "right", tube: 1 },
  { set: "middle", tube: 3 },
  { set: "top", tube: 4 },
  { set: "left", tube: 2 },
] as const;
