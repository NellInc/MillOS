/**
 * THE LORRY LANE'S WORN DASHES (finPaving), down the middle of the way a lorry
 * drives: in past the weighbridge, round the island, and out again. They ran on
 * two straight rows from before the lane was curved, over islands and kerbs.
 *
 * Plan data in the shipping yard's frame; receiving is the same turned half round.
 * No React, no materials: `yardLaneWear.ts` lays them in its one mesh.
 */
import type { PlanPoint } from './yardGroundLayout';

export const LANE_DASH = { width: 0.17, length: 2.2, pitch: 5.6 } as const;
/** Old thermoplastic, linear: grey with rubber, warm where it has yellowed. */
export const LANE_DASH_TONE = [0.52, 0.5, 0.44] as const;

/** The middle between a lorry's wheels, in from the weighbridge and out to the road. */
const WAYS: readonly (readonly PlanPoint[])[] = [
  [
    [22.5, 92.2],
    [22.4, 89.4],
    [22, 86.6],
    [21.1, 83.8],
    [19.7, 81.2],
    [17.7, 78.8],
    [15.2, 76.9],
    [12.3, 75.7],
    [9.3, 75.1],
    [6.2, 75.1],
  ],
  [
    [3.6, 92.2],
    [6.4, 95.6],
    [9.2, 98.7],
    [12, 101.9],
    [14, 104.8],
  ],
];

const STEP = 0.275;

/** Each dash as a line of points, bent as the lane is there. */
export function yardLaneDashes(): PlanPoint[][] {
  return WAYS.flatMap((way) => {
    const marks = [0];
    for (let i = 1; i < way.length; i += 1)
      marks.push(marks[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
    const at = (s: number): PlanPoint => {
      let i = 1;
      while (i < way.length - 1 && marks[i] < s) i += 1;
      const t = (s - marks[i - 1]) / (marks[i] - marks[i - 1]);
      const [a, b] = [way[i - 1], way[i]];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    const dashes: PlanPoint[][] = [];
    const steps = Math.round(LANE_DASH.length / STEP);
    for (let s = 0; s + LANE_DASH.length <= marks[way.length - 1]; s += LANE_DASH.pitch)
      dashes.push(Array.from({ length: steps + 1 }, (_, k) => at(s + k * STEP)));
    return dashes;
  });
}

/**
 * THE WALKERS' CROSSING on the receiving side (endYard), from the yard to the foot of the
 * step-free ramp over the river (`RIVER_WALK`): broad bars, worn where the lorries roll.
 * In the shipping yard's frame like the dashes: the world is this turned half round.
 */
export const RIVER_CROSSING = { x: 6, from: 89.9, to: 101, halfLength: 1.45, bar: 0.56 } as const;

/** Each bar as a line of points across the walkers' way. */
export function riverCrossingBars(): PlanPoint[][] {
  const { x, from, to, halfLength, bar } = RIVER_CROSSING;
  const count = Math.floor((to - from - bar) / (2 * bar)) + 1;
  const first = (from + to) / 2 - (count - 1) * bar;
  return Array.from({ length: count }, (_, i) =>
    Array.from(
      { length: 11 },
      (__, k): PlanPoint => [x + halfLength * (k / 5 - 1), first + i * 2 * bar]
    )
  );
}

/** No dash is painted through the crossing. */
export const clearOfCrossing = (dash: readonly PlanPoint[]): boolean =>
  dash.every(
    ([x, z]) =>
      Math.abs(x - RIVER_CROSSING.x) > RIVER_CROSSING.halfLength + 0.4 || z < RIVER_CROSSING.from
  );
