/**
 * TWO PEOPLE WITH SOMETHING TO SETTLE (art step endYard): the fitter tells the clerk what is up
 * with the tyre deck behind him, one hand on his hip and the other doing the talking; the clerk
 * writes it down (that is his own stock count, `yardCrew.ts`) and looks up and nods.
 *
 * A pose follows from the second of the talk alone, so one hour is always one picture.
 */
import { YARD_TALK_SECONDS } from '../../simulation/yardCrew';
import { bump, follow, put, type Grip, type Row } from '../market/marketHands';
import { createBearing, type WorkerBearing } from '../workers/bearing';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import type { WorkerMotionState } from '../workers/workerTypes';

/** The person's own frame: +x to their left, +z ahead. A place, the fingers' way, the palm's, a curl. */
const HIP: Grip = [0.215, 1.02, -0.02, -0.28, -0.3, -0.9, -0.86, -0.1, 0.34, 0.35];
const OPEN: Grip = [-0.25, 1.12, 0.34, 0.16, 0.16, 0.97, 0.5, 0.86, -0.1, 0.28];
const WEIGH: Grip = [-0.3, 1.2, 0.3, 0.05, 0.3, 0.95, 0.62, 0.77, -0.1, 0.2];
const DOWN: Grip = [-0.22, 1.05, 0.33, 0.2, -0.05, 0.98, 0.35, -0.92, 0, 0.25];
const BEHIND: Grip = [-0.5, 1.3, 0.1, -0.86, 0.22, -0.18, 0.1, -0.7, 0.7, 0.45];
const TALKS: readonly Row[] = [
  [0, DOWN],
  [2.6, OPEN],
  [3.4, WEIGH],
  [4.2, OPEN],
  [5.4, DOWN],
  [6.2, OPEN],
  [7.6, WEIGH],
  [10.4, WEIGH],
  [11.4, OPEN],
  [13, BEHIND],
  [15.6, BEHIND],
  [16.8, OPEN],
  [18.2, DOWN],
  [19.2, OPEN],
  [YARD_TALK_SECONDS, DOWN],
];

export interface YardTalk {
  readonly cue: FlourTestCue;
  readonly bearing: WorkerBearing;
}
export const createYardTalk = (): YardTalk => ({
  cue: { state: createFlourTestState(), seconds: 0, weight: 0, fromBody: true, eyes: 0 },
  bearing: createBearing(),
});

/** Lays the talk on a motion: `into` seconds of it, or -1 while they are about their rounds. */
export function talkInYard(
  talk: YardTalk,
  motion: WorkerMotionState,
  who: 'tells' | 'writes',
  into: number
): void {
  const at = into < 0 ? 0 : bump(into, 1.1, YARD_TALK_SECONDS - 0.6, 0.9);
  if (at <= 0) {
    motion.labTest = undefined;
    motion.bearing = undefined;
    return;
  }
  const { cue, bearing } = talk;
  motion.bearing = bearing;
  bearing.look = at;
  if (who === 'tells') {
    motion.labTest = cue;
    cue.seconds = cue.posed = into;
    cue.weight = at;
    put(cue.state.left, HIP, HIP, 0);
    follow(cue.state.right, TALKS, into);
    // Over his shoulder at the tyre deck, and back to the clerk.
    const behind = bump(into, 12.2, 16.4, 0.9);
    bearing.yaw = -0.62 * behind;
    bearing.twist = -0.3 * behind + 0.07 * Math.sin(into * 0.9);
    bearing.lean = 0.05 + 0.03 * Math.sin(into * 1.3);
    bearing.side = 0.045 * at;
    bearing.pitch = 0.04;
    bearing.nod = 0.09 * bump(into, 6.4, 7.2, 0.35) + 0.08 * bump(into, 17.4, 18.2, 0.35);
    bearing.smile = 0.25 * bump(into, 18, 23, 1);
    return;
  }
  // Eyes on the page, up at him between the lines, a nod when he has done.
  const up = Math.max(bump(into, 7.2, 11.6, 0.6), bump(into, 17, 22.4, 0.6));
  bearing.look = at * up;
  bearing.pitch = 0;
  bearing.yaw = 0;
  bearing.side = -0.04 * at;
  bearing.twist = 0.05 * Math.sin(into * 0.7);
  bearing.nod =
    0.14 * bump(into, 10.4, 11.1, 0.3) +
    0.16 * bump(into, 18.6, 19.3, 0.3) +
    0.12 * bump(into, 19.6, 20.2, 0.28);
  bearing.smile = 0.3 * bump(into, 18, 23, 1);
}
