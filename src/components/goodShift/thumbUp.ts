/**
 * A thumb up (art entry C14): the dock hand sees the lorry off. The eyes go to the cab as
 * it moves, the hand leaves the page with the second note and goes up beside the shoulder
 * with the thumb out of it, opens into two waves as the lorry draws away, and goes back to
 * the page. The board stays where he reads it and his feet stay where they are.
 *
 * Plain numbers in his own frame, as `market/marketHands.ts` has them: +z ahead, +x to his
 * left, y from the ground. The hand travels from grip to grip, never from one bent wrist
 * to another, so the forearm leads all the way.
 */
import { DOCK_THANKS, THUMB } from '../../simulation/goodShift/dockThanks';
import { bump, follow, wave, type Grip, type Row } from '../market/marketHands';
import type { FlourTestCue } from '../workers/flourTest';

/** Over the page, where the writing hand leaves it and comes back to it. */
const PAGE: Grip = [-0.11, 1.2, 0.35, 0.8, -0.15, 0.55, 0.1, -0.95, -0.3, 0.2];
/** The fist beside the shoulder, turned out until its fingers show under the thumb; end on it reads as a raised finger. */
const UP: Grip = [-0.42, 1.62, 0.28, -0.31, 0.62, 0.57, 0.62, -0.03, 0.66, 0.8];
/** Open over the shoulder, the palm to the lorry. */
const OPEN: Grip = [-0.42, 1.83, 0.2, -0.04, 0.99, 0.1, 0.08, -0.1, 0.99, 0.08];
/** On the way down, before the elbow folds. */
const DOWN: Grip = [-0.32, 1.42, 0.36, 0.42, 0.42, 0.8, 0.55, -0.6, 0.1, 0.16];

const { from, until } = THUMB;
/** The arm is up for the thumb until this second, and then waves. */
const OPENS = from + 2.05;
const HAND: readonly Row[] = [
  [from, PAGE],
  [from + 0.75, UP],
  [OPENS, UP],
  [OPENS + 0.5, OPEN],
  [until - 0.75, OPEN],
  [until - 0.35, DOWN],
  [until, PAGE],
];

const { atan2, hypot, max, min } = Math;

/** Lays the seconds of the goodbye on his cue. Returns whether he has looked up from his papers for it. */
export function thumbUp(
  cue: FlourTestCue,
  who: { readonly at: readonly [number, number, number]; readonly yaw: number },
  tall: number
): boolean {
  const { since, x, y, z } = DOCK_THANKS;
  if (since < 0) {
    cue.right = cue.eyes = cue.thumb = cue.offPage = 0;
    cue.posed = -1;
    return false;
  }
  const { state } = cue;
  const dx = x - who.at[0];
  const dz = z - who.at[2];
  const turn = atan2(dx, dz) - who.yaw;
  const aim = atan2(Math.sin(turn), Math.cos(turn));
  const { right } = state;
  follow(right, HAND, since);
  const waving = bump(since, OPENS + 0.35, until - 0.75, 0.3);
  const swing = wave(since - OPENS - 0.35, 0.86) * waving;
  right.x += 0.1 * swing;
  right.fx += 0.42 * swing;
  // The thumb goes out toward the lorry with a push, once, and the whole arm gives.
  const push = bump(since, from + 0.7, from + 1.35, 0.3);
  right.y = (right.y + 0.05 * push) * tall;
  right.z += 0.05 * push;
  // The arm goes round toward the lorry, as far as it can without the feet.
  const round = bump(since, from + 0.1, until - 0.1, 0.6) * max(-0.6, min(0.3, aim));
  const [c, s] = [Math.cos(round), Math.sin(round)];
  [right.x, right.z] = [right.x * c + right.z * s, right.z * c - right.x * s];
  [right.fx, right.fz] = [right.fx * c + right.fz * s, right.fz * c - right.fx * s];
  [right.px, right.pz] = [right.px * c + right.pz * s, right.pz * c - right.px * s];
  cue.offPage = bump(since, from - 0.3, until + 0.3, 0.3);
  // All the way his from the moment it leaves the page: what is blended is the page alone.
  cue.right = cue.offPage > 0 ? 1 : 0;
  // No further than this: the fingers lie loosely round, as a hand held up to be seen has them.
  cue.thumb = 0.7 * bump(since, from + 0.35, OPENS + 0.3, 0.3);
  cue.eyes = bump(since, 0.25, until + 0.5, 0.5);
  state.lookYaw = max(-0.95, min(0.95, aim));
  // A nod to the cab with the thumb.
  state.lookPitch =
    atan2(who.at[1] + 1.59 * tall - y, max(2, hypot(dx, dz))) +
    0.17 * bump(since, from + 0.8, from + 1.4, 0.27);
  // With less motion he is posed again only when this changes.
  cue.posed = Math.round(since * 2);
  return cue.eyes > 0;
}
