/**
 * Inside Riverside Station (art entry F6): the rooms, the doors, the panes and
 * where the furniture stands. World metres; smaller z is north, the street is
 * at smaller x and platform 1 at larger x.
 *
 * Numbers only, and no import from `railwayLayout.ts`, which reads this file
 * for its solids. `stationHallLayout.test.ts` holds the shell figures below
 * equal to the station's own.
 */

/** [minX, maxX, minZ, maxZ, bottom, top], as `RAILWAY_STATION_SOLIDS`. */
export type HallSolid = readonly [number, number, number, number, number, number];

export interface HallBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The hall's floor is the platform's: no step on the way through. */
export const HALL_FLOOR = 1.375;
export const HALL_CEILING = 5.45;
/** The outer faces the building already has. */
export const HALL_SHELL = { minX: 141, maxX: 149, southZ: 68, wingZ: 42, eaves: 5.6 } as const;
/** Inner faces of the long walls and the south wall. */
const WEST = 141.25;
const EAST = 148.75;
const SOUTH = 67.75;

export const HALL_ROOMS = {
  booking: { minX: WEST, maxX: EAST, minZ: 52.1, maxZ: SOUTH },
  waiting: { minX: WEST, maxX: EAST, minZ: 46.05, maxZ: 51.9 },
  office: { minX: WEST, maxX: EAST, minZ: 42.25, maxZ: 45.85 },
} as const satisfies Record<string, HallBox>;

/** Two pairs of doors straight opposite each other, both standing open. */
export const HALL_DOOR = {
  z: 62.5,
  half: 0.75,
  top: 3.75,
  lightBottom: 3.85,
  lightTop: 4.35,
} as const;
/** The waiting room's own platform door: shut, and glazed. */
export const WAITING_DOOR = { z: 47.5, half: 0.9, top: 3.7 } as const;
/** The arch from the booking hall to the waiting room. */
export const WAITING_ARCH = { minX: 141.95, maxX: 144.05, top: 4.05 } as const;
/** The cross gable's bay: a window seat, one step in from the hall. */
export const HALL_BAY = {
  front: 140,
  minZ: 52,
  maxZ: 60.5,
  openMinZ: 52.4,
  openMaxZ: 60.1,
  openTop: 4.72,
  seatBack: 140.55,
  seatFront: 141.16,
} as const;

export const TICKET_OFFICE = {
  minX: 145.2,
  maxX: EAST,
  minZ: 52.1,
  maxZ: 55.1,
  /** The arched opening, along x. */
  window: { x: 146.8, half: 0.6 },
  height: 2.72,
} as const;
export const TICKET_BUYER = { x: 146.8, z: 55.83 } as const;
/** Under the chimney that already stands at x 145, z 64. */
export const HALL_STOVE = { x: 145, z: 64.05, half: 0.46 } as const;
export const TEA_COUNTER = {
  minX: 142.35,
  maxX: 147.35,
  minZ: 65.85,
  maxZ: 66.45,
  backZ: 67.33,
} as const;
/** A double-sided bench in the middle and a settle along the platform wall. */
export const HALL_BENCH = { minX: 144.75, maxX: 146.05, minZ: 56.9, maxZ: 59.7 } as const;
export const HALL_SETTLE = { minX: 148.14, maxX: EAST, minZ: 56.15, maxZ: 60.5 } as const;
export const HALL_TABLES = [
  { x: 142.55, z: 64.75 },
  { x: 147.5, z: 64.85 },
] as const;
export const WEIGHING_MACHINE = { x: 144.75, z: 54.4, half: 0.27 } as const;
/** The waiting room's fire stands under the chimney at z 46.5. */
export const WAITING_HEARTH = { minX: 144, maxX: 146, minZ: 46.05, maxZ: 46.55 } as const;
export const WAITING_TABLE = { x: 145, z: 49.5, radius: 0.5 } as const;
export const WAITING_BENCHES = [
  { minX: WEST, maxX: 141.86, minZ: 47.1, maxZ: 50.9 },
  { minX: 144.6, maxX: 148.3, minZ: 51.29, maxZ: 51.9 },
] as const satisfies readonly HallBox[];

