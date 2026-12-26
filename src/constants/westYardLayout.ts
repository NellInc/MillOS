/**
 * THE WEST YARD'S STORE (endYard), in world metres: containers of bagged flour in a row by the
 * drop yard, the empties that go with them and a trailer sheeted down for the road. It was a
 * bare sheet of concrete from the main view to the river.
 *
 * Nothing here is over 2.6 m tall or nearer to the hall than the tall trailers were that shaded
 * its floor (D-142): at 17.25 a container's shadow ends short of the wall.
 *
 * Plan data only: no React, no three.js. KEEP CLEAR: the paved way at x -69 to -63, the west
 * door's way out along z -22 to -18, the setts east of x -47.5.
 */
import type { PlanPoint, PlanRect } from './yardLifeLayout';

/** A twenty-foot box. */
export const CONTAINER = { length: 6.06, width: 2.44, height: 2.59 } as const;

export type ContainerKind = 'mill' | 'oxblood' | 'slate' | 'ochre';
/** Each stands along z; its doors are at the +z end, towards the gate. */
export const WEST_CONTAINERS: readonly {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly kind: ContainerKind;
  /** Doors swung back, with the load in sight. */
  readonly open?: boolean;
}[] = [
  { x: -60.35, z: 41.2, yaw: 0.008, kind: 'mill', open: true },
  { x: -60.45, z: 34.4, yaw: -0.006, kind: 'oxblood' },
  { x: -60.3, z: 27.6, yaw: 0.012, kind: 'slate' },
  { x: -60.5, z: -1.6, yaw: -0.01, kind: 'ochre' },
  { x: -60.35, z: -8.5, yaw: 0.006, kind: 'mill' },
];

/** Stacks of empties: place and how many. */
export const WEST_STACKS: readonly (readonly [x: number, z: number, count: number])[] = [
  [-56.3, 42.9, 7],
  [-56.25, 41.3, 9],
  [-56.35, 39.75, 8],
  [-54.8, 42.8, 5],
  [-54.85, 41.2, 8],
  [-56.3, 34.6, 6],
  [-56.2, 33.05, 9],
  [-56.3, 31.5, 4],
  [-54.75, 33.0, 7],
  [-57.4, 3.4, 8],
  [-57.3, 1.8, 6],
  [-55.9, 3.3, 5],
  [-49.6, 11.6, 6],
  [-49.55, 10.05, 8],
  [-49.65, 8.5, 3],
];

/** The sheeted trailer in the middle bay of the west row, its nose toward the gate. */
export const WEST_TRAILER = { x: -54.7, z: 57.7, halfWidth: 1.24, halfLength: 4.3 } as const;

const HALF_STACK = [0.65, 0.58] as const;
export const WEST_YARD_SOLIDS: readonly (PlanRect & { readonly id: string })[] = [
  ...WEST_CONTAINERS.map(({ x, z, open }, i) => ({
    id: `west-container-${i}`,
    minX: x - CONTAINER.width / 2 - 0.05,
    maxX: x + CONTAINER.width / 2 + 0.05,
    minZ: z - CONTAINER.length / 2,
    // An open leaf lies back along the box's side.
    maxZ: z + CONTAINER.length / 2 + (open ? 0.12 : 0.04),
  })),
  ...WEST_STACKS.map(([x, z], i) => ({
    id: `west-pallets-${i}`,
    minX: x - HALF_STACK[0],
    maxX: x + HALF_STACK[0],
    minZ: z - HALF_STACK[1],
    maxZ: z + HALF_STACK[1],
  })),
  {
    id: 'west-trailer',
    minX: WEST_TRAILER.x - WEST_TRAILER.halfWidth,
    maxX: WEST_TRAILER.x + WEST_TRAILER.halfWidth,
    minZ: WEST_TRAILER.z - WEST_TRAILER.halfLength,
    maxZ: WEST_TRAILER.z + WEST_TRAILER.halfLength,
  },
];

/** The ways a forklift has worn between the boxes, the stacks and the dock's lane. */
export const WEST_TRACKS: readonly (readonly [PlanPoint, PlanPoint, PlanPoint])[] = [
  [
    [-58.2, 46.6],
    [-58.4, 50.2],
    [-50.2, 50.9],
  ],
  [
    [-58.3, 25.4],
    [-58.6, 36],
    [-58.2, 46.6],
  ],
  [
    [-52.4, 30.2],
    [-52.2, 40.4],
    [-51.2, 50.6],
  ],
  [
    [-58.4, 37.3],
    [-54.2, 37.1],
    [-49.8, 34.2],
  ],
  [
    [-58.4, 25.2],
    [-58.8, 12],
    [-56, 6.2],
  ],
  [
    [-52.3, 30],
    [-51.8, 20],
    [-51.2, 13.8],
  ],
  [
    [-49.8, 34.2],
    [-48.6, 20],
    [-50.6, 2],
  ],
];
