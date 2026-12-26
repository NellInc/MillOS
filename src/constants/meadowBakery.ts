/**
 * The shopfront that the shops of the Meadow row share (art entry F10) and the room behind the
 * bakery's (F7). Metres, in the world's x and z. Numbers only: walking reads this file before the
 * first picture.
 */
import { BAKERY, MEADOW_ROW } from './meadowWay';

/** The middle of shop `i` along z, and the middle of its window. */
export const shopMiddle = (i: number) => MEADOW_ROW.start + (i + 0.5) * MEADOW_ROW.bay;
export const windowMiddle = (i: number) => shopMiddle(i) + 0.79;

/**
 * A window that stands out over the stall board, under the awning. `half` runs along z from the
 * window's middle; `back` and `front` are metres out from the brick.
 */
export const SHOP_CASE = {
  half: 1.9,
  back: 0.1,
  front: 0.735,
  board: 0.57,
  transom: 2.12,
  head: 2.53,
} as const;

/** The hole in the bakery's brick behind its window. */
export const BAKERY_OPENING = {
  from: windowMiddle(0) - 1.84,
  to: windowMiddle(0) + 1.84,
  sill: SHOP_CASE.board,
  head: 2.52,
} as const;

/** The faces of the walls inside, and the underside of the plaster ceiling. */
export const BAKERY_ROOM = {
  rear: MEADOW_ROW.back + 0.2,
  front: MEADOW_ROW.front - 0.2,
  doorWall: BAKERY.left,
  ovenWall: BAKERY.end,
  ceiling: 2.685,
} as const;

/** The bread oven, built out from the wall that the bakery shares with the cycle shop. */
export const BAKERY_OVEN = {
  minX: -9.06,
  maxX: -7.3,
  middle: -8.18,
  /** The z of its front. */
  face: 153.3,
  /** Its mouth: the hearth, half its width, where the arch springs, and the crown. */
  hearth: 0.98,
  half: 0.4,
  spring: 1.14,
  crown: 1.42,
} as const;

export const BAKERY_BENCH = { minX: -6.9, maxX: -4.76, front: 153.54, seat: 0.45 } as const;
export const BAKERY_TABLE = { radius: 0.31, top: 0.74, z: 153.08 } as const;
export const BAKERY_TABLES = [-5.4, -6.44] as const;
/** Three sacks of the mill's flour against the wall by the door. */
export const BAKERY_SACKS = { minX: -9.6, maxX: -7.7, front: 149 } as const;

/**
 * What stops somebody in the room, beside the counter and the front wall, which are in
 * `MEADOW_ROW_SOLIDS`. They are a list of their own because `communityLife.ts` finds the stalls
 * in that one by number.
 */
export const MEADOW_BAKERY_SOLIDS = [
  {
    id: 'meadow-bakery-oven',
    minX: BAKERY_OVEN.minX,
    maxX: BAKERY_BENCH.minX - 0.03,
    minZ: BAKERY_OVEN.face - 0.22,
    maxZ: BAKERY.end,
  },
  {
    id: 'meadow-bakery-tables',
    minX: BAKERY_BENCH.minX - 0.02,
    maxX: BAKERY_BENCH.maxX + 0.04,
    minZ: 152.24,
    maxZ: BAKERY.end,
  },
  {
    id: 'meadow-bakery-sacks',
    minX: BAKERY.counter,
    maxX: BAKERY_SACKS.maxX + 0.06,
    minZ: BAKERY.left,
    maxZ: BAKERY_SACKS.front + 0.02,
  },
] as const;