/** One timber-framed run of the outer wall, as `framedWall` builds it. */
export interface HallRun {
  readonly side: 'street' | 'bay' | 'platform' | 'south';
  readonly from: number;
  readonly to: number;
  readonly top: number;
  /** Panels of this run with no glass in them. */
  readonly blind: readonly number[];
}
export const FRAME_BOTTOM = 2.57;
export const HALL_RUNS: readonly HallRun[] = [
  { side: 'street', from: 42.2, to: 51.9, top: 5.6, blind: [0, 3, 6, 9] },
  { side: 'street', from: 60.6, to: 61.65, top: 5.6, blind: [] },
  { side: 'street', from: 63.35, to: 67.8, top: 5.6, blind: [] },
  { side: 'bay', from: 52.15, to: 60.35, top: 4.85, blind: [0, 8] },
  { side: 'platform', from: 42.2, to: 46.5, top: 5.6, blind: [4] },
  { side: 'platform', from: 48.5, to: 61.6, top: 5.6, blind: [3, 7, 11] },
  { side: 'platform', from: 63.4, to: 67.8, top: 5.6, blind: [] },
  { side: 'south', from: 141.2, to: 148.8, top: 5.6, blind: [0, 1, 6, 7] },
];

/** An opening in a wall: [from, to] along it, and its foot and head. */
export interface HallOpening {
  readonly a0: number;
  readonly a1: number;
  readonly y0: number;
  readonly y1: number;
}
export const runPanels = (run: HallRun) => Math.max(1, Math.round((run.to - run.from) / 0.95));

/** The two lights, main and transom, of every glazed panel of a run. */
export function runPanes(run: HallRun): HallOpening[] {
  const count = runPanels(run);
  const pitch = (run.to - run.from) / count;
  const panes: HallOpening[] = [];
  for (let i = 0; i < count; i++) {
    if (run.blind.includes(i)) continue;
    const a0 = run.from + i * pitch + 0.11;
    const a1 = run.from + (i + 1) * pitch - 0.11;
    panes.push({ a0, a1, y0: FRAME_BOTTOM + 0.3, y1: run.top - 0.88 });
    panes.push({ a0, a1, y0: run.top - 0.64, y1: run.top - 0.22 });
  }
  return panes;
}
export const sidePanes = (side: HallRun['side']): HallOpening[] =>
  HALL_RUNS.filter((run) => run.side === side).flatMap(runPanes);

/** The brick wing's sashes: a shallow furnished recess behind each. */
export const WING_SASHES = [
  { side: 'street', at: 35 },
  { side: 'street', at: 39 },
  { side: 'platform', at: 34.5 },
  { side: 'north', at: 143.4 },
  { side: 'north', at: 146.6 },
] as const;
export const WING_SASH = { half: 0.55, bottom: 2.7, top: 3.9, depth: 0.55 } as const;

/** Pendant lamps, by room. No light in the scene: the rooms' light is baked. */
export const HALL_LAMPS: readonly (readonly [number, number, number])[] = [
  ...[56.2, 60.2, 65.1].flatMap((z) => [[143.1, 4.12, z] as const, [146.9, 4.12, z] as const]),
  [146.9, 3.75, 53.6],
  [143.1, 4.12, 49.2],
  [146.9, 4.12, 49.2],
  [145, 4.0, 44.2],
];

/** The hanging clock, seen from both doors. Its hands keep the plant's time. */
export const HALL_CLOCK = { x: 145, y: 4.02, z: 61.15, radius: 0.36 } as const;
/** A small one on the waiting room's chimney breast. */
export const MANTEL_CLOCK = { x: 145, y: 2.79, z: 46.5, radius: 0.105 } as const;

