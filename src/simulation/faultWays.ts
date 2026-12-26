/**
 * THE ENGINEER'S WAY TO A FAULT (A21).
 *
 * Every way keeps to floor that is kept clear, today and with the fuller hall of
 * the other entries (banks of three mills, the flour lab, the old machinery):
 * - a mill: along the engineer's own lane in front of the pads (z 34.9), to the
 *   near side of the mill, so they never pass its operator or the alert lamp, and
 *   no nearer than looking on takes: only the mill's own hand stands right at it (C1);
 * - a sifter: over the mill pad in the gap west of rm-102 (x -18.5), stepping up
 *   on to it and down again, and along the clear strip under the gallery's edge;
 * - a packer: round by the crews' west aisle, past the end of the barrier, and
 *   between the packing crews' two lanes (z -5.2 and -6.4) to the front of the pad,
 *   and along it in front of whoever is vacuuming there (B4).
 *
 * Working if `hallRoutes.test.tsx` walks every one without touching anything.
 */
import { PACKING_VACUUM_ON } from '../constants/packingVacuum';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';

/** A21: ways round the hall's and the shelter's things. Read here and not in
 * `communityLife.ts`, whose every quoted word is a task to translate. */
export const CLEAR_WAYS = artOn('A21');

export interface FaultWay {
  readonly points: number[][];
  readonly length: number;
  /** The yaw they look at the machine with. */
  readonly turn: number;
}

/** The engineer's own lanes (`millLoop` in communityLife.ts): along the mills, and down the west side. */
const FRONT_LANE = 34.9;
const WEST_LANE = -31.6;
const MILL_GAP = -18.5;
/** Between the hose reels on the gallery's posts (out to z 25.85) and the mills' pad (from z 26.5). */
const UNDER_GALLERY = 26.27;
const BETWEEN_PACKING_LANES = -5.8;
// ART B4: the one lane at z -8.7 goes when B4 is on for good.
const PACKING_FRONT = PACKING_VACUUM_ON ? -8.85 : -8.7;
/** From the crash hoop by the scale on: 0.7 m from the packer at work with the vacuum (z -9.05). */
const PAST_THE_VACUUM = PACKING_VACUUM_ON ? -8.35 : PACKING_FRONT;
/** How close to a mill's middle somebody looks on. */
const MILL_VIEW = 1.9;

export function faultWays(home: readonly [number, number]): Map<string, FaultWay> {
  const ways = new Map<string, FaultWay>();
  const [hx, hz] = home;
  const add = (id: string, turn: number, ...rest: number[][]) => {
    const points = [[hx, hz], [hx, FRONT_LANE], ...rest];
    let length = 0;
    for (let i = 1; i < points.length; i += 1)
      length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    ways.set(id, { points, length, turn });
  };
  const { rollerMills, sifters, packers } = SITE_LAYOUT.machines;
  for (const { id, position } of rollerMills) {
    const [x, , z] = position;
    if (x === hx) continue; // The engineer's own mill: they are already at it.
    const near = Math.sign(hx - x) * 1.6;
    const at = Math.max(hz, z + MILL_VIEW);
    add(id, Math.atan2(-near, z - at), [x + near, FRONT_LANE], [x + near, at]);
  }
  for (const { id, position } of sifters)
    add(
      id,
      Math.PI,
      [MILL_GAP, FRONT_LANE],
      [MILL_GAP, UNDER_GALLERY],
      [position[0], UNDER_GALLERY]
    );
  for (const { id, position } of packers)
    add(
      id,
      Math.PI,
      [WEST_LANE, FRONT_LANE],
      [WEST_LANE, BETWEEN_PACKING_LANES],
      [-14.5, BETWEEN_PACKING_LANES],
      [-14.5, PACKING_FRONT],
      ...(PACKING_VACUUM_ON
        ? [
            [-10.6, PACKING_FRONT],
            [-9.9, PAST_THE_VACUUM],
          ]
        : []),
      [position[0], PAST_THE_VACUUM]
    );
  return ways;
}
