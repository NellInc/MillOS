/**
 * WHERE THE BRAN GOES OUT TO THE FARM (art entry B24), in world metres.
 *
 * A quarter of the wheat leaves the mill as bran and shorts. Most of it goes to
 * the feed merchant (D19, `feedTankerLayout.ts`); a share of it goes next door,
 * to the farm: down a chute on the hall's east side into the farm's own trailer,
 * and behind the tractor to the trough where the cattle are.
 *
 * Plan data and the ways there and back: no React, no three.js, no clock. A route
 * is the path of the tractor's REAR AXLE (`roadPath.ts`), always forward: the
 * trailer tips to its side, so nobody has to back it.
 */
import { artOn } from '../runtime/artSwitches';
import { buildRoad, type RoadPath, type RoadPoint } from '../simulation/vehicles/roadPath';

export interface BranRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * The farm's part of the plant's `byproductKg`. The merchant's tanker is told of
 * the rest and of no more, so that no kilo is seen to leave twice.
 */
export const FARM_BRAN_SHARE = 0.25;
/** What is left for the merchant's bin: all of it while the farm fetches none. */
export const merchantBran = (byproductKg: number): number =>
  artOn('B24') ? byproductKg * (1 - FARM_BRAN_SHARE) : byproductKg;

/** The tractor from its rear axle, and the two-wheeled trailer behind it. */
export const FARM_TRACTOR = { front: 2.75, back: 0.95, half: 0.95, wheelbase: 2.05 } as const;
export const BRAN_TRAILER = {
  /** The pin, behind the tractor's axle. */
  hitch: 0.78,
  /** Pin to the trailer's axle. */
  draw: 3.1,
  /** The body about its axle: forward, back and to either side. */
  front: 1.85,
  back: 1.6,
  half: 0.95,
} as const;
/** Rear axle to rear axle when both stand in one line. */
export const TRAIN = BRAN_TRAILER.hitch + BRAN_TRAILER.draw;

/** The hopper on its legs, by the pier; and where its sleeve hangs, over the lane. */
export const BRAN_HOPPER = {
  x: 42.55,
  z: 31.5,
  postX: 0.8,
  postZ: 0.8,
  spoutX: 45.2,
} as const;
/** The tractor's axle while the trailer's middle stands under the sleeve. */
export const FILL_STAND = { x: BRAN_HOPPER.spoutX, z: BRAN_HOPPER.z + TRAIN + 0.12 } as const;

/** The gate in the yard's south railing: between two posts, on the lane's line. */
export const FIELD_GATE = { from: 72, to: 76.8, z: 85, leaf: 2.3 } as const;
const GATE_X = (FIELD_GATE.from + FIELD_GATE.to) / 2;

/** The boarded trough against the paddock's rail; the trailer tips over its near board. */
export const BRAN_TROUGH = { minX: 58.35, maxX: 59.95, minZ: 107, maxZ: 111.1 } as const;
const TIP_X = 57.15;
export const TIP_STAND = {
  x: TIP_X,
  z: (BRAN_TROUGH.minZ + BRAN_TROUGH.maxZ) / 2 + TRAIN,
} as const;
/** Where it waits between loads, nose to the farm lane. */
export const TRACTOR_STAND = { x: 54.4, z: 129.4 } as const;

/** The middle of the avenue's gateway, which is no wider than it has to be. */
const LANE_Z = 134;
const SOUTHWARD = 36.625;
const NORTHWARD = 39.375;
const WESTWARD = 92.625;
const EASTWARD = 95.375;
/** Up and down the strip between the hall and the silos, and past the crew's cars. */
const STRIP_X = 50;
const CROSS_Z = 76.6;

/** Metres a second a farmer with a trailer allows. */
function cruise(x: number, z: number): number {
  if (z > 97.5 && x > 42) return 2.6;
  if (z > 90) return 5.6;
  return z < 60 && x < 47.5 ? 1.9 : 3.2;
}