const TOP = 12;
const furniture = (box: HallBox, height: number): HallSolid => [
  box.minX,
  box.maxX,
  box.minZ,
  box.maxZ,
  HALL_FLOOR,
  HALL_FLOOR + height,
];
const about = (x: number, z: number, half: number, height: number): HallSolid =>
  furniture({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half }, height);

/** What a walker meets instead of one solid building. */
export const STATION_HALL_SOLIDS: readonly HallSolid[] = (() => {
  const { minX, maxX, southZ } = HALL_SHELL;
  const ground = -0.02;
  const door0 = HALL_DOOR.z - HALL_DOOR.half;
  const door1 = HALL_DOOR.z + HALL_DOOR.half;
  const wall = (x0: number, x1: number, z0: number, z1: number): HallSolid => [
    x0,
    x1,
    z0,
    z1,
    ground,
    TOP,
  ];
  return [
    // The brick wing and the station master's office stay shut.
    wall(minX - 0.1, maxX + 0.1, 32, 46.05),
    wall(minX - 0.1, WEST, 46.05, HALL_BAY.minZ),
    wall(HALL_BAY.front - 0.1, HALL_BAY.seatFront, HALL_BAY.minZ, HALL_BAY.maxZ),
    wall(minX - 0.1, WEST, HALL_BAY.maxZ, door0),
    wall(minX - 0.1, WEST, door1, southZ + 0.1),
    wall(EAST, maxX + 0.1, 46.05, door0),
    wall(EAST, maxX + 0.1, door1, southZ + 0.1),
    wall(WEST, EAST, SOUTH, southZ + 0.1),
    wall(WEST, WAITING_ARCH.minX, 51.9, 52.1),
    wall(WAITING_ARCH.maxX, EAST, 51.9, 52.1),
    // The open leaves, folded back against nothing: square to the walls.
    ...[WEST, EAST - 0.72].flatMap((x): HallSolid[] =>
      [door0 - 0.05, door1].map((z) => [x, x + 0.72, z, z + 0.05, HALL_FLOOR, HALL_DOOR.top])
    ),
    furniture(TICKET_OFFICE, TICKET_OFFICE.height),
    about(HALL_STOVE.x, HALL_STOVE.z, HALL_STOVE.half, 3),
    furniture({ ...TEA_COUNTER, maxZ: SOUTH }, 1.1),
    // The ends of the counter: nobody walks round behind it.
    furniture({ minX: WEST, maxX: TEA_COUNTER.minX, minZ: 66.2, maxZ: SOUTH }, 2),
    furniture({ minX: TEA_COUNTER.maxX, maxX: EAST, minZ: 66.2, maxZ: SOUTH }, 2),
    furniture(HALL_BENCH, 1.15),
    // Suitcases, stood against its side and stacked in front of the settle.
    furniture({ minX: 144.28, maxX: 144.6, minZ: 58.62, maxZ: 59.7 }, 0.6),
    furniture(HALL_SETTLE, 1.3),
    furniture({ minX: 147.68, maxX: 148.14, minZ: 56.88, maxZ: 57.32 }, 0.45),
    furniture({ minX: 142, maxX: 142.3, minZ: 51, maxZ: 51.6 }, 0.5),
    // Each with a chair to the north and one to the south.
    ...HALL_TABLES.map(({ x, z }) =>
      furniture({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.85, maxZ: z + 0.88 }, 0.75)
    ),
    about(WEIGHING_MACHINE.x, WEIGHING_MACHINE.z, WEIGHING_MACHINE.half, 1.6),
    // As far as the fender.
    furniture({ ...WAITING_HEARTH, maxZ: WAITING_HEARTH.maxZ + 0.36 }, 3),
    about(WAITING_TABLE.x, WAITING_TABLE.z, WAITING_TABLE.radius, 0.75),
    ...WAITING_BENCHES.map((bench) => furniture(bench, 1.2)),
    // Whoever is buying a ticket.
    about(TICKET_BUYER.x, TICKET_BUYER.z, 0.2, 1.7),
  ];
})();
