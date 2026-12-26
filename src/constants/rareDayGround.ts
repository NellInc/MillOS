/**
 * Where a rare day stands in the market square (art E18), in the village's own frame,
 * metres: world x is village x minus 190. The square's north side, between the well and
 * the baker's, is nobody's way: the market keeps to z -4.7 and over.
 *
 * No three.js here: `walkingObstacles.ts` reads `rareDaySolids`.
 */
import { VILLAGE_X } from './marketLayout';

/** Two rows of trestle tables, one behind the other, each with a bench on either side. */
export const SUPPER_TABLES = {
  /** Middle of each table; it runs along x. */
  rows: [
    { x: -0.7, z: -6.55 },
    { x: 1.0, z: -9.35 },
  ],
  long: 5.4,
  wide: 0.8,
  top: 0.74,
  /** From the middle of the table to the middle of a bench. */
  bench: 0.66,
  benchWide: 0.27,
  benchTop: 0.445,
  seats: 9,
} as const;
/** The middle of a seat, counted along x, on the north (-1) or the south (1) bench. */
export function supperSeat(row: 0 | 1, side: -1 | 1, seat: number) {
  const { rows, long, seats, bench } = SUPPER_TABLES;
  return {
    x: rows[row].x + (seat + 0.5 - seats / 2) * (long / seats),
    z: rows[row].z + side * bench,
    /** Facing the table. */
    yaw: side > 0 ? Math.PI : 0,
  };
}
/**
 * The poles the lamps hang from, and the cask by the east end. The square's two brick
 * flower beds are at x 5.05 to 7.75, either side, and z -9.95 to -8.85.
 */
export const SUPPER_POLES = [
  [-5.6, -4.95],
  [0.2, -4.95],
  [6.0, -4.95],
  [-5.6, -10.95],
  [0.2, -10.95],
  [6.0, -10.95],
] as const;
export const SUPPER_CASK = { x: 4.85, z: -7.3 } as const;
export const SUPPER_FIDDLER = { x: -5.1, z: -8.1, yaw: Math.PI / 2 } as const;

export interface RareSolid {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}
const box = (id: string, x: number, z: number, halfX: number, halfZ: number): RareSolid => ({
  id: `rare-${id}`,
  minX: VILLAGE_X + x - halfX,
  maxX: VILLAGE_X + x + halfX,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});
export const SUPPER_SOLIDS: readonly RareSolid[] = [
  ...SUPPER_TABLES.rows.map(({ x, z }, i) =>
    box(
      `table-${i}`,
      x,
      z,
      SUPPER_TABLES.long / 2,
      SUPPER_TABLES.bench + SUPPER_TABLES.benchWide / 2
    )
  ),
  ...SUPPER_POLES.map(([x, z], i) => box(`pole-${i}`, x, z, 0.2, 0.2)),
  box('cask', SUPPER_CASK.x, SUPPER_CASK.z, 0.36, 0.75),
];

/** The fair: a roundabout, the engine that drives it (it faces west) and a hoopla stall. */
export const FAIR_RIDE = { x: -1.85, z: -8.0, radius: 3.0 } as const;
export const FAIR_ENGINE = { x: 4.65, z: -7.65 } as const;
export const FAIR_HOOPLA = { x: 8.7, z: -7.55, radius: 1.15 } as const;
export const FAIR_POLES = [
  [1.75, -4.95],
  [9.5, -4.95],
] as const;
export const FAIR_SOLIDS: readonly RareSolid[] = [
  // The round steps, in three boxes.
  box('ride-0', FAIR_RIDE.x, FAIR_RIDE.z, 3.1, 1.3),
  box('ride-1', FAIR_RIDE.x, FAIR_RIDE.z, 2.25, 2.25),
  box('ride-2', FAIR_RIDE.x, FAIR_RIDE.z, 1.3, 3.05),
  box('engine', FAIR_ENGINE.x - 0.05, FAIR_ENGINE.z, 2.35, 1.12),
  box('hoopla', FAIR_HOOPLA.x, FAIR_HOOPLA.z, 1.1, 1.1),
  ...FAIR_POLES.map(([x, z], i) => box(`fair-pole-${i}`, x, z, 0.16, 0.16)),
];

/** What stands there now: none, but while the day's scenery is out. */
let standing: readonly RareSolid[] = [];
export const setRareDaySolids = (solids: readonly RareSolid[]): void => {
  standing = solids;
};
/** Whether a body of `radius` at a place would be in a table, a pole or a roundabout. */
export function rareDayBlocks(x: number, z: number, radius: number): boolean {
  for (const solid of standing)
    if (
      x + radius > solid.minX &&
      x - radius < solid.maxX &&
      z + radius > solid.minZ &&
      z - radius < solid.maxZ
    )
      return true;
  return false;
}
