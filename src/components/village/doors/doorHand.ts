/**
 * A hand on the door (C15): the nearer one takes hold as somebody reaches it, goes with
 * the leaf while it can, and lets go. A function of the hour alone, so it stands still in
 * a pause and runs back in a rewind. Metres in the person's own frame: +z ahead, +x to
 * their left, y from the floor they stand on.
 */
import {
  DOORWAYS,
  HOURS_PER_SECOND,
  passageOpen,
  type Passage,
} from '../../../simulation/doorways';
import type { CommunityPose } from '../../../simulation/communityLife';
import { artOn } from '../../../runtime/artSwitches';
import { createFlourTestState, type FlourTestCue } from '../../workers/flourTest';
import { flatHand, grasp, RESTING_ARM } from '../../workers/postJobs';

const WIDE = 1.62;
const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t: number) => {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
};

export const createDoorCue = (): FlourTestCue => ({
  state: createFlourTestState(),
  seconds: 0,
  weight: 0,
  fromBody: true,
});

/** Where the handle is in the doorway's frame with the leaf `open`, on the side somebody stands. */
export function handleAt({ door, out }: Passage, open: number): [x: number, y: number, z: number] {
  const pair = door.hung === 'pair';
  // Of a pair, the right leaf as they come out: its hinge is on the left from outside.
  const hinge = door.hung === 'left' || (pair && out) ? -1 : 1;
  const reach = (pair ? door.width / 2 : door.width) - 0.07;
  const face = out ? -0.05 : 0.1;
  const a = (pair ? 1.5 : WIDE) * open;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [hinge * (door.width / 2 - reach * c - face * s), 1, face * c - reach * s];
}

/** Steps the hand for somebody's passages; undefined while there is no door in reach. */
export function reachForDoor(
  cue: FlourTestCue,
  passages: readonly Passage[],
  pose: CommunityPose,
  yaw: number,
  hour: number
): FlourTestCue | undefined {
  for (const passage of passages) {
    if (passage.door.powered || hour < passage.stands || hour > passage.shuts) continue;
    const open = passageOpen(passage, hour);
    const [dx, dy, dz] = handleAt(passage, open);
    const { foot, yaw: turn } = passage.door;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const x = foot[0] + dx * c + dz * s - pose.position[0];
    const y = foot[1] + dy - pose.position[1];
    const z = foot[2] - dx * s + dz * c - pose.position[2];
    const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
    const left = x * cy - z * sy;
    const ahead = x * sy + z * cy;
    const hand = left > 0 ? 1 : -1;
    // From the shoulder: past an arm's length, or behind them, they let it swing.
    const away = Math.hypot(left - hand * 0.18, ahead);
    // On the handle a moment before the leaf moves.
    const since = (hour - passage.opens) / HOURS_PER_SECOND + 0.4;
    const weight =
      ease(since / 0.38) * (1 - ease((away - 0.6) / 0.16)) * ease((ahead + 0.05) / 0.2);
    if (weight <= 0.001) return undefined;
    cue.weight = weight;
    cue.seconds = since;
    // C5: the hand that has nothing to do with the door keeps what it carries.
    if (artOn('C5')) cue.left = hand > 0 ? undefined : 0;
    // A push is a flat hand on the plate; a pull is a fist round the bar or the knob.
    const grip = passage.out
      ? grasp([left, y, ahead], [0, hand, 0], [-hand * 0.5, 0, 0.86], 0.8)
      : flatHand([left, y + 0.04, ahead - 0.02], [-hand * 0.12, 0.92, 0.3], [0, 0, 1], 0.12);
    const rest = RESTING_ARM[hand > 0 ? 'right' : 'left'];
    const { state } = cue;
    for (const [to, from] of [
      [hand > 0 ? state.left : state.right, grip],
      [hand > 0 ? state.right : state.left, rest],
    ] as const)
      [to.x, to.y, to.z, to.fx, to.fy, to.fz, to.px, to.py, to.pz, to.curl] = from;
    state.lean = passage.out ? 0.02 : 0.1;
    state.twist = hand * -0.12;
    state.lookYaw = Math.max(-0.5, Math.min(0.5, Math.atan2(left, ahead) * 0.5));
    state.lookPitch = 0.12;
    return cue;
  }
  return undefined;
}

/** For the tests: every door somebody opens by hand. */
export const HAND_DOORS = Object.values(DOORWAYS).filter((d) => !d.powered && d.hung !== 'none');
