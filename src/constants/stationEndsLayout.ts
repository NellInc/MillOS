/**
 * RIVERSIDE STATION'S ENDS (ART endStation), in world metres: how wide the paved
 * platform is, where the grass begins, and where the white fences run. Pure
 * numbers, read by what is drawn and by what stops a walker.
 *
 * Nobody's floor moves: every ramp keeps its slope and its height, and the grass
 * beside the flags lies on the very plane they lie on.
 */
const WEST = 150.35;

export const STATION_ENDS = {
  /** Platform 1's flags run from here to the coping: along the level, and down the ramps. */
  levelInner: 149,
  rampInner: WEST + 0.09,
  /** The brick-on-edge course beside them. */
  kerb: 0.24,
} as const;

/** A straight run of fence at one height above the floor. */
export interface EndFence {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

const TRACK = { one: 154.74, two: 162.06, back: 166.3 } as const;
/** The way over the rails lies between these. */
export const CROSSING_GAP = { north: -3.78, south: -1.22 } as const;

export const END_FENCES: readonly EndFence[] = [
  // Across the garden's ends and down between the flags and the grass.
  { from: [141.17, 12], to: [WEST, 12] },
  { from: [WEST, 12], to: [WEST, -9.7] },
  { from: [141.17, 88], to: [WEST, 88] },
  { from: [WEST, 88], to: [WEST, 109.7] },
  // Along the rails, open at the foot crossing.
  ...[TRACK.one, TRACK.two].flatMap((x) => [
    { from: [x, -9.7] as const, to: [x, CROSSING_GAP.north] as const },
    { from: [x, CROSSING_GAP.south] as const, to: [x, 6.6] as const },
    { from: [x, 93.4] as const, to: [x, 109.7] as const },
  ]),
  // Behind platform 2's ramps.
  { from: [TRACK.back, 12], to: [TRACK.back, -9.7] },
  { from: [TRACK.back, 88], to: [TRACK.back, 109.7] },
];

export const FENCE_HEIGHT = 1.08;

/**
 * The wickets' leaves beside the crossing, hooked open along the fence: the hinge, the way the
 * leaf lies, and its side of the fence. `off`: radians short of it. The ways stay as wide as they are.
 */
export const WICKET = { long: 1.14, off: 0.1 } as const;
export const WICKETS = (
  [
    [TRACK.one - 0.1, -1],
    [TRACK.two + 0.1, 1],
  ] as const
).flatMap(([x, out]) => [
  { x, z: CROSSING_GAP.north - 0.06, dir: -1 as const, out },
  { x, z: CROSSING_GAP.south + 0.06, dir: 1 as const, out },
]);

type Solid = readonly [number, number, number, number, number, number];

/** The fences as solids, in lengths short enough to follow a ramp. */
export function endFenceSolids(floor: (z: number) => number): Solid[] {
  return END_FENCES.flatMap(({ from: [x0, z0], to: [x1, z1] }) => {
    const pieces = Math.max(1, Math.round(Math.abs(z1 - z0) / 3));
    return Array.from({ length: pieces }, (_, i): Solid => {
      const [a, b] = [z0 + ((z1 - z0) * i) / pieces, z0 + ((z1 - z0) * (i + 1)) / pieces];
      return [
        Math.min(x0, x1) - 0.05,
        Math.max(x0, x1) + 0.05,
        Math.min(a, b) - (z0 === z1 ? 0.05 : 0),
        Math.max(a, b) + (z0 === z1 ? 0.05 : 0),
        Math.min(floor(a), floor(b)),
        Math.max(floor(a), floor(b)) + FENCE_HEIGHT,
      ];
    });
  });
}

/** Two notices on the fence at the crossing and one by the south ramp: centre, and the way each faces. */
export const END_NOTICES = [
  { id: 'look-west', x: TRACK.one, z: -4.42, facing: -1, rise: 1.72 },
  { id: 'look-east', x: TRACK.two, z: -4.42, facing: 1, rise: 1.72 },
  { id: 'danger', x: TRACK.one, z: 99, facing: -1, rise: 1.72 },
] as const;

/** The grass on platform 1's outer half: [minX, maxX, minZ, maxZ]. */
export const END_LAWNS: readonly (readonly [number, number, number, number])[] = [
  [141.24, 150.2, -10, 12],
  [143, 148.76, 12, 30.7],
  [141.24, 143, 12, 21.6],
  [141.24, 150.2, 88, 110],
  [143, 148.76, 69.3, 88],
  [141.24, 143, 78.4, 88],
];
/** The garden's own path: round by the building's end to the seat. */
export const END_PATHS: readonly (readonly [number, number, number, number])[] = [
  [141.24, 149, 30.7, 32],
  [141.24, 143, 21.6, 30.7],
  [141.24, 149, 68, 69.3],
  [141.24, 143, 69.3, 78.4],
];
