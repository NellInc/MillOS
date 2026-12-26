/** What a delivery adds to the baker the roster has placed (art entry C13). */
import { BAKER_STAND, LOAF_ON } from '../../constants/loafPlaces';
import type { CommunityPerson, CommunityPose } from '../../simulation/communityLife';
import {
  bakerPart,
  flourHasCome,
  LOAF_NOW,
  loafStory,
  type BakerPart,
} from '../../simulation/loafTrail';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { bakerHands } from './loafHands';

/**
 * The baker's hands from the flour's coming until the day is over: at the counter's
 * edge, moving a tray, serving. Undefined before (C1 has them wait, and be glad) and
 * on the way to the counter.
 */
export type LoafWork = (pose: CommunityPose, hour: number, yaw: number) => FlourTestCue | undefined;

/** Seconds of C1's cheer. */
const GLAD = 5;

export function loafBaker(person: CommunityPerson): LoafWork | null {
  if (!LOAF_ON || person.id !== 'village-baker') return null;
  const part: BakerPart = { does: null, second: 0 };
  const cue: FlourTestCue = {
    state: createFlourTestState(),
    seconds: 0,
    weight: 1,
    fromBody: true,
    bare: true,
  };
  const [x, , z] = BAKER_STAND.stand;
  return (pose, hour) => {
    bakerPart(LOAF_NOW.second, LOAF_NOW.arrival, part);
    const there = Math.hypot(pose.position[0] - x, pose.position[2] - z) < 0.1;
    const glad = LOAF_NOW.second - (flourHasCome() ? loafStory().delivered + GLAD : Infinity);
    if (!there || !(glad > 0)) return undefined;
    bakerHands(cue.state, part.does, part.second, hour);
    cue.weight = Math.min(1, glad / 1.2);
    cue.seconds = part.second;
    cue.posed = part.does ? part.second : -1;
    return cue;
  };
}
