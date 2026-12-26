/**
 * The hands of the canal's three people (ART E8boat), in each one's own frame as the
 * market's are (`market/marketHands.ts`): +z ahead, +x to their left, y from the ground.
 * What they hold is where it stands in the world now, so a hand stays on a beam that
 * moves. Nothing here keeps any state.
 */
import { CANAL_GATES, CANAL_LEVELS, CANAL_X, lockLeafAngle } from '../../constants/canalLockLayout';
import {
  BEAM_HOLD,
  CRANE,
  CRANES,
  STEERER_STAND,
  type CanalHand,
  type CrewPose,
} from '../../simulation/canalWork';
import type { CanalVoyageSample } from '../../simulation/canalVoyage';
import { bump, ease, mirror, put, wave, type Grip } from '../market/marketHands';
import type { FlourTestState } from '../workers/flourTest';
import { CRANK } from './canalCargoParts';
import { PADDLE_GEAR } from './canalLockGates';

const HANGS: Grip = [-0.25, 0.8, 0.05, 0.02, -0.99, 0.1, 1, 0, 0, 0.3];
const TOOL: Grip = [-0.26, 0.85, 0.1, 0, -0.97, 0.2, 1, 0, 0, 0.9];
const ON_HIP: Grip = [0.24, 1.02, 0.06, -0.6, -0.45, 0.62, -0.8, 0, -0.5, 0.35];
const LEFT_HANGS = mirror(HANGS);
/** The beam's top and its half thickness where the hands are, above the lockside. */
const BEAM = { middle: 0.94, half: 0.15 } as const;
/** The windlass: from the grip to its eye, across and along (`keeperThings.ts`), its arm shortened. */
export const WINDLASS = { short: 0.8, arm: 0.28, reach: 0.115 } as const;

interface Place {
  x: number;
  y: number;
  z: number;
}
const near: Place = { x: 0, y: 0, z: 0 };
/** A place in the world as this person has it. */
function toOwn({ walk }: CrewPose, x: number, y: number, z: number, out: Place = near): Place {
  const [dx, dz] = [x - walk.x, z - walk.z];
  const [sin, cos] = [Math.sin(walk.yaw), Math.cos(walk.yaw)];
  out.x = dx * cos - dz * sin;
  out.y = y - walk.y;
  out.z = dx * sin + dz * cos;
  return out;
}

const _grip: number[] = new Array(10).fill(0);
/** One grip, written over: the hands take their numbers from it at once. */
function grip(p: Place, f: readonly number[], palm: readonly number[], curl: number): Grip {
  _grip[0] = p.x;
  _grip[1] = p.y;
  _grip[2] = p.z;
  for (let i = 0; i < 3; i++) {
    _grip[3 + i] = f[i];
    _grip[6 + i] = palm[i];
  }
  _grip[9] = curl;
  return _grip as unknown as Grip;
}

const spindle: Place = { x: 0, y: 0, z: 0 };
/** The end of the paddle's square that is nearest this person, in their own frame. */
export function spindleEnd(side: -1 | 1, pose: CrewPose, open: number): Place {
  const angle = lockLeafAngle(open);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const along = PADDLE_GEAR.along - 0.055;
  // The gear stands on the side of the leaf that folds against the wall.
  const x = CANAL_X + side * (CANAL_GATES.heelX - along * cos + PADDLE_GEAR.off * sin);
  const z = CANAL_GATES.heels[pose.gate] + along * sin + PADDLE_GEAR.off * cos;
  toOwn(pose, x, PADDLE_GEAR.spindle, z, spindle);
  spindle.z -= PADDLE_GEAR.square;
  return spindle;
}

const FLAT = [0, 0.12, 0.99];
const OVER = [0, -0.42, 0.9];
const DOWN = [0, -0.92, -0.38];
const ROUND = [0.7, -0.2, 0.66];
const PALM_DOWN = [0, -1, 0];

