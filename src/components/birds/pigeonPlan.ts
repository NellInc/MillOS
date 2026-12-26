/**
 * THE MILL'S TWO FLOCKS OF PIGEONS (art entry G2): where each bird sits, where
 * the flock comes down to feed, and the round it flies between the two.
 *
 * The front flock lives on the silos and over the shipping door, and feeds on
 * what is swept out beside the dock. The back flock lives over the receiving
 * door and feeds beside the grain that is tipped there. World metres; plain
 * numbers, no three.js.
 */
import {
  BULK_STORAGE_GALLERY,
  getSiloAssemblyScale,
  SITE_LAYOUT,
} from '../../constants/siteLayout';
import { chance } from './birdAir';

export interface Seat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  /** The way off it, on the level: clear of what it sits on. */
  readonly offX: number;
  readonly offZ: number;
  /** Over the dock door, not on a silo: this bird joins the round where it passes the yard. */
  readonly near: boolean;
  /** One that never goes down with the others: there is always somebody at home. */
  readonly stays: boolean;
  /** The silo it is on, if it is on one. */
  readonly silo?: string;
}

export interface FlockPlan {
  readonly id: 'front' | 'back';
  readonly seats: readonly Seat[];
  /** Where they feed: middle and half sizes. */
  readonly feed: {
    readonly x: number;
    readonly z: number;
    readonly rx: number;
    readonly rz: number;
  };
  /** The round, an oval: its near end is over the yard, its far end by the silos. */
  readonly round: {
    readonly x: number;
    readonly z: number;
    readonly rx: number;
    readonly rz: number;
    /** Height at the near end and at the far end. */
    readonly low: number;
    readonly high: number;
    /** From the near end towards the far one: +1 or -1 along x. */
    readonly far: 1 | -1;
  };
}

const [SX, SY] = getSiloAssemblyScale(SITE_LAYOUT.machineDimensions.silo);
/** The top rail round each silo's roof, in 22.5 degree straight lengths (`siloIronwork.ts`). */
const RAIL = { radius: 2.31 * SX, y: (15.475 + 0.0145) * SY, pitch: Math.PI / 8 };
/** The gilt collar under it all, 6 m up: a narrow ledge, so a bird sits along it. */
const COLLAR = { radius: 2.283 * SX, y: (3.086 + 0.027) * SY };
/** The gallery's handrails, from the last silo to the first. */
const GALLERY = { side: 1.14, y: BULK_STORAGE_GALLERY.farBin[1] + 0.8 };
/** The front beam of the roof over each dock door: `dock-canopy-structure.glb` under `DOCK_CANOPY`. */
const CANOPY = { y: 6.03, z: 60.56 };

/** On a silo's rail, `turn` degrees round from the yard's side (+z towards +x). */
function onRail(silo: number, degrees: number, seed: number, stays = false): Seat {
  const { id, position } = SITE_LAYOUT.machines.silos[silo];
  const [cx, , cz] = position;
  const a = (degrees * Math.PI) / 180;
  // On the straight bar between two posts, not on the circle through them.
  const post = (Math.floor(a / RAIL.pitch - 0.5) + 0.5) * RAIL.pitch;
  const t = (a - post) / RAIL.pitch;
  const x = cx + RAIL.radius * (Math.sin(post) * (1 - t) + Math.sin(post + RAIL.pitch) * t),
    z = cz + RAIL.radius * (Math.cos(post) * (1 - t) + Math.cos(post + RAIL.pitch) * t);
  const inward = chance(seed, 2) > 0.72 ? Math.PI : 0;
  return {
    x,
    y: RAIL.y,
    z,
    yaw: a + inward + (chance(seed, 1) - 0.5) * 0.7,
    offX: Math.sin(a),
    offZ: Math.cos(a),
    near: false,
    stays,
    silo: id,
  };
}
function onCollar(silo: number, degrees: number, way: 1 | -1): Seat {
  const { id, position } = SITE_LAYOUT.machines.silos[silo];
  const [cx, , cz] = position;
  const a = (degrees * Math.PI) / 180;
  return {
    x: cx + COLLAR.radius * Math.sin(a),
    y: COLLAR.y,
    z: cz + COLLAR.radius * Math.cos(a),
    yaw: a + (way * Math.PI) / 2,
    offX: Math.sin(a),
    offZ: Math.cos(a),
    near: false,
    stays: true,
    silo: id,
  };
}
const onGallery = (side: 1 | -1, z: number, seed: number, stays = false): Seat => ({
  x: BULK_STORAGE_GALLERY.farBin[0] + side * GALLERY.side,
  y: GALLERY.y,
  z,
  yaw: (side * Math.PI) / 2 + (chance(seed, 3) - 0.5) * 0.8,
  offX: side,
  offZ: 0,
  near: false,
  stays,
});
const onCanopy = (dock: 1 | -1, x: number, seed: number, stays = false): Seat => ({
  x,
  y: CANOPY.y,
  z: dock * CANOPY.z,
  yaw: (dock > 0 ? 0 : Math.PI) + (chance(seed, 4) - 0.5) * 1.3,
  offX: 0,
  offZ: dock,
  near: true,
  stays,
});

