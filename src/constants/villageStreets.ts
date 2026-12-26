import { artOn } from '../runtime/artSwitches';
import { CHURCH_STREET_WALLS } from './parishChurchLayout';

/**
 * THE VILLAGE'S STREETS AND YARDS (finStreets): where the roadway runs, what is
 * paved and with what, which lamps stand, where the pillar box is, and the
 * hedges round the plots. Village frame, metres.
 *
 * No three.js here: `walkingObstacles.ts` and the residents' routes read it.
 */

/** One gate for each part, so a part can go in or stay out by itself. */
export const STREETS_PAVED = artOn('finStreets');
/** The yards' walls are built in the parish church's stone, so they need that church. */
export const STREETS_CHURCHYARD = artOn('finStreets') && artOn('F4');
export const STREETS_LAMPS = artOn('finStreets');
export const STREETS_FURNITURE = artOn('finStreets');
export const STREETS_PLOTS = artOn('finStreets');

export interface PlanRect {
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
}
export type PlanPoint = readonly [x: number, z: number];

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): PlanRect => ({
  x: (minX + maxX) / 2,
  z: (minZ + maxZ) / 2,
  halfX: (maxX - minX) / 2,
  halfZ: (maxZ - minZ) / 2,
});

/**
 * The lane out of the village (endStreet): a paved mouth in the high street between the pub
 * and the honey cottage, then earth between hedges, through the meadow hedge's old gap and
 * round behind it. `splatMapGenerator.ts` paints the earth. The streets were a closed ring.
 */
export const LANE_WEST = STREETS_PAVED && artOn('endStreet');
const LANE_MOUTH: readonly PlanPoint[] = [
  [-12.25, -25],
  [-17.6, -25],
];
export const LANE_EARTH: readonly PlanPoint[] = [
  [-17.4, -25],
  [-32.5, -25],
  [-40.5, -26.3],
  [-48.2, -29.8],
  [-53, -35.5],
  [-55.4, -44.5],
  [-56, -57],
];
/** Half the width that wheels keep bare. */
export const LANE_HALF = 1.1;

/**
 * The carriageway: a ring round the church green, the square and the south green,
 * each street a run of straight lengths. It leaves room for flags on the house
 * side of every street; the lamp posts at x 15 and -15 stand on those.
 */
export const VILLAGE_ROADS: readonly (readonly PlanPoint[])[] = [
  [
    [12.2, -56],
    [12.2, 6.5],
    [10.6, 17],
    [10.6, 55],
  ],
  [
    [-12.25, -56],
    [-12.25, 14],
    [-11.3, 24],
    [-11.3, 55],
  ],
  [
    [-12.25, -56],
    [12.2, -56],
  ],
  [
    [-11.3, 55],
    [10.6, 55],
  ],
  ...(LANE_WEST ? [LANE_MOUTH] : []),
];
/** Metres from a point to the middle of the nearest road, in the frame `roads` is given in. */
export function fromRoads(
  x: number,
  z: number,
  roads: readonly (readonly PlanPoint[])[] = VILLAGE_ROADS
): number {
  let nearest = Infinity;
  for (const road of roads)
    for (let i = 1; i < road.length; i++) {
      const [ax, az] = road[i - 1];
      const [ux, uz] = [road[i][0] - ax, road[i][1] - az];
      const along = ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz);
      const t = Math.min(1, Math.max(0, along));
      nearest = Math.min(nearest, Math.hypot(x - ax - ux * t, z - az - uz * t));
    }
  return nearest;
}
/** Half the setts between the channels, then the channel, then the kerb course. */
export const ROAD_BANDS = { setts: 1.2, channel: 1.45, kerb: 1.6, track: 0.72 } as const;

/** The market square's own setts; everything else that is paved has flags. */
export const SQUARE_SETTS = rect(-10.62, 10.62, -11.6, 11.45);
/** A ring of long stones round the fountain. */
export const SQUARE_RING = { x: 0, z: 6, radius: 3.05, half: 0.15 } as const;

/** Mends: middle, half sizes, turn, and how much paler (above 1) or darker the new stone is. */
export const PAVING_MENDS: readonly (readonly [
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  turn: number,
  tone: number,
])[] = [
  [10.05, 22.4, 0.62, 0.95, 0.06, 1.24],
  [11.1, 12.6, 1.55, 0.34, 0.1, 1.2],
  [12.5, -7.2, 0.8, 1.3, -0.04, 0.76],
  [12.0, -27.4, 1.1, 0.42, 0.02, 1.22],
  [-11.9, 4.3, 0.7, 1.15, 0.05, 1.2],
  [-12.4, -21, 1.25, 0.38, -0.03, 0.78],
  [-11.0, 37.5, 0.75, 1.2, 0.04, 1.2],
  [5.2, -6.4, 1.2, 0.85, 0.12, 1.18],
  [-6.6, -3.1, 0.8, 1.35, -0.1, 0.8],
];

