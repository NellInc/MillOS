/**
 * Where and when a fish rises (art entry G6): places in the lake by the pier, below the
 * river's bench, in the pool under the weir and in both ponds, each on its own round.
 */
import { DAY_SECONDS, FROG_PONDS, RIVER_WATER } from './riverPlaces';

export interface RisePlace {
  readonly x: number;
  readonly z: number;
  readonly water: number;
  /** Metres round it in which the fish comes up, and seconds between two. */
  readonly round: number;
  readonly every: number;
  /** Seconds into a round they share, for places that lie in one view: one rises after another. */
  readonly turn?: number;
}
const LAKE = -0.26;
export const RISE_PLACES: readonly RisePlace[] = [
  { x: 111.6, z: 116.2, water: LAKE, round: 1.5, every: 7.5, turn: 0 },
  { x: 113.8, z: 114.6, water: LAKE, round: 1.6, every: 7.5, turn: 2.5 },
  { x: 109.4, z: 118.6, water: LAKE, round: 1.4, every: 7.5, turn: 5 },
  { x: 119, z: 113, water: LAKE, round: 3, every: 14.3 },
  { x: 126, z: 118, water: LAKE, round: 5, every: 13.1 },
  { x: 119, z: 126, water: LAKE, round: 4, every: 12.1 },
  { x: 8.6, z: -137.4, water: RIVER_WATER, round: 1.6, every: 9.1 },
  { x: 15, z: -138.6, water: RIVER_WATER, round: 2.2, every: 13.7 },
  { x: 2, z: -138, water: RIVER_WATER, round: 2.6, every: 16.9 },
  { x: -109, z: -134.5, water: RIVER_WATER, round: 2, every: 12.7 },
  ...FROG_PONDS.map(({ x, z, radius, water }) => ({
    x,
    z: z + radius * 0.5,
    water,
    round: radius * 0.2,
    every: 19.3,
  })),
];
/**
 * Where one may come right out of the water (`leapsClear`): a single place in each water, so
 * that no two are ever in the air side by side.
 */
const LEAPERS: ReadonlySet<number> = new Set([0, 6, 9, 10, 11]);
const chance = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

export interface Rise {
  x: number;
  z: number;
  age: number;
  strength: number;
  heading: number;
}
export const rise = (): Rise => ({ x: 0, z: 0, age: 0, strength: 0, heading: 0 });

/** The last fish to rise at a place: before `age` 0 it is on its way up. */
export function riseAt(index: number, seconds: number, out: Rise): Rise {
  const { x, z, round, every, turn: slot } = RISE_PLACES[index];
  const time =
    (((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS) + 100 - (slot ?? -index * 3.77);
  const n = Math.floor(time / every);
  const mine = n * 31 + index * 7.3;
  const turn = chance(mine) * Math.PI * 2,
    away = Math.sqrt(chance(mine + 1)) * round;
  out.x = x + Math.cos(turn) * away;
  out.z = z + Math.sin(turn) * away;
  out.age = time - n * every - 0.35 - chance(mine + 2) * (slot === undefined ? every - 4.4 : 1.2);
  out.strength = 0.55 + (LEAPERS.has(index) ? 0.45 : 0.32) * chance(mine + 3);
  out.heading = chance(mine + 4) * Math.PI * 2;
  return out;
}
