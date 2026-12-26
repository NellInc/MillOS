/**
 * WHAT THREE TRAILER BAYS DO TO THEIR TARMAC (finPaving). The drop yard was a sheet of
 * brown paint; it is the yard's own tarmac now, and each bay has its own story: the
 * west one is seldom used and has gone pale and mossy, the middle one is always in
 * use, run light in its wheel tracks and black with oil between them, the east one
 * was laid anew not long ago and is still dark.
 *
 * Plan data in world metres, the bays running south from z 20 to the slot drain
 * across their mouths; `yardLaneWear.ts` lays it in its one mesh, the mends go
 * with every other mend. No React, no materials.
 */
import type { GroundMend } from './groundFineLayout';
import type { WearStrip } from './yardLaneWear';
import type { PlanPoint } from './yardGroundLayout';

/** Bay middles (`TRAILER_DROP_YARD.bayLines` at world x -78), and how much each is used. */
export const DROP_BAYS = [
  { x: -84, use: 0.35 },
  { x: -78, use: 1 },
  { x: -72, use: 0.65 },
] as const;
const DRAIN_Z = 49.2;

const line = (from: PlanPoint, to: PlanPoint, steps: number): PlanPoint[] =>
  Array.from({ length: steps + 1 }, (_, i): PlanPoint => {
    const t = i / steps;
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  });

/** A blot that has spread and dried: darkest in its middle, fading all round. */
const blot = (x: number, z: number, long: number, wide: number, strength: number): WearStrip => ({
  points: line([x - 0.1 * long, z - long / 2], [x + 0.08 * long, z + long / 2], 8),
  width: wide,
  soft: wide * 0.42,
  tone: 0.008,
  strength,
  broken: 0.35,
  tapered: true,
});

export function dropYardWear(): WearStrip[] {
  const strips: WearStrip[] = [];
  // The ground of each bay first, so that it can be told from its neighbours from the
  // drivers' eye height, where single marks lie too flat to see.
  for (const [x, width, soft, tone, strength, broken, from, to] of [
    [-84, 5.7, 0.35, 0.2, 0.62, 0.3, 20.8, 48.4],
    [-78, 1.5, 0.6, 0.01, 0.62, 0.4, 22, 48.4],
    [-72, 5.5, 0.03, 0.013, 0.62, 0.08, 28.4, 48.1],
  ] as const)
    strips.push({ points: line([x, from], [x, to], 26), width, soft, tone, strength, broken });
  for (const { x, use } of DROP_BAYS) {
    // The trailers' twin tyres, backed in on the same two lines each time.
    for (const side of [-0.96, 0.96])
      strips.push({
        points: line([x + side, 21.6], [x + side * 1.02, 52.6], 26),
        width: 0.74,
        soft: 0.2,
        tone: 0.15,
        strength: 0.08 + 0.44 * use * use,
        broken: 0.4,
        tapered: true,
      });
    // Rubber dragged sideways where the tractor swings out of the mouth.
    for (const side of [-0.8, 0.9])
      strips.push({
        points: Array.from({ length: 13 }, (_, i): PlanPoint => {
          const t = i / 12;
          return [x + side + 5.2 * t * t, 46.5 + 8.6 * t - 1.6 * t * t];
        }),
        width: 0.34,
        soft: 0.12,
        tone: 0.012,
        strength: 0.42 * use,
        broken: 0.75,
        tapered: true,
      });
    // Oil under a standing tractor's engine and gearbox, and grease off its coupling.
    strips.push(blot(x + 0.15, 43.4, 2.6, 1.25, 0.78 * use));
    strips.push(blot(x - 0.3, 44.9, 1.1, 0.7, 0.9 * use));
    strips.push(blot(x + 0.1, 39.6, 1.5, 0.8, 0.5 * use));
  }
  // The bay nobody uses: a dull green-black bloom, thickest against the kerb.
  for (const [x, width, strength] of [
    [-86.4, 1.6, 0.6],
    [-84, 1.3, 0.45],
  ] as const)
    strips.push({
      points: line([x, 21], [x, 45], 16),
      width,
      soft: width * 0.4,
      tone: [0.034, 0.048, 0.02],
      strength,
      broken: 0.8,
      tapered: true,
    });
  // Dirt washed down to the north kerb, where the ground falls away behind the wheel stops.
  strips.push({
    points: line([-87.4, 21], [-68.6, 21], 18),
    width: 1.5,
    soft: 0.6,
    tone: 0.022,
    strength: 0.5,
    broken: 0.5,
  });
  // The slot drain across the mouths: a concrete channel, damp ground beside it, a black slot.
  const across = line([-87.7, DRAIN_Z], [-68.3, DRAIN_Z], 40);
  for (const [width, soft, tone, strength, broken] of [
    [1.9, 0.8, 0.02, 0.32, 0.4],
    [0.44, 0.015, 0.115, 0.85, 0.3],
    [0.15, 0.012, 0.006, 0.95, 0.25],
  ] as const)
    strips.push({ points: across, width, soft, tone, strength, broken });
  return strips;
}

const mend = (
  kind: GroundMend['kind'],
  x: number,
  z: number,
  yaw: number,
  length: number,
  width: number,
  tone: number,
  opacity: number
): GroundMend => ({ kind, x, z, yaw, length, width, tone, opacity });

/** The two older bays only: one patch, one crack and one old seal. */
export const DROP_YARD_MENDS: readonly GroundMend[] = [
  mend('patch', -83.6, 39.4, 0.02, 4.2, 2.2, 1.3, 0.86),
  mend('crack', -80.4, 33.4, -0.25, 5.6, 0.6, 1, 0.85),
  mend('seal', -84.4, 28.2, 1.25, 4.8, 0.5, 1, 0.7),
];
