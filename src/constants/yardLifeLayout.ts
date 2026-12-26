/**
 * THE FRONT YARD'S WORKING PLACES (art entry D7), in world metres. Plan data
 * only: no React, no three.js, no clock.
 *
 * West of the shipping dock the mill keeps its empty pallets. A low flat
 * trailer stands there half unloaded, and somebody with a pallet truck moves
 * the stacks between the trailer's side and the pallet store. The trailer is
 * low on purpose, and stands four metres off the hall: three box trailers in
 * the bays beside it shaded the hall floor and were taken out again (D-142).
 *
 * KEEP CLEAR, all pinned by `yardLifeLayout.test.ts`:
 *  - the lorry's sweep, the step-free ways and the commuters' own path;
 *  - the yard tractor's track along z 72.5 to 78.8 (`yardGroundLayout.ts`);
 *  - `FLOUR_TANKER_RESERVE`, the lane along the hall front that the flour
 *    tanker (D19) will stand in.
 */
export type PlanPoint = readonly [x: number, z: number];
export interface PlanRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The flat trailer: its deck in plan, nose (landing legs) toward the gate. */
export const FLAT_TRAILER = {
  x: -30.2,
  /** Tail and nose. */
  tailZ: 54.4,
  noseZ: 63,
  halfWidth: 1.24,
  /** Top of the deck boards. */
  deckY: 1.16,
} as const;

/** Pallets in each stack on the deck: port and starboard of each row, tail first. */
export const FLAT_TRAILER_STACKS: readonly (readonly [west: number, east: number])[] = [
  [0, 6],
  [5, 8],
  [8, 8],
  [8, 7],
  [7, 8],
];
/** Metres between rows on the deck, and the first row's distance from the tail. */
export const DECK_ROW = { pitch: 1.36, first: 1.5 } as const;

/**
 * Where a stack of empties can stand on the ground. The forks go in along x:
 * from the west at the trailer's side, from the east at the store.
 */
export const STACK_SLOTS = {
  s0: { x: -32.45, z: 56.1, forks: 1 },
  s1: { x: -32.45, z: 57.95, forks: 1 },
  s2: { x: -32.45, z: 59.8, forks: 1 },
  t0: { x: -40.2, z: 56.1, forks: -1 },
  t1: { x: -40.2, z: 57.95, forks: -1 },
  t2: { x: -40.2, z: 59.8, forks: -1 },
} as const;
export type StackSlot = keyof typeof STACK_SLOTS;

/** Half a stack across and along the forks, metres (`LOADING_PROP_FOOTPRINT.pallet`). */
export const STACK_HALF = { across: 0.63, along: 0.56 } as const;
/** The store's three places, t0 to t2, as one row. */
export const PALLET_STORE_RECT: PlanRect = {
  minX: STACK_SLOTS.t0.x - STACK_HALF.along,
  maxX: STACK_SLOTS.t0.x + STACK_HALF.along,
  minZ: STACK_SLOTS.t0.z - STACK_HALF.across,
  maxZ: STACK_SLOTS.t2.z + STACK_HALF.across,
};

/** The painted ways. Each is where somebody really walks (`yardCrew.ts`, `millCommute.ts`). */
export const WALKWAY_WIDTH = 1.5;
export const CREW_WALKWAY: readonly PlanPoint[] = [
  [-29.6, 70.6],
  [-29.6, 64.4],
  [-40.2, 64.4],
];
/** The part of the commuters' path inside the fence: gate to door. */
export const COMMUTER_WALKWAY: readonly PlanPoint[] = [
  [30.8, 85],
  [30.8, 82],
  [37, 76],
  [37, 61],
];
/** Past the dispatch bays, for whoever counts the loads there: off the commuters' way and back on to it. */
export const DISPATCH_X = 28.55;
export const DISPATCH_WALKWAY: readonly PlanPoint[] = [
  [30.15, 83.4],
  [DISPATCH_X, 83.4],
  [DISPATCH_X, 62.4],
  [36.35, 62.4],
];

/** Left empty for D19: a lane along the hall front, 8.5 m deep. */
export const FLOUR_TANKER_RESERVE: PlanRect = { minX: -27.5, maxX: -10, minZ: 50.5, maxZ: 59.5 };

/** The trailer's footprint, for walkers and for the tests. */
export const FLAT_TRAILER_RECT: PlanRect = {
  minX: FLAT_TRAILER.x - FLAT_TRAILER.halfWidth,
  maxX: FLAT_TRAILER.x + FLAT_TRAILER.halfWidth,
  minZ: FLAT_TRAILER.tailZ,
  maxZ: FLAT_TRAILER.noseZ,
};

/**
 * The crew's own cars in the marked bays (`APRON_CAR_BAYS`), by the bay's middle
 * line. The two western bays stay empty: the mill cat's round crosses them.
 */
export const YARD_CARS = [
  { x: -37.75, kind: 'pickup', paint: '#5d7468' },
  { x: -35.25, kind: 'sedan', paint: '#c9c0aa' },
  { x: -32.75, kind: 'hatchback', paint: '#9a4a36' },
] as const;
/** Their noses stand just over the wheel stops; the yard tractor's lane begins at z 73.5. */
export const YARD_CAR_NOSE_Z = 69.4;
export const YARD_CAR_RECTS: readonly PlanRect[] = YARD_CARS.map(({ x }) => ({
  minX: x - 0.92,
  maxX: x + 0.92,
  minZ: YARD_CAR_NOSE_Z,
  maxZ: 73.5,
}));
