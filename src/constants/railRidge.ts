/**
 * endHills: the hillside the railway goes into, as numbers.
 *
 * Both portals stood in a heap of earth 40 m wide, 15 m high and alone in a level meadow:
 * a model railway's tunnel. Here the foothills come forward to the line. A long low spur
 * runs along the valley's rim to both sides, rises over the portal, and reaches past it on
 * either hand, so that the line enters by a short cutting whose banks grow towards the arch.
 *
 * Height over a portal's own ground, in its own frame (valley at +z, both sides signed).
 * `exterior/railRidge.ts` draws it and plants it; walking is held by the same numbers
 * (`tunnelBanks.ts`), so this has no three.js and stays small enough for the first file.
 */
import { artOn } from '../runtime/artSwitches';
import { RAILWAY_PORTALS } from './railwayLayout';

export const RAIL_RIDGE_ON = artOn('endHills');

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number, a: number, b: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const softMax = (a: number, b: number, k: number) => {
  const h = clamp01(0.5 + (a - b) / (2 * k));
  return b + (a - b) * h + k * h * (1 - h);
};
/** A slow wander in -1..1. */
const wander = (s: number, seed: number) =>
  0.5 * Math.sin(s / 11.3 + seed) + 0.3 * Math.sin(s / 5.1 + seed * 2.7) + 0.2 * Math.sin(s / 2.3 + seed * 5.1); // prettier-ignore

const FRAMES = RAILWAY_PORTALS.map(({ position, rotation }, index) => ({
  x: position[0],
  z: position[2],
  cos: Math.cos(rotation),
  sin: Math.sin(rotation),
  bearing: Math.atan2(position[2], position[0]),
  seed: 1.7 + index * 2.9,
}));

export const RAIL_RIDGE = {
  /** The box the ridge stays in, in a portal's frame. */
  half: 118,
  front: 66,
  back: -118,
  crest: 16.6,
} as const;

/** Nothing of it stands here: far enough under the lawn to be no part of the ground. */
export const NO_RIDGE = -3;

/** Where a world point lies in a portal's frame; null outside its ridge's box, as most of the valley is. */
export function inRidgeBox(index: number, wx: number, wz: number): [number, number] | null {
  const { half, front, back } = RAIL_RIDGE;
  const f = FRAMES[index];
  const dx = wx - f.x,
    dz = wz - f.z;
  const x = dx * f.cos - dz * f.sin,
    z = dx * f.sin + dz * f.cos;
  return Math.abs(x) > half || z > front || z < back ? null : [x, z];
}
export function fromPortal(index: number, x: number, z: number): [number, number] {
  const f = FRAMES[index];
  return [f.x + x * f.cos + z * f.sin, f.z - x * f.sin + z * f.cos];
}

/** Metres the hillside stands over the portal's ground at (x, z) in its frame; `NO_RIDGE` beside it. */
export function railRidgeHeight(index: number, x: number, z: number): number {
  const { half, front, back, crest } = RAIL_RIDGE;
  const across = Math.abs(x);
  if (across > half || z > front || z < back) return NO_RIDGE;
  const f = FRAMES[index];
  const [wx, wz] = fromPortal(index, x, z);
  // The spur along the rim: so far round it from the portal, so far out from the mill.
  const out = Math.hypot(wx, wz);
  let turn = Math.atan2(wz, wx) - f.bearing;
  if (turn > Math.PI) turn -= Math.PI * 2;
  if (turn < -Math.PI) turn += Math.PI * 2;
  const along = turn * 240;
  const reach = Math.abs(along);
  // Every clump of the valley's grass asks here, and most stand before the foot of both hills:
  // where a sum below can only come to nothing, it is not worked out.
  let spur = 0;
  if (out > 228 && reach < 128) {
    const foot = 233 + 7 * smooth(reach, 12, 70) + 4.5 * wander(along, f.seed);
    const rise = clamp01((out - foot) / (31 + 4 * wander(along * 0.7, f.seed + 4)));
    spur =
      crest *
      0.94 *
      (1 - smooth(reach, 24, 128)) *
      (1 + 0.13 * wander(along * 0.8, f.seed + 2)) *
      (0.55 * rise * rise * (3 - 2 * rise) + 0.45 * (1 - (1 - rise) ** 2)) *
      (1 - 0.5 * smooth(out, 268, 318));
  }
  // And the hill the bore goes under, which reaches past the arch on either hand.
  let lobe = 0;
  if (across < 69 && z < 18) {
    const forward = 13 * smooth(across, 10, 27) * (1 - 0.7 * smooth(across, 34, 62));
    lobe =
      crest *
      (1 - smooth(across + 3 * wander(z, f.seed + 6), 13, 66)) *
      smooth(
        forward + 2.2 * wander(x * 1.3, f.seed + 1) * smooth(across, 9, 16) - z,
        -2.5,
        15 + forward
      ) *
      (1 - 0.35 * smooth(-z, 45, 95));
  }
  let h = softMax(spur, lobe, 2.6);
  // Slipped turf and old terracing.
  if (h > 1) {
    const lumps = 0.55 * wander(x * 1.1 + z * 0.7, f.seed + 7) + 0.4 * wander(z * 1.6 - x * 0.5, f.seed + 9); // prettier-ignore
    h += lumps * smooth(h, 1, 4.5);
  }
  // Its ends run out before the box does.
  h *= (1 - smooth(across, 84, half)) * (1 - smooth(z, 24, front)) * (1 - smooth(-z, 88, -back));
  // The cutting: clear of the line and its wing walls, and behind the slope over the arch.
  const side = (across - 10.8) * 0.66 + 0.35 * wander(z * 1.4, f.seed + x);
  const over = 6.3 + (-z - 1.2 - 0.65 * Math.min(8.4, Math.max(0, across - 6.3))) * 0.74;
  const cut = z > -1 ? side : Math.max(side, over);
  if (cut < h) h = cut;
  // Its hem goes under the lawn at a slope, not along it.
  return h - 1.3 * (1 - smooth(h, 0.65, 2.3));
}

/** The hillside over a world point, and which portal's; null where there is none. */
export function railRidgeAt(wx: number, wz: number): number | null {
  if (!RAIL_RIDGE_ON) return null;
  for (let i = 0; i < FRAMES.length; i++) {
    const at = inRidgeBox(i, wx, wz);
    if (!at) continue;
    const h = railRidgeHeight(i, at[0], at[1]);
    if (h > NO_RIDGE) return h;
  }
  return null;
}
