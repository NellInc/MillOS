import { PERSONNEL_DOOR, PERSONNEL_DOORS } from './accessibilityLayout';

/**
 * THE MILL'S FRONT DOOR (art entry B23): where everything about the way in for
 * people stands, in world metres. Plan data only: no materials, no React.
 *
 * It is the step-free personnel door at the front, dressed as a front door: the
 * commuters, the drill, the refuge and the walk's own guide line all come here
 * already. Nothing here may stand on the brick path, the landing or the refuge
 * beside it (`frontEntrance.test.ts`).
 */
export type EntrancePoint = readonly [x: number, z: number];
export interface EntranceRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const front = PERSONNEL_DOORS.find((door) => door.wallZ > 0)!;

export const FRONT_DOOR = {
  x: front.x,
  wallZ: front.wallZ,
  /** Half the clear way between the open leaves, and half the porch's own opening. */
  clearHalf: 0.95,
  half: 1,
  porchOpening: 1.06,
  height: 2.2,
  /** The leaves' plane and the porch's back and front, metres out from the wall line. */
  leaf: 0.3,
  porch: { back: 0.4, front: 0.86, half: 1.62, top: 4.86 },
  /** The canopy's edge, and the least height under anything that hangs from it. */
  canopy: { out: 1.98, half: 1.56, under: 3.2 },
} as const;

/** Greeter's place (kept for C16): beside the path, clear of the bench, tub and refuge. */
export const GREETER_SPOT = { x: 34.9, z: 53.2, facing: [0.45, 1] as EntrancePoint } as const;

/** The brick path from the coach stop's paving to the landing, along its middle. */
export const PATH_WIDTH = 1.92;
export const PATH_LINE: readonly (EntrancePoint | readonly [x: number, z: number, bend: number])[] =
  [
    [34.26, 134.085],
    [34.3, 95.6, 3.6],
    [30.94, 88.4, 5],
    [30.94, 82.2, 1.8],
    [37, 76.1, 2.6],
    [front.x, 52.48],
  ];
/** Where the walk round the valley leaves the path, outside the front fence (art E9): bricks as far east as this. */
export const PATH_FORK = { minZ: 90.4, maxZ: 98.3, maxX: 35.26 } as const;
/** The brick square round the assembly point, where the path widens. */
export const PATH_SQUARE: EntranceRect = { minX: 35, maxX: 39, minZ: 62, maxZ: 66 };

/** The bricks before the door, wall to beds: under the bench, the tubs and the greeter. */
export const FORECOURT: EntranceRect = { minX: 31.68, maxX: 39.9, minZ: 50.2, maxZ: 54.6 };
/** The landing's edge, which the bricks rise to. */
export const LANDING: EntranceRect = {
  minX: front.x - PERSONNEL_DOOR.landing.width / 2,
  maxX: front.x + PERSONNEL_DOOR.landing.width / 2,
  minZ: front.wallZ,
  maxZ: 52.48,
};

/** The face of the gate's east post that people see as they come from the coach stop. */
export const GATE_POST = { x: 32, y: 1.86, z: 85.2 } as const;

/** Flower tubs either side of the porch, and the bench with room for a wheelchair at its east end. */
export const ENTRANCE_TUBS: readonly EntrancePoint[] = [
  [35, 51.24],
  [39.02, 51.24],
];
export const TUB_RADIUS = 0.33;
export const ENTRANCE_BENCH = { x: 32.8, z: 50.98, half: 0.9 } as const;
/** The setts along the hall stop here, so that bench and chair stand on smooth ground. */
export const SETTS_END_X = 31.6;

/** Kerbed beds either side of the path; each has a small apple tree over its flowers. */
export const ENTRANCE_BEDS: readonly (EntranceRect & { readonly id: string })[] = [
  { id: 'entrance-west', minX: 32.4, maxX: 34.5, minZ: 55, maxZ: 60.6 },
  { id: 'entrance-east', minX: 39.5, maxX: 41.6, minZ: 55, maxZ: 60.6 },
];
/** Set wide of the path, so that the porch shows between them from the gate. Crowns stay under the camera flights, which come down to 5 m here. */
export const ENTRANCE_TREES = [
  { position: [33.4, 0.05, 57.7], scale: [0.47, 0.86, 0.47], yaw: 0.7 },
  { position: [40.6, 0.05, 58.1], scale: [0.5, 0.82, 0.5], yaw: 3.9 },
] as const;

