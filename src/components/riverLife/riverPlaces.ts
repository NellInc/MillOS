/**
 * Where the river's animals live (art entry G6), in world metres, without three.
 *
 * The bench on the lookout and the weir are 123 m apart, so the heron has two fishing
 * places and flies between them. River water stands at -2.
 */
import { RIVER_LOOKOUT } from '../../constants/stepFreePaths';
import { SITE_LAYOUT } from '../../constants/siteLayout';

/** Seconds of the animals' time in an hour of the day: what an hour lasts at the standard pace. */
export const SECONDS_AN_HOUR = 120;
export const DAY_SECONDS = 24 * SECONDS_AN_HOUR;

export const RIVER_WATER = -2;
/** Somebody seated on the lookout's bench. */
export const BENCH_EYE = [RIVER_LOOKOUT.bench.x, 1.25, RIVER_LOOKOUT.bench.z + 0.05] as const;

/** A line the heron works along: `s` metres from `x`, `z` in the direction `dx`, `dz`. */
export interface WadeLine {
  readonly x: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
  readonly long: number;
  /** Where its soles are, and the water above them. */
  readonly sole: number;
  readonly water: number;
  /** Stretches where it stops: open water between the reeds, as the bench sees it. */
  readonly stops?: readonly (readonly [from: number, to: number])[];
}
/** The lip of the weir: 5 cm of water run over the stone invert, 2 m above the river. */
export const WEIR_LIP: WadeLine = {
  x: -116.9,
  z: -125.3,
  dx: 1,
  dz: 0,
  long: 5.6,
  sole: 0.1,
  water: 0.15,
};
/**
 * The shallows below the lookout: a line 10 cm deep along the bank. The coarser ground of
 * Low and Medium lies flatter than that of High, so the same depth is farther out there.
 */
const SHALLOWS = {
  coarse: { z: -134.06, dx: 0.9666, dz: -0.2562 },
  fine: { z: -133.17, dx: 0.9923, dz: -0.1241 },
} as const;
export const BENCH_SHALLOWS: WadeLine = {
  x: 13.5,
  ...SHALLOWS.coarse,
  long: 5.9,
  sole: RIVER_WATER - 0.1,
  water: RIVER_WATER,
  stops: [
    [0.6, 2.9],
    [4.9, 5.8],
  ],
};
/** Lays that line on the ground that is drawn, by its squares along a side. */
export function layShallows(segments: number): void {
  Object.assign(BENCH_SHALLOWS, segments > 64 ? SHALLOWS.fine : SHALLOWS.coarse);
}

/** A leaning stake in the shallows by the footbridge, and the lookout's own oak rail. */
export const KINGFISHER_POST = { x: 6.3, y: -0.8, z: -133.1 } as const;
export const KINGFISHER_RAIL = {
  x: 10.5,
  y: RIVER_LOOKOUT.top + 1.046,
  z: RIVER_LOOKOUT.north,
} as const;

/** The flat stone where the otter comes out: its middle, half its length and width, its top. */
export const OTTER_STONE = {
  x: 11.1,
  z: -133.75,
  long: 0.72,
  wide: 0.42,
  top: RIVER_WATER + 0.17,
} as const;

const [front, east] = SITE_LAYOUT.exteriorFeatures.ponds;
/** The two ponds with frogs: middle, kerb radius, and the level of the water and of the coping. */
export const FROG_PONDS = [
  { x: front.position[0], z: front.position[2], radius: front.radius, water: 0.15, rim: 0.225 },
  { x: east.position[0], z: east.position[2], radius: east.radius, water: 0.15, rim: 0.225 },
] as const;

/** Where `Pond` lays its leaves, as shares of the radius (`pondLilyPads` in FactoryExterior). */
export const POND_LEAVES = [
  { x: -0.3, z: 0.2 },
  { x: 0.4, z: -0.1 },
  { x: -0.1, z: -0.4 },
  { x: 0.2, z: 0.35 },
  { x: -0.45, z: -0.15 },
] as const;