/**
 * The churchyard: gravel from the high street's gate round the tower to the porch, and
 * to the notice board. Flags lie before the two doors; the rest is grass.
 */
export const CHURCHYARD_GRAVEL: readonly PlanRect[] = [
  rect(-5.5, -1.4, -32.35, -31.15),
  rect(1.4, 4.25, -32.35, -31.15),
  rect(3.05, 4.25, -36.6, -31.15),
  rect(3.65, 7.1, -37.05, -35.95),
  rect(5.98, 7.1, -38.5, -35.95),
  // Under the flags before the tower's door, and under the porch path out to the street.
  rect(-1.5, 1.5, -32.35, -31.15),
  rect(7, 10.56, -37.3, -35.7),
];
/** What was one paved court, 24 m square. */
const CHURCHYARD_COURT = { x: 0, z: -40, halfX: 12, halfZ: 12 };

/** A little more of what only just touches its neighbour, so that no edging stone runs through a street. */
const PAVING_JOINS: readonly PlanRect[] = [
  rect(-15.5, -10.5, -13.2, -11),
  rect(10.5, 15.5, -13.2, -11),
  rect(15, 18.1, -7.8, 3),
  rect(-17.9, -15, -4.6, 1.8),
  rect(-18, -15, 2.8, 8.1),
  rect(-18.6, -15, -7.6, -4.9),
  rect(-17.8, -15, 7.95, 10.05),
  // To the foot of the baker's, the butcher's and the general store's fronts, where grass showed.
  ...(artOn('endStreet')
    ? [rect(15, 18, 2.2, 7.8), rect(15, 18, -12.75, -7.2), rect(-17.95, -15, 27.2, 32.8)]
    : []),
  ...(LANE_WEST ? [rect(-17.9, -15, -26.7, -23.3)] : []),
];

/** The paved plan, without the churchyard's court and with the joins closed. */
export function streetPaving<T extends PlanRect>(areas: readonly T[]): readonly (T | PlanRect)[] {
  let plan: readonly (T | PlanRect)[] = areas;
  if (STREETS_CHURCHYARD)
    plan = [
      ...areas.filter(
        ({ x, z, halfX, halfZ }) =>
          x !== CHURCHYARD_COURT.x ||
          z !== CHURCHYARD_COURT.z ||
          halfX !== CHURCHYARD_COURT.halfX ||
          halfZ !== CHURCHYARD_COURT.halfZ
      ),
      ...CHURCHYARD_GRAVEL,
    ];
  return STREETS_PAVED ? [...plan, ...PAVING_JOINS] : plan;
}

/**
 * Plots for the houses that stood on open lawn (finStreets): stone walls round the
 * shops' back gardens and the general store's, hedges round the forge's paddock and the
 * south green. Each leaves the ways that people walk open: the passage under the post
 * office (z -2.5) to the canal, the store's front, and the green towards the town hall.
 */
export const PLOT_WALLS: readonly (readonly [PlanPoint, PlanPoint, number])[] = STREETS_PLOTS
  ? [
      [[18.3, -14.3], [32.4, -14.3], 0.72],
      [[32.4, -14.3], [32.4, -4.4], 0.72],
      [[32.4, -0.6], [32.4, 9.8], 0.72],
      [[18.6, 9.8], [32.4, 9.8], 0.72],
      [[-30.6, 23], [-30.6, 37.2], 0.72],
      [[-30.6, 23], [-19.6, 23], 0.72],
    ]
  : [];
export const PLOT_HEDGES: readonly (readonly [PlanPoint, PlanPoint])[] = STREETS_PLOTS
  ? [
      [
        [-31.9, -64.6],
        [-31.9, -42.7],
      ],
      [
        [-31.9, -65.1],
        [-18.4, -65.1],
      ],
      [
        [-8.9, 32],
        [-8.9, 39.6],
      ],
      [
        [-8.9, 43.2],
        [-8.9, 51.9],
      ],
      [
        [-8.9, 51.9],
        [1.2, 51.9],
      ],
      [
        [7.05, 34],
        [7.05, 43.2],
      ],
      // Both sides of the lane west, from the honey cottage's corner and the pub's.
      ...(LANE_WEST
        ? ([
            [
              [-33.6, -28.1],
              [-41.4, -29.7],
            ],
            [
              [-41.4, -29.7],
              [-48.7, -34.3],
            ],
            [
              [-32.7, -21.9],
              [-41, -22.4],
            ],
            [
              [-41, -22.4],
              [-48.7, -25.7],
            ],
          ] as const)
        : []),
    ]
  : [];
export const PLOT_HEDGE = { height: 0.92, width: 1 } as const;
/** Half a wall's thickness, coping included. */
export const PLOT_WALL_HALF = 0.24;

/**
 * The low walls round the churchyard, the pub's court and the school, end to end, with
 * the height of their stone below the coping. `WorldPublicRealm` drew them in one brown.
 */