const TO_MILL: readonly RoadPoint[] = [
  [TRACTOR_STAND.x, TRACTOR_STAND.z],
  [TRACTOR_STAND.x, LANE_Z, 3.4],
  // Wide of the corner, or the trailer would take the gatepost with it.
  [37.9, LANE_Z, 3.4],
  [37.9, 125, 10],
  [NORTHWARD, 115, 10],
  [NORTHWARD, EASTWARD, 5.6],
  [GATE_X, EASTWARD, 4.6],
  [GATE_X, CROSS_Z, 4.6],
  [STRIP_X, CROSS_Z, 5],
  [STRIP_X, 54, 14],
  [51.7, 40, 14],
  [51.7, 16.6, 3.25],
  [FILL_STAND.x, 16.6, 3.25],
  [FILL_STAND.x, FILL_STAND.z],
];
const TO_TROUGH: readonly RoadPoint[] = [
  [FILL_STAND.x, FILL_STAND.z],
  [FILL_STAND.x, 40.5, 8],
  [STRIP_X, 52, 8],
  [STRIP_X, CROSS_Z, 5],
  [GATE_X, CROSS_Z, 4.6],
  [GATE_X, WESTWARD, 3.7],
  [SOUTHWARD, WESTWARD, 7.4],
  [SOUTHWARD, LANE_Z + 0.2, 3.4],
  [50.35, LANE_Z + 0.2, 3.8],
  [50.35, 101, 3.39],
  [TIP_X, 101, 3.39],
  [TIP_X, TIP_STAND.z],
];
const TO_STAND: readonly RoadPoint[] = [
  [TIP_X, TIP_STAND.z],
  [TIP_X, 115.2, 9],
  [TRACTOR_STAND.x, 121.6, 9],
  [TRACTOR_STAND.x, TRACTOR_STAND.z],
];

export interface BranRoads {
  readonly toMill: RoadPath;
  readonly toTrough: RoadPath;
  readonly toStand: RoadPath;
}
let made: BranRoads | undefined;
/** The three legs, worked out the first time somebody asks. */
export const branRoads = (): BranRoads =>
  (made ??= {
    toMill: buildRoad(TO_MILL, cruise, 4),
    toTrough: buildRoad(TO_TROUGH, cruise, 4),
    toStand: buildRoad(TO_STAND, cruise, 4),
  });

const post = (sx: 1 | -1, sz: 1 | -1): BranRect => ({
  id: `bran-hopper-post-${sx}-${sz}`,
  minX: BRAN_HOPPER.x + sx * BRAN_HOPPER.postX - 0.13,
  maxX: BRAN_HOPPER.x + sx * BRAN_HOPPER.postX + 0.13,
  minZ: BRAN_HOPPER.z + sz * BRAN_HOPPER.postZ - 0.13,
  maxZ: BRAN_HOPPER.z + sz * BRAN_HOPPER.postZ + 0.13,
});
/** What stands there for good, for whoever walks by. The gate's leaves lie back along the railing. */
export const BRAN_SOLIDS: readonly BranRect[] = [
  post(-1, -1),
  post(1, -1),
  post(-1, 1),
  post(1, 1),
  { id: 'bran-trough', ...BRAN_TROUGH },
  ...([FIELD_GATE.from - FIELD_GATE.leaf, FIELD_GATE.to] as const).map((x, i) => ({
    id: `field-gate-leaf-${i}`,
    minX: x,
    maxX: x + FIELD_GATE.leaf,
    minZ: FIELD_GATE.z - 0.42,
    maxZ: FIELD_GATE.z,
  })),
];
/** The kerb's gap and the paved way across it. */
export const FIELD_GATE_CROSSING = {
  start: [GATE_X, FIELD_GATE.z],
  end: [GATE_X, 92],
  width: FIELD_GATE.to - FIELD_GATE.from,
} as const;

/** The wheat cleaner in the hall: its middle on the floor, and what it stands on. */
export const WHEAT_CLEANER = { x: 26.2, z: 30 } as const;
export const WHEAT_CLEANER_SOLID: BranRect = {
  id: 'wheat-cleaner',
  minX: WHEAT_CLEANER.x - 1.25,
  maxX: WHEAT_CLEANER.x + 1.5,
  minZ: WHEAT_CLEANER.z - 2.7,
  maxZ: WHEAT_CLEANER.z + 3.45,
};
