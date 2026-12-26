import { MEADOW_ROW } from './meadowWay';

/**
 * THE YARDS BEHIND THE MEADOW ROW (F2): one to a house, side by side against the back
 * wall, in the world's own metres. Free of three.js: `walkingObstacles.ts` reads it.
 */
const { back, start, bay, count } = MEADOW_ROW;

/** The line of the far walls, four metres out from the houses. */
export const MEADOW_YARD_X = back - 4.2;
/** Half of a yard wall's thickness. */
export const MEADOW_YARD_WALL = 0.12;
/** The walls between neighbours, from the garden wall of the house to the cheese room's end. */
export const MEADOW_YARD_LINES = [
  start - 3.88,
  ...Array.from({ length: count }, (_, i) => start + i * bay),
  start + count * bay - 0.12,
] as const;

/** From where to where along the far wall each yard's gate stands. */
export const MEADOW_GATES = [
  [146.5, 147.4],
  [152.3, 153.35],
  [156.6, 157.9],
  [161.2, 162.15],
  [168.6, 169.6],
] as const;

/** Every gate is shut, so nobody walks in a yard, nor drops into one from a wall. */
export const MEADOW_YARD_SOLIDS = [
  {
    id: 'meadow-yards',
    minX: MEADOW_YARD_X - 0.3,
    maxX: back - 0.16,
    minZ: MEADOW_YARD_LINES[0] - 0.26,
    maxZ: MEADOW_YARD_LINES[count + 1] + 0.26,
  },
];
