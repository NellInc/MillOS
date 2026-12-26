/**
 * WHERE THE BRAN AND SHORTS GO OUT (art entry D19), in world metres.
 *
 * The mill sells its flour in sacks, and nothing here says otherwise. What it
 * also makes, and what the plant counts as millfeed (`byproductKg`), is bran
 * and shorts: a quarter of the wheat, blown out of the hall to a small bin over
 * a lane and sent off loose. A feed merchant's polished tanker stands under it.
 *
 * Plan data and the ways in and out: no React, no three.js, no clock. Routes
 * are the path of the middle of the rear bogie (`roadPath.ts`).
 */
import { buildRoad, type RoadPath, type RoadPoint } from '../simulation/vehicles/roadPath';
import type { PlanRect } from './yardLifeLayout';
import { SOUTH_ROAD_LANES } from './siteLayout';

/** A rigid eight-wheeler, metres from the middle of its rear bogie. */
export const FEED_TANKER = {
  front: 7.4,
  back: 2.42,
  half: 1.25,
  /** To the middle of the two steered axles. */
  wheelbase: 5.05,
  /** Fastest on the open road, m/s. */
  top: 9,
} as const;

/** The lane under the bin: nose to the gate, tail to the hall. */
export const FEED_BAY = { x: -17.5, axleZ: 57 } as const;

/** The bin on its frame. The spout hangs over the barrel's middle lid. */
export const FEED_BIN = {
  x: FEED_BAY.x,
  z: FEED_BAY.axleZ + 1.6,
  /** Post middles, either side of the lane and along it. */
  postX: 2.35,
  postZ: 1.45,
  radius: 1.32,
} as const;

/** The driver's stand: a post with two buttons, outside the bay's hatching. */
export const FEED_POST = { x: -12.9, z: 63.4 } as const;

const post = (sx: 1 | -1, sz: 1 | -1): PlanRect => ({
  minX: FEED_BIN.x + sx * FEED_BIN.postX - 0.24,
  maxX: FEED_BIN.x + sx * FEED_BIN.postX + 0.24,
  minZ: FEED_BIN.z + sz * FEED_BIN.postZ - 0.24,
  maxZ: FEED_BIN.z + sz * FEED_BIN.postZ + 0.24,
});
/** What stands there for good, for whoever walks or drives by. */
export const FEED_BIN_SOLIDS: readonly (PlanRect & { readonly id: string })[] = [
  { id: 'feed-bin-post-0', ...post(-1, -1) },
  { id: 'feed-bin-post-1', ...post(1, -1) },
  { id: 'feed-bin-post-2', ...post(-1, 1) },
  { id: 'feed-bin-post-3', ...post(1, 1) },
  {
    id: 'feed-bin-buttons',
    minX: FEED_POST.x - 0.14,
    maxX: FEED_POST.x + 0.14,
    minZ: FEED_POST.z - 0.14,
    maxZ: FEED_POST.z + 0.14,
  },
];
/** Bay and bin in one, for a driver who goes round them. */
export const FEED_BAY_RECT: PlanRect = {
  minX: FEED_BIN.x - FEED_BIN.postX - 0.24,
  maxX: FEED_BIN.x + FEED_BIN.postX + 0.24,
  minZ: FEED_BAY.axleZ - FEED_TANKER.back,
  maxZ: FEED_BAY.axleZ + FEED_TANKER.front,
};

const DOWN = SOUTH_ROAD_LANES.southbound;
const UP = SOUTH_ROAD_LANES.northbound;
const TUNNEL_Z = 262;
/** Where it stops past the bay, square to it, before backing in. */
const SWING = 9;
const PAST_Z = 76;

/** Metres a second a careful driver allows on each stretch. */
function cruise(x: number, z: number): number {
  if (z > 150) return FEED_TANKER.top;
  if (z > 118) return 7.5;
  if (z > 100) return 5;
  return x < -4 && z > 70 ? 3 : 4.2;
}

const IN: readonly RoadPoint[] = [
  [DOWN, TUNNEL_Z],
  [DOWN, PAST_Z, 11],
  [FEED_BAY.x - SWING, PAST_Z],
];
const BACK: readonly RoadPoint[] = [
  [FEED_BAY.x - SWING, PAST_Z],
  [FEED_BAY.x, PAST_Z, SWING - 0.3],
  [FEED_BAY.x, FEED_BAY.axleZ],
];
/** Under the wash, across the lorry's line, and into the lorries' own way out. */
const OUT: readonly RoadPoint[] = [
  [FEED_BAY.x, FEED_BAY.axleZ],
  [FEED_BAY.x, 73, 8.6],
  [0, 73, 8.6],
  [0, 89.8, 14],
  [UP, 107.3, 14],
  [UP, TUNNEL_Z],
];

export interface FeedTankerRoads {
  readonly in: RoadPath;
  readonly back: RoadPath;
  readonly out: RoadPath;
}
let made: FeedTankerRoads | undefined;
/** The three legs, worked out the first time somebody asks. */
export const feedTankerRoads = (): FeedTankerRoads =>
  (made ??= {
    in: buildRoad(IN, cruise, 4),
    back: buildRoad(BACK, 1.25, 4),
    out: buildRoad(OUT, cruise, 4),
  });
