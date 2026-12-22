/** Photographs of the live scene, wide and tall (the-other-end-lab/scripts/stills.mjs). Used when 3D is off or can't run. */
const still = (id: string, alt: string) => ({
  id,
  name: id,
  alt,
  wide: { src: `/images/end/${id}-wide.webp`, width: 2400, height: 1350 },
  tall: { src: `/images/end/${id}-tall.webp`, width: 1080, height: 2340 },
});
export const STILLS = {
  room: still("white-room", "An endless white room. On a small black pedestal stands a red rotary telephone; its cable runs away over the floor."),
  call: still("call", "The telephone from close by, its receiver on the cradle. Right behind the pedestal the white floor ends."),
  well: still("descent", "Looking down after the falling receiver: old wooden roofs, red paper lanterns, shop signs and wires, and a wet lane far below."),
  store: still("storefront", "A tiny shop at the end of a dark lane at night: red curtains reading もしもし, a lit counter, half-open paper doors. Beside it hangs a red telephone receiver, its coiled cord going up into the dark."),
  counter: still("counter", "The unattended counter of the shop, with a cup of tea and an order slip."),
} as const;
