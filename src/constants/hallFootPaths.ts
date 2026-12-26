/**
 * WHERE THE HALL'S FLOOR IS WORN BY FEET (B17).
 *
 * The lines the crew really walks in a day, worked out from everybody's sampled
 * day in `communityLife.ts` and set down as plain data, with the marked walks a
 * visitor is led along (`hallWalks.ts`). The slab is smoother and darker on
 * them, and the green walkways have lost paint there.
 *
 * Drawn only: nobody walks by this list. If a round moves, move its line here;
 * `workedFloor.test.ts` samples the crew's day and fails when the worn floor and
 * the feet have come apart.
 */
import { HALL_WALKS } from './hallWalks';
import type { RealmPoint } from './publicRealmLayout';

export interface FootPath {
  readonly points: readonly RealmPoint[];
  /** Half the width of the trodden strip, metres. */
  readonly half: number;
  /** How worn it is, 0 to 1. */
  readonly wear: number;
}

/** The crew's own ways. */
const CREW: readonly FootPath[] = [
  // Up and down the west side, past the mills' ends and the shift desk: three ways side by side.
  {
    points: [
      [-31.1, 33.8],
      [-31.2, -12],
      [-33.6, -12.2],
    ],
    half: 0.5,
    wear: 0.9,
  },
  {
    points: [
      [-31.8, 34.6],
      [-31.9, -11],
      [-33.6, -11.6],
    ],
    half: 0.45,
    wear: 0.8,
  },
  {
    points: [
      [-32.3, 35.4],
      [-32.4, -7.8],
      [-33.6, -8.4],
    ],
    half: 0.45,
    wear: 0.8,
  },
  {
    points: [
      [-33, 26.4],
      [-33, -3.2],
      [-33.7, -3.6],
    ],
    half: 0.45,
    wear: 0.7,
  },
  // Along the front of the mills, and in to each one's controls.
  {
    points: [
      [-32.2, 35.4],
      [-14, 35.3],
      [16.8, 35.6],
      [17.4, 31.4],
    ],
    half: 0.55,
    wear: 0.95,
  },
  {
    points: [
      [-31.2, 34.8],
      [-10.4, 34.7],
      [-10, 31.4],
    ],
    half: 0.45,
    wear: 0.8,
  },
  {
    points: [
      [-30.6, 34.2],
      [-23.6, 34.1],
      [-23.4, 31.4],
    ],
    half: 0.4,
    wear: 0.7,
  },
  {
    points: [
      [-30.4, 27],
      [-33, 26.6],
    ],
    half: 0.35,
    wear: 0.55,
  },
  // Behind the packing floor and down to each line.
  {
    points: [
      [-33.8, -4.4],
      [-32.6, -5.2],
      [10.8, -5.2],
      [11.4, -10.6],
    ],
    half: 0.55,
    wear: 0.95,
  },
  {
    points: [
      [-33.6, -7],
      [-32.4, -6.4],
      [-11.6, -6.5],
      [-3.8, -6.8],
      [-3, -9.6],
    ],
    half: 0.5,
    wear: 0.8,
  },
  {
    points: [
      [-11.5, -6.4],
      [-11.4, -8.4],
      [-11.6, -10.6],
      [-10.8, -8.8],
      [-3.8, -8.8],
      [-1.2, -9],
    ],
    half: 0.42,
    wear: 0.75,
  },
  {
    points: [
      [-10, -4.4],
      [-7.2, -5.8],
      [3.6, -6],
      [4, -10.8],
    ],
    half: 0.45,
    wear: 0.8,
  },
  // To the quiet room, and across to the pallets.
  {
    points: [
      [-10, -4.4],
      [-26.8, -4.2],
      [-27, 10],
    ],
    half: 0.45,
    wear: 0.75,
  },
  {
    points: [
      [-20, 2],
      [-20.2, -1.2],
      [-29.6, -1.7],
      [-29.6, -13],
      [-31.2, -14.2],
      [-31.2, -18.4],
    ],
    half: 0.42,
    wear: 0.7,
  },
  // To the rooms at the back, round the end of the packing line.
  {
    points: [
      [-31.2, -18.4],
      [-26, -19],
      [-25.6, -23],
      [-16.8, -23.4],
      [-16.6, -30.6],
      [-15.2, -31],
    ],
    half: 0.48,
    wear: 0.8,
  },
  // The shift gate to the shipping end.
  {
    points: [
      [-33.8, 41.5],
      [-12, 40.8],
    ],
    half: 0.5,
    wear: 0.65,
  },
];

/** Along the painted walkways. */
const WALKWAYS: readonly FootPath[] = [
  // West: one line on the lane's outer side, one on its inner, as people keep to their own.
  {
    points: [
      [-36.9, -42],
      [-37, -20],
      [-37, 9.6],
      [-36.6, 24],
      [-36.8, 42],
    ],
    half: 0.46,
    wear: 0.74,
  },
  {
    points: [
      [-38.4, -34],
      [-36.2, -34],
      [-36, -12],
    ],
    half: 0.36,
    wear: 0.5,
  },
  {
    points: [
      [-38, 10],
      [-36.2, 10.2],
      [-36, 30],
    ],
    half: 0.36,
    wear: 0.62,
  },
  {
    points: [
      [-38.6, -20],
      [-37.2, -20],
    ],
    half: 0.4,
    wear: 0.55,
  },
  // East.
  {
    points: [
      [37, -49],
      [37, -20],
      [37, 10],
      [36.9, 49],
    ],
    half: 0.46,
    wear: 0.74,
  },
  {
    points: [
      [38.2, -30],
      [36.2, -29.8],
      [36, -12],
    ],
    half: 0.34,
    wear: 0.5,
  },
  {
    points: [
      [38.2, 10],
      [36.2, 10.2],
      [36, 30],
    ],
    half: 0.34,
    wear: 0.55,
  },
  {
    points: [
      [38.6, -20],
      [37.2, -20],
    ],
    half: 0.36,
    wear: 0.5,
  },
  // Across the front and the back.
  {
    points: [
      [-36.4, 39.2],
      [-12, 38.8],
      [14, 39.3],
      [36.6, 39],
    ],
    half: 0.55,
    wear: 0.62,
  },
  {
    points: [
      [-36.4, -39],
      [-8, -38.7],
      [18, -39.3],
      [36.6, -39],
    ],
    half: 0.5,
    wear: 0.5,
  },
];

/** Over the thresholds of the two docks, where everything that is loaded comes through. */
const DOORS: readonly FootPath[] = [47.2, -47.2].map((z) => ({
  points: [
    [-13, z],
    [-3, z],
    [3, z],
    [13, z],
  ],
  half: 0.8,
  wear: 0.6,
}));

export const FOOT_PATHS: readonly FootPath[] = [
  ...CREW,
  ...WALKWAYS,
  ...DOORS,
  ...[HALL_WALKS.lift, HALL_WALKS.millAisle, HALL_WALKS.packing, HALL_WALKS.accessibleWc].map(
    (points) => ({ points, half: 0.42, wear: 0.42 })
  ),
];
