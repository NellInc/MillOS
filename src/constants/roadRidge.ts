/**
 * endFarm: the hillside the road tunnels go into, as numbers.
 *
 * Each road went into a round heap hardly wider than the portal, alone in a level
 * meadow with firs on its head. Here a spur of the foothills comes down to the road: it
 * runs out to both sides, longer and higher on one than on the other, bends back into
 * the hills behind, and the portal stands in a cutting between its two shoulders.
 *
 * Height over the portal's ground in the tunnel's own frame (valley at +z).
 * `exterior/roadRidge.ts` draws and plants it, `tunnelBanks.ts` keeps walkers off it. No
 * three.js: walking loads with the first file. `railRidge.ts` is the railway's.
 */
import { artOn } from '../runtime/artSwitches';
import { SITE_LAYOUT } from './siteLayout';

export const ROAD_RIDGE_ON = artOn('endFarm');
/** The box the ridge stays in, and its height over the road. */
export const ROAD_RIDGE = { half: 112, front: 26, back: -150, crest: 17 } as const;
/** Nothing of it stands here: far enough under the lawn to be no part of the ground. */
export const NO_ROAD_RIDGE = -3;

const smooth = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** A slow wander in -1..1. */
const wander = (s: number, seed: number) =>
  0.5 * Math.sin(s / 11.3 + seed) + 0.3 * Math.sin(s / 5.1 + seed * 2.7) + 0.2 * Math.sin(s / 2.3 + seed * 5.1); // prettier-ignore

const { south, north } = SITE_LAYOUT.roadTunnels;
/**
 * `long` is the side whose shoulder runs further out. `keep` holds the foot of one side
 * behind a line, so far out at the road and so much less for each metre across: south, the
 * strip under the plough stands there; north, the lane to the castle and its pipe.
 */
const FRAMES = [
  { at: south.position, face: -1, long: 1, seed: 2.3, keep: { side: -1, from: 18, slope: 0.75 } },
  { at: north.position, face: 1, long: 1, seed: 6.1, keep: { side: 1, from: 17, slope: 0.4 } },
] as const;

/** A tunnel's frame to the world and back: the portals look straight down the valley. */
export const fromRoadPortal = (index: number, x: number, z: number): [number, number] => {
  const { at, face } = FRAMES[index];
  return [at[0] + face * x, at[2] + face * z];
};

/** Metres the hillside stands over the road at (x, z) in the tunnel's frame. */
export function roadRidgeHeight(index: number, x: number, z: number): number {
  const { half, front, back, crest } = ROAD_RIDGE;
  const a = Math.abs(x);
  if (a > half || z > front || z < back) return NO_ROAD_RIDGE;
  const { long, seed, keep } = FRAMES[index];
  const far = Math.sign(x) === long ? 1 : 0.68;
  const s = a / far;
  // The foot of the slope: forward beside the cutting, then back into the hills.
  const free =
    8 * (1 - smooth(a, 9, 15)) +
    11 * smooth(a, 11, 26) * (1 - smooth(s, 36, 66)) -
    62 * smooth(s, 46, 112) ** 1.3 +
    // Hollows lean across the slope: ones that ran straight up it hung like pleats in a cloth.
    3.4 * wander(x * 0.8 + z * 0.55, seed) * smooth(a, 14, 26);
  const foot = Math.sign(x) === keep.side ? Math.min(free, keep.from - keep.slope * a) : free;
  const deep = foot - z;
  if (deep < -6) return NO_ROAD_RIDGE;
  const run = 14 + 18 * smooth(a, 12, 40) + 3 * wander(x * 0.7 - z * 0.5, seed + 4);
  const t = Math.min(1, Math.max(0, deep / run));
  const top =
    crest *
    (1 - 0.3 * smooth(s, 16, 60) - 0.4 * smooth(s, 58, 112)) *
    // It climbs on behind the first brow to a rounded head beside the road, not over it.
    (0.8 + 0.3 * smooth(deep, 12, 58)) *
    (0.93 + 0.2 * Math.exp(-(((x - 24 * long) / 26) ** 2))) *
    (1 + 0.16 * wander(x * 0.9 + z * 0.4, seed + 2) * smooth(deep, 6, 24)) *
    (1 - 0.36 * smooth(deep, 60, 118));
  // Hollow at the foot, round at the brow.
  let h = top * (0.5 * t * t * (3 - 2 * t) + 0.5 * (1 - (1 - t) ** 2));
  const lumps =
    0.85 * wander(x * 1.1 + z * 0.7, seed + 7) + 0.65 * wander(z * 1.6 - x * 0.5, seed + 9);
  h += lumps * smooth(h, 1, 4.5);
  h *= (1 - smooth(-z, 100, -back)) * (1 - smooth(a, 92, half));
  // The cutting: clear of the road and its verge, behind the wing walls, over the arch.
  const wall = -0.35 + 0.445 * Math.max(0, a - 8.8);
  // It closes behind the wing wall: left open, it ran on as a ditch round the wall's bank.
  const side =
    (a - 13.9) * 0.62 + 0.3 * wander(z * 1.4, seed + x) + 0.55 * Math.max(0, wall - 1.6 - z);
  const wing = 6.5 - 1.14 * Math.max(0, a - 8.8) + (wall - 0.4 - z) * 0.98;
  const over = 8.2 - 0.8 * z;
  const arch = smooth(a, 8.6, 10.4);
  // Over the arch it runs on into the stone, so that no gap is left behind the coping.
  const ends = a < 9.3 ? 0.4 : wall - 1.6;
  const cut = z > ends ? side : Math.max(side, over + (wing - over) * arch);
  // The turf rolls over the top of the cutting; by the stone it keeps its edge.
  const roll = 0.01 + 2.2 * smooth(a, 12, 17);
  const near = Math.max(0, roll - Math.abs(h - cut)) / roll;
  h = Math.min(h, cut) - near * near * roll * 0.25;
  // Its hem goes under the lawn at a slope, not along it.
  return Math.max(NO_ROAD_RIDGE, h - 1.3 * (1 - smooth(h, 0.45, 3.4)));
}

/** The hillside over a world point; null where there is none. */
export function roadRidgeAt(wx: number, wz: number): number | null {
  if (!ROAD_RIDGE_ON) return null;
  for (let i = 0; i < FRAMES.length; i++) {
    const { at, face } = FRAMES[i];
    const h = roadRidgeHeight(i, (wx - at[0]) * face, (wz - at[2]) * face);
    if (h > NO_ROAD_RIDGE) return h;
  }
  return null;
}