/** What a walker cannot walk through here besides the wall and the beds. */
export const ENTRANCE_SOLIDS: readonly (EntranceRect & { readonly id: string })[] = [
  ...[-1, 1].map((side) => {
    const { x, wallZ, porch, porchOpening } = FRONT_DOOR;
    const [a, b] = [x + side * porchOpening, x + side * porch.half];
    return {
      id: `entrance-pier-${side < 0 ? 'west' : 'east'}`,
      minX: Math.min(a, b),
      maxX: Math.max(a, b),
      minZ: wallZ,
      maxZ: wallZ + porch.front,
    };
  }),
  ...ENTRANCE_TUBS.map(([x, z], i) => ({
    id: `entrance-tub-${i}`,
    minX: x - TUB_RADIUS,
    maxX: x + TUB_RADIUS,
    minZ: z - TUB_RADIUS,
    maxZ: z + TUB_RADIUS,
  })),
  {
    id: 'entrance-bench',
    minX: ENTRANCE_BENCH.x - ENTRANCE_BENCH.half,
    maxX: ENTRANCE_BENCH.x + ENTRANCE_BENCH.half,
    minZ: ENTRANCE_BENCH.z - 0.3,
    maxZ: ENTRANCE_BENCH.z + 0.26,
  },
];

/** The path's middle line with its bends rounded, a point about every `step` metres on a curve. */
export function pathPoints(step = 0.45): EntrancePoint[] {
  const out: EntrancePoint[] = [];
  PATH_LINE.forEach((corner, i) => {
    const [x, z, bend] = corner;
    if (!bend) return void out.push([x, z]);
    const [px, pz] = PATH_LINE[i - 1];
    const [nx, nz] = PATH_LINE[i + 1];
    const toward = (tx: number, tz: number): EntrancePoint => {
      const long = Math.hypot(tx - x, tz - z);
      const reach = Math.min(bend, long * 0.48);
      return [x + ((tx - x) * reach) / long, z + ((tz - z) * reach) / long];
    };
    const [a, b] = [toward(px, pz), toward(nx, nz)];
    const count = Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k <= count; k++) {
      const t = k / count,
        s = 1 - t;
      out.push([
        s * s * a[0] + 2 * s * t * x + t * t * b[0],
        s * s * a[1] + 2 * s * t * z + t * t * b[1],
      ]);
    }
  });
  return out;
}

/** Metres from a place to the path's middle line. */
export function pathDistance(x: number, z: number, points = pathPoints()): number {
  let least = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [ex, ez] = [points[i][0] - ax, points[i][1] - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    least = Math.min(least, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return least;
}

/** Someone this near opens the doors, at either side of them. Not the greeter on their spot. */
export const DOOR_REACH = { along: 1.8, open: 3.7, close: 4.6, height: 3.2 } as const;
export const DOOR_TIME = { opening: 1.3, hold: 1.6, closing: 2.4 } as const;

export interface DoorState {
  /** 0 shut, 1 open. */
  open: number;
  /** Seconds since somebody was last near. */
  alone: number;
}

/** How near a person is to the doors, or Infinity when they are not on the way in or out. */
export function doorDistance(x: number, y: number, z: number): number {
  if (y > DOOR_REACH.height || Math.abs(x - FRONT_DOOR.x) > DOOR_REACH.along) return Infinity;
  return Math.abs(z - (FRONT_DOOR.wallZ + FRONT_DOOR.leaf));
}

/** One step of the doors' motor. They wait open, and never close on anybody. */
export function stepDoors(state: DoorState, nearest: number, seconds: number, still = false) {
  const near = nearest < (state.open > 0 ? DOOR_REACH.close : DOOR_REACH.open);
  state.alone = near ? 0 : state.alone + seconds;
  if (near) state.open = still ? 1 : Math.min(1, state.open + seconds / DOOR_TIME.opening);
  else if (state.alone > DOOR_TIME.hold)
    state.open = still ? 0 : Math.max(0, state.open - seconds / DOOR_TIME.closing);
}

/** The leaves' turn, 0 to 1, eased at both ends. */
export const doorSwing = (open: number): number => open * open * (3 - 2 * open);
