/** Whoever sits at the pub's table eats the bread on it (art entry C13, `simulation/pubBread.ts`). */
import * as THREE from 'three';
import { LOAF_ON, PUB_TABLE } from '../../constants/loafPlaces';
import type { CommunityPerson } from '../../simulation/communityLife';
import {
  biteAt,
  bitesIn,
  createPubBread,
  PUB_SITTER,
  pubBreadAt,
  TEAR,
} from '../../simulation/pubBread';
import { bump, ease, mirror, put, wave, type Grip } from '../market/marketHands';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import type { LoafWork } from './loafBaker';
import { LOAF, TORN } from './loafThings';

/** The table's loaf as it is now, and the piece in the hand, in the world. */
export const PUB_BREAD = {
  torn: 0,
  /** Share of the piece that is left; 0 is none in the hand. */
  piece: 0,
  x: 0,
  y: 0,
  z: 0,
  /** How it lies there: its torn side out of the palm and to the thumb, its crown to the wrist. */
  tornSide: new THREE.Vector3(0, 1, 0),
  crown: new THREE.Vector3(0, 0, -1),
};
const [out, along] = [new THREE.Vector3(), new THREE.Vector3()];
/** The loaf on that table: its middle, along the table's edge, a little askew. */
export const PUB_SPOT = {
  x: PUB_TABLE.x - 0.165,
  y: PUB_TABLE.top,
  z: PUB_TABLE.z + 0.015,
  yaw: Math.PI / 2 + 0.09,
} as const;

/** Palms down on the thighs. */
const THIGH: Grip = [-0.105, 0.64, 0.34, 0.14, -0.12, 0.98, 0, -1, -0.1, 0.24];
/** The piece before the chest, in the fingers, and at the mouth. */
const HOLDS: Grip = [-0.12, 0.92, 0.32, 0.62, 0.2, 0.76, 0.18, 0.88, -0.42, 0.62];
const MOUTH: Grip = [-0.085, 1.085, 0.24, 0.6, 0.6, 0.53, 0.02, 0.66, -0.75, 0.48];
const leftThigh = mirror(THIGH);
const smooth = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

export function loafEater(person: CommunityPerson): LoafWork | null {
  if (!LOAF_ON || person.id !== PUB_SITTER) return null;
  const now = createPubBread();
  const cue: FlourTestCue = {
    state: createFlourTestState(),
    seconds: 0,
    weight: 1,
    fromBody: true,
    bare: true,
  };
  const { state } = cue;
  const pulls: number[] = [0, 0, 0, 0.1, -0.55, 0.83, 0.25, -0.8, -0.5, 0.6];
  return (pose, hour, yaw) => {
    pubBreadAt(hour, now);
    PUB_BREAD.torn = now.torn;
    PUB_BREAD.piece = 0;
    if (now.second < 0 || !pose.visible) return undefined;
    const { second, seconds, piece } = now;
    const [px, , pz] = pose.position;
    // The loaf's torn end, in the sitter's own frame: they face the table squarely.
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const end = -LOAF.long / 2 + TORN * (piece + 0.5);
    const [dx, dz] = [
      PUB_SPOT.x + end * Math.cos(PUB_SPOT.yaw) - px,
      PUB_SPOT.z - end * Math.sin(PUB_SPOT.yaw) - pz,
    ];
    const [ex, ez] = [dx * c - dz * s, dx * s + dz * c];
    const over = smooth(second, 0, TEAR.reaches) * (1 - smooth(second, TEAR.comes, TEAR.back));
    const tug = smooth(second, TEAR.reaches, TEAR.comes);
    pulls[0] = ex - 0.05 * tug;
    pulls[1] = PUB_SPOT.y + 0.1 + 0.03 * tug;
    pulls[2] = ez - 0.03 - 0.03 * tug;
    put(state.right, THIGH, THIGH, 0);
    put(state.left, leftThigh, leftThigh, 0);
    state.twist = 0;
    state.lean = 0.02;
    state.lookYaw = 0.35 * wave(second, 47) + 0.2 * wave(second, 19);
    state.lookPitch = 0.02;

    const bites = bitesIn(seconds);
    const eaten = biteAt(bites - 1) + 0.4;
    const holds =
      smooth(second, TEAR.comes, TEAR.back) * (1 - smooth(second, eaten + 0.6, eaten + 2.6));
    ease(state.right, HOLDS, holds);
    state.right.y += 0.012 * wave(second, 5.3) * holds;
    let left = second >= TEAR.comes ? 1 : 0;
    let up = 0;
    for (let i = 0; i < bites; i++) {
      const at = biteAt(i);
      up = Math.max(up, bump(second, at - 1.5, at + 1.7, 1.1));
      // It is smaller when it comes down again: the mouth and the hand are over it then.
      if (second >= at) left = 1 - (i + 1) / bites;
    }
    ease(state.right, MOUTH, up);
    ease(state.right, pulls as unknown as Grip, over);
    state.lean += 0.42 * over + 0.05 * up;
    state.lookYaw *= 1 - Math.max(over, up);
    state.lookPitch += 0.4 * over + 0.16 * up;
    cue.weight = smooth(second, 0, 0.5) * (1 - smooth(second, seconds - 1.2, seconds));
    // The other hand comes to rest once they are down.
    cue.left = smooth(second, 1.5, 3);
    cue.seconds = cue.posed = second;

    PUB_BREAD.piece = left <= 0 ? 0 : 0.42 + 0.58 * left;
    const { right } = state;
    const [x, y, z] = [
      right.x + right.px * 0.05 + right.fx * 0.042,
      right.y + right.py * 0.05 + right.fy * 0.042,
      right.z + right.pz * 0.05 + right.fz * 0.042,
    ];
    PUB_BREAD.x = px + x * c + z * s;
    PUB_BREAD.y = pose.position[1] + y;
    PUB_BREAD.z = pz - x * s + z * c;
    out.set(right.px * c + right.pz * s, right.py, -right.px * s + right.pz * c).normalize();
    along.set(right.fx * c + right.fz * s, right.fy, -right.fx * s + right.fz * c).normalize();
    PUB_BREAD.tornSide.crossVectors(along, out).multiplyScalar(0.8).add(out);
    PUB_BREAD.crown.copy(along).negate();
    return cue;
  };
}