export function crewHands(
  who: CanalHand,
  pose: CrewPose,
  voyage: CanalVoyageSample,
  tiller: number,
  hour: number,
  out: FlourTestState
) {
  const side = who === 'west' ? -1 : 1;
  const second = hour * 120;
  const t = (second + (who === 'east' ? 13 : 0)) % 31;
  const { act, grip: held, walk } = pose;
  const open = pose.gate ? voyage.upper : voyage.lower;
  out.twist = 0;
  // At rest, or on the way: the windlass in the right hand of whoever keeps the lock.
  put(out.right, who === 'steerer' ? HANGS : TOOL, who === 'steerer' ? HANGS : TOOL, 0);
  put(out.left, LEFT_HANGS, LEFT_HANGS, 0);
  if (pose.walking) {
    const beat = Math.sin(Math.PI * (walk.stride - walk.even)) * Math.min(1, walk.speed);
    out.right.z += (who === 'steerer' ? 0.17 : 0.1) * beat;
    out.left.z -= 0.17 * beat;
    out.left.y += 0.02 * Math.abs(beat);
    out.lean = walk.lean;
    out.lookYaw = walk.look;
    out.lookPitch = 0.08;
  } else {
    if (who !== 'steerer') ease(out.left, ON_HIP, bump(t, 4, 21, 1.1));
    // They look round for the boat, and now and then at the water.
    const p = toOwn(pose, voyage.x, CANAL_LEVELS.high, voyage.z);
    const bearing = Math.max(-1, Math.min(1, Math.atan2(p.x, p.z)));
    const watching = pose.aboard ? 0 : 1 - bump(t, 22, 30, 1.2);
    out.lean = 0.02;
    out.lookYaw = bearing * 0.9 * watching;
    out.lookPitch = 0.1 + 0.2 * (1 - watching);
  }
  if (act === 'steer') {
    // The end of the tiller, in the boat's frame and so in the steerer's.
    const [sin, cos] = [Math.sin(tiller), Math.cos(tiller)];
    near.x = 0.94 * sin - STEERER_STAND.x;
    near.y = 1.455 - STEERER_STAND.y;
    near.z = -6.12 + 0.94 * cos - STEERER_STAND.z;
    ease(out.right, grip(near, [0.34, -0.12, 0.93], PALM_DOWN, 0.7), held);
    // The other on the slide of the cabin's hatch.
    near.x = 0.22;
    near.y = 1.17;
    near.z = 0.33;
    ease(out.left, grip(near, [0, -0.08, 0.99], PALM_DOWN, 0.12), bump(t, 2, 24, 1.3) * held);
    out.lean = 0.02 + 0.03 * held;
    out.twist = 0.3 * Math.max(-1, Math.min(0, tiller / 0.5)) * held;
    const backing = voyage.speed < -0.05 ? 1 : 0;
    out.lookYaw =
      (backing ? 0.95 : 0.4 * wave(second, 17) + 0.25 * wave(second, 7.3)) * held - 0.5 * out.twist;
    out.lookPitch = voyage.leg === 'fill' || voyage.leg === 'empty' ? -0.12 : 0.04;
  } else if (act === 'push' || act === 'draw') {
    const angle = lockLeafAngle(open);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const pull = act === 'draw';
    const off = pull ? 0.03 : 0.07;
    for (const hand of [-1, 1] as const) {
      // The person's left is toward the beam's tail on one bank and its heel on the other.
      const along = BEAM_HOLD.along + 0.2 * hand;
      const x = CANAL_X + side * (CANAL_GATES.heelX + along * cos + off * sin);
      const z = CANAL_GATES.heels[pose.gate] - along * sin + off * cos;
      const y =
        CANAL_LEVELS.highCoping + BEAM.middle + (pull ? BEAM.half - 0.02 : BEAM.half + 0.025);
      const p = toOwn(pose, x, y, z);
      const to = p.x > 0 ? out.left : out.right;
      ease(to, pull ? grip(p, OVER, DOWN, 0.55) : grip(p, FLAT, PALM_DOWN, 0.3), held);
    }
    out.lean = (pull ? -0.13 : 0.26) * held;
    out.lookYaw = 0.25 * wave(second, 9) * held;
    out.lookPitch = (pull ? 0.12 : 0.2) * held;
  } else if (act === 'wind') {
    const end = spindleEnd(side, pose, open);
    near.x = end.x - WINDLASS.arm * Math.sin(pose.crank);
    near.y = end.y + WINDLASS.arm * Math.cos(pose.crank);
    near.z = end.z - WINDLASS.reach;
    ease(out.right, grip(near, ROUND, PALM_DOWN, 0.9), held);
    near.x = 0.24;
    near.y = CANAL_LEVELS.highCoping + BEAM.middle + BEAM.half - walk.y + 0.02;
    near.z = 0.42;
    ease(out.left, grip(near, [-0.1, -0.1, 0.98], PALM_DOWN, 0.2), held);
    out.lean = held * (0.14 - 0.05 * Math.cos(pose.crank));
    out.twist = held * 0.12 * Math.sin(pose.crank);
    out.lookYaw = -0.1 * held;
    out.lookPitch = 0.24 * held;
  } else if (act === 'crane') {
    const crane = who === 'steerer' ? 0 : 1;
    const { z, coping } = CRANES[crane];
    const p = toOwn(
      pose,
      CRANE.x + CRANK.arm * Math.sin(pose.crank),
      coping + CRANE.crank - CRANK.arm * Math.cos(pose.crank),
      z - CRANK.off - 0.09
    );
    ease(out.right, grip(p, ROUND, PALM_DOWN, 0.9), held);
    near.x = 0.21;
    near.y = 1.21;
    near.z = 0.56;
    ease(out.left, grip(near, [-0.1, 0, 0.99], PALM_DOWN, 0.3), held);
    out.lean = held * (0.2 - 0.07 * Math.cos(pose.crank));
    out.twist = held * 0.14 * Math.sin(pose.crank);
    // An eye on the load, up and round.
    out.lookYaw = held * 0.35;
    out.lookPitch = held * -0.18;
  }
}