export const VILLAGE_YARD_WALLS: readonly (readonly [PlanPoint, PlanPoint, number])[] = [
  [[-9.4, -50.6], [-9.4, -29], 0.68],
  ...CHURCH_STREET_WALLS.map(([a, c]) => [a, c, 0.68] as const),
  [[-9.4, -50.6], [9.4, -50.6], 0.68],
  [[-9.4, -29], [-2.4, -29], 0.68],
  [[2.4, -29], [9.4, -29], 0.68],
  [[-32.1, -22.1], [-18, -22.1], 0.52],
  [[-32.1, -7.9], [-18, -7.9], 0.52],
  [[-32.1, -22.1], [-32.1, -7.9], 0.52],
  [[14.1, 32.1], [29, 32.1], 0.44],
  [[14.1, 47.9], [29, 47.9], 0.44],
  [[29, 32.1], [29, 47.9], 0.44],
  ...PLOT_WALLS,
];

/** The garden wall (F2) stands where the allotment's front fence was; both were drawn. */
export const ALLOTMENT_FRONT_FENCE_GONE = STREETS_FURNITURE && artOn('F2');

/** The pillar box: at the post office, not in the road; and where somebody stands to post. */
export const PILLAR_BOX = STREETS_FURNITURE
  ? { x: 17.35, z: -1.16, stand: [15.95, -1.16], way: [12.6, 8.2] }
  : // ART finStreets: this place goes when it is on for good.
    { x: 12, z: 25, stand: [10.6, 25], way: null };

/**
 * The stepping stones round the allotment's corner, in one line down the square's side
 * and one behind the wall: x, z, and whether the stone lies along x.
 */
export const ALLOTMENT_STONES: readonly (readonly [x: number, z: number, alongX: boolean])[] = [
  // The first lies at the end of the arch's paving (z 10.05).
  ...Array.from({ length: 10 }, (_, i) => [-17.3, 10.4 + i * 0.66, true] as const),
  ...Array.from({ length: 13 }, (_, i) => [-18.04 - i * 0.66, 16.34, false] as const),
];

/**
 * Lamps that are left out: every free-standing lamp lower than a door within 12 m of a
 * street post. Eighteen posts and seventy little lanterns lit the same ground, in five
 * heights. What hangs on a wall, in the well, in the pub's festoon (with its two posts)
 * or on the ramp's rail stays. x, z and, where the foot is wider or leans, how far from there it reaches.
 */
export const LEFT_OUT_LAMPS: readonly (readonly [x: number, z: number, reach?: number])[] = [
  // The general store.
  [-17.95, 33.62],
  [-17.32, 35.65],
  [-16.58, 25.35],
  // The churchyard.
  [-3.75, -32.38],
  [3.9, -49.6],
  [5.85, -35.05],
  [7.65, -47.85],
  [10.24, -41.55],
  [-10.05, -33.05],
  [-6.7, -49.7],
  // The pond.
  [14.35, 27.35],
  [15.55, 31.45],
  [25.85, 22.95],
  // The forge.
  [-27.85, -59.65],
  [-17.55, -59.85],
  [-16.85, -62.35],
  [-16.15, -52.65],
  // The pub's court.
  [-32.88, -6.62],
  [-31.3, -21.3],
  [-20.45, -7.15],
  // The town hall.
  [-5.75, 12.45],
  [-3.28, 12.45],
  [3.2, 11.95],
  [-2.95, 28.05],
  [5.45, 29.75],
  // The allotment's corner.
  [-26.85, 17.45],
  [-23.25, 19.65],
  [-17.45, 13.05],
  // The canal cottages.
  [19.35, -44.12],
  [19.35, -40.92],
  [27.65, -40.92],
  // The square.
  [-2.35, 1.45],
  [2.35, 1.45],
  [-2.35, 10.55],
  [2.35, 10.55],
  [17.6, -28.9],
  // The honey stall and the west cottage.
  [-28.25, -26.85],
  [-16.95, -38.95],
  // The school.
  [16.4, 42.82],
  [28.15, 45.65],
  // The south cottages.
  [14.62, 53.2],
  [14.62, 56.82],
  [17.15, 63.28],
  // Before and behind the post office.
  [16.36, -3.62],
  [16.36, -1.38],
  [24.25, -0.55],
  [26.85, -3.72],
  [26.85, -1.28],
  // The west cottages and the well.
  [-23.85, 54.4],
  [-17.28, 46.86],
  [-7.25, -6.05],
];

/**
 * Two street posts moved: one from before a shop's painted name, one out of the roadway to
 * the arch beside the post office. And one more, by the market's board, where no resident's
 * way runs: it lights what four little lamps round the fountain did.
 */
export const STREET_POSTS = {
  copperKettle: [-15, -4.95],
  postOffice: [13.82, -1.2],
  square: [1.95, 0.6],
} as const;
/** With the little lamps gone each street post's light reaches a third further along the road. */
export const STREET_POST_REACH = STREETS_LAMPS ? 7.4 : 5.5;