/** The yard's concrete, where they feed. */
export const FEEDING_GROUND = -0.02;

/** Which silo, degrees round it, and which way along the ledge the bird sits. */
const COLLAR_PLACES: readonly (readonly [number, number, 1 | -1])[] = [
  [0, -98, 1],
  [0, -62, 1],
  [0, -57.5, 1],
  [0, -53, 1],
  [0, -39, -1],
  [0, -8, 1],
  [0, 20, 1],
  [0, 24.5, 1],
  [0, 29, -1],
  [0, 63, -1],
  [0, 68, 1],
  [0, 97, 1],
  [1, 66, 1],
  [1, 74, 1],
  [1, 78.5, -1],
  [1, 83, 1],
  [1, 104, 1],
  [1, -84, -1],
  [1, -88.5, -1],
  [2, 81, -1],
  [2, 103, 1],
  [2, 107.5, 1],
  [2, -90, 1],
  [3, 84, 1],
  [3, 88.5, 1],
];

/** Never evenly spaced: two together, a gap, one, three. */
const FRONT: readonly Seat[] = [
  // The first silo's rail, round the side that faces the yard.
  ...[-118, -112, -97, -83.5, -78, -73.5, -58, -41, -36, 33, 38.5, 57, 74, 79.5].map((a, i) =>
    onRail(0, a, i, i % 5 === 1)
  ),
  // Further along the row nobody goes down: too far from the round.
  ...[-101, -94.5, -72, 86, 92, 97].map((a, i) => onRail(1, a, 20 + i, true)),
  ...[-90, 88, 94].map((a, i) => onRail(2, a, 30 + i, true)),
  // The ledge six metres up, where the yard sees them best.
  ...COLLAR_PLACES.map(([silo, degrees, way]) => onCollar(silo, degrees, way)),
  ...[58.6, 57.9, 55.2, 54.6, 52.9].map((z, i) => onGallery(-1, z, 40 + i, i === 2)),
  ...[-9.4, -9, -6.3, -5.9, -5.5, -2.7, -0.4, 0.1, 3.7, 4.2, 7.2, 9.1].map((x, i) =>
    onCanopy(1, x, 50 + i, i % 4 === 1)
  ),
];
const BACK: readonly Seat[] = [-9.3, -8.7, -6.1, -5.7, -3.2, -1, -0.6, 2.4, 2.9, 5.6, 8.1, 8.6].map(
  (x, i) => onCanopy(-1, x, 70 + i, i % 4 === 2)
);

export const FLOCKS: readonly FlockPlan[] = [
  {
    id: 'front',
    seats: FRONT,
    feed: { x: 9.7, z: 63.6, rx: 3.1, rz: 3.5 },
    round: { x: 36, z: 81, rx: 29, rz: 15, low: 15, high: 35, far: 1 },
  },
  {
    id: 'back',
    seats: BACK,
    feed: { x: -7.7, z: -64.4, rx: 2.7, rz: 3.4 },
    round: { x: -28, z: -83, rx: 24, rz: 15, low: 14, high: 25, far: -1 },
  },
];

/** The way they come in to feed: over the open yard, from under the round. */
export function wayIn(plan: FlockPlan) {
  return { x: (plan.round.x - plan.feed.x) * 0.03, z: Math.sign(plan.round.z) * 1.2 };
}

/** Where bird `i` of `count` comes down: spread like seeds in a flower head, thickest
 * in the middle, then shuffled about. */
export function feedingSpot(plan: FlockPlan, i: number, count: number) {
  const { x, z, rx, rz } = plan.feed;
  const r = ((i + 0.5) / count) ** 0.72 * 0.96;
  const a = i * 2.39996 + 0.5;
  return {
    x: x + rx * r * Math.cos(a) + (chance(i, 31) - 0.5) * 0.34,
    z: z + rz * r * Math.sin(a) + (chance(i, 32) - 0.5) * 0.34,
    yaw: Math.atan2(-wayIn(plan).x, -wayIn(plan).z),
  };
}
