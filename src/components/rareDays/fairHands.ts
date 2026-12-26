/** Hands at the fair (art E18): riding, watching, pointing, throwing a ring. No state. */
import type { FlourTestState } from '../workers/flourTest';
import { SIDE, bump, ease, follow, mirror, put, wave, type Grip } from '../market/marketHands';
import { WRAPPED_BAR } from '../workers/workerPose';
import { FOLD_L, FOLD_R } from '../workers/waitingHabits';

// ---- The roundabout's own motion --------------------------------------------------------
/** Seconds of a ride and of the wait for the next, of getting up to speed, and of one turn. */
const TURN = { round: 104, ride: 78, ease: 9, once: 9.6 } as const;
const FULL = (Math.PI * 2) / TURN.once;
const ONE_RIDE = FULL * (TURN.ride - TURN.ease);
/** How far it has gone round, radians: it starts gently, runs, and comes to rest. */
export function rideAngle(seconds: number): number {
  const { round, ride, ease: gentle } = TURN;
  const rides = Math.floor(seconds / round);
  const t = Math.min(seconds - rides * round, ride);
  const up = Math.min(t, gentle);
  const down = Math.max(0, t - (ride - gentle));
  const level = t - up - down;
  return (
    rides * ONE_RIDE +
    FULL * ((up * up) / (2 * gentle) + level + down - (down * down) / (2 * gentle))
  );
}
/** Up and down with the crank above: near two and a half times to a turn. */
export const rideRise = (angle: number, phase: number): number =>
  Math.sin(angle * 2.4 + phase * Math.PI * 2);

/** Where a rider sits on their horse, from its pole: towards its tail, and towards the middle of
 * the ride. They face outward, so the pole stands at their right side. */
export const SITS = { behind: 0.19, in: 0.06 } as const;
/** The poles' brass, metres from the middle to the skin. */
const BRASS = 0.021;
/** The fist closed on it at the waist, from outside, the elbow behind. */
const POLE: Grip = [
  -SITS.behind - BRASS - WRAPPED_BAR.out,
  0.74,
  SITS.in - WRAPPED_BAR.along,
  0,
  0,
  1,
  1,
  0,
  0,
  2,
];
const KNEE: Grip = [0.13, 0.585, 0.31, -0.15, -0.25, 0.95, 0, -1, -0.2, 0.25];
const WAVES: Grip = [0.36, 1.5, 0.22, -0.05, 0.98, 0.1, 0, 0.1, 1, 0.08];
/** Side-saddle, one hand on the brass. */
export function riderHands(own: number) {
  return (out: FlourTestState, seconds: number) => {
    const t = (seconds + own * 31) % 31;
    put(out.right, POLE, POLE, 0);
    put(out.left, KNEE, KNEE, 0);
    const waves = bump(t, 6, 10.5, 0.7) * (own > 0.35 ? 1 : 0);
    ease(out.left, WAVES, waves);
    out.left.x += 0.07 * waves * wave(t, 0.75);
    out.lean = 0.03 + 0.03 * wave(seconds + own * 7, 4.1);
    out.twist = 0;
    out.lookYaw = -0.5 * bump(t, 13, 20, 1.1) + 0.35 * bump(t, 23, 28, 1);
    out.lookPitch = 0.12 + 0.06 * waves;
  };
}

const POINTS: Grip = [-0.24, 1.36, 0.52, -0.1, 0.12, 0.98, 0, -1, 0.1, 0.35];
const HIPS: Grip = [-0.2, 0.98, 0.02, 0.45, -0.35, 0.6, -0.6, 0, -0.7, 0.3];
const CLASP: Grip = [-0.03, 0.93, 0.19, 0.75, -0.4, 0.35, 0, -0.1, -1, 0.35];
// The same on the other side.
const SIDE_TOO = mirror(SIDE);
const CLASP_TOO = mirror(CLASP);
const HIPS_TOO = mirror(HIPS);
const WAVES_TOO = mirror(WAVES);
export type Watching = 'points' | 'folded' | 'clasped' | 'waves' | 'hips';
/** Somebody who stands and looks, with a word now and then to a neighbour on one side. */
export function watcherHands(kind: Watching, own: number, beside: -1 | 0 | 1) {
  return (out: FlourTestState, seconds: number) => {
    const t = (seconds + own * 27) % 27;
    const says = bump(t, 9, 16, 1.1);
    const now = bump(t, 2, 7, 1);
    put(out.right, SIDE, SIDE, 0);
    put(out.left, SIDE_TOO, SIDE_TOO, 0);
    if (kind === 'folded') {
      put(out.right, FOLD_R, FOLD_R, 0);
      put(out.left, FOLD_L, FOLD_L, 0);
    } else if (kind === 'clasped' || kind === 'points') {
      put(out.right, CLASP, CLASP, 0);
      put(out.left, CLASP_TOO, CLASP_TOO, 0);
      out.left.y -= 0.025;
    } else if (kind === 'hips') {
      put(out.right, HIPS, HIPS, 0);
      put(out.left, HIPS_TOO, HIPS_TOO, 0);
    }
    if (kind === 'points') ease(out.right, POINTS, now);
    if (kind === 'waves') {
      ease(out.right, WAVES_TOO, now);
      out.right.x += 0.08 * now * wave(t, 0.8);
    }
    out.lean = 0.02;
    out.twist = 0.1 * beside * says;
    out.lookYaw = 0.75 * beside * says + 0.2 * wave(seconds + own * 40, 9.6) * (1 - says);
    out.lookPitch = 0.02 + 0.05 * says * wave(t, 2.2);
  };
}
const HOLDS: Grip = [0.15, 1.02, 0.28, -0.3, 0, 0.92, 0, -1, 0, 0.6];
const READY: Grip = [-0.16, 1.1, 0.3, 0.1, -0.1, 0.98, 0, -1, 0, 0.6];
const BACK: Grip = [-0.26, 1.02, 0.12, -0.05, -0.5, 0.75, 0, -0.9, -0.3, 0.6];
const THROWN: Grip = [-0.12, 1.3, 0.55, 0.05, 0.15, 0.98, 0, -1, 0.1, 0.12];
const THROW: readonly (readonly [number, Grip])[] = [
  [0, READY],
  [1.2, READY],
  [1.9, BACK],
  [2.5, READY],
  [3.1, BACK],
  [3.5, THROWN],
  [4.6, THROWN],
  [6.4, READY],
  [9, READY],
];
/** Swings a ring twice and lets it go; then takes another from the counter. */
export function throwerHands(out: FlourTestState, seconds: number) {
  const t = seconds % 9;
  put(out.left, HOLDS, HOLDS, 0);
  put(out.right, READY, READY, 0);
  follow(out.right, THROW, t);
  out.lean = 0.05 + 0.08 * bump(t, 3.1, 4.6, 0.4);
  out.twist = -0.1 * bump(t, 1.5, 3.3, 0.5);
  out.lookYaw = 0;
  out.lookPitch = 0.12;
}
/** On the footplate: a hand on the regulator, a rag in the other. */
const REGULATOR: Grip = [-0.2, 1.1, 0.33, 0.2, 0, 0.95, 0, -1, 0, 0.7];
export function driverHands(out: FlourTestState, seconds: number) {
  const t = seconds % 21;
  put(out.right, REGULATOR, REGULATOR, 0);
  put(out.left, HIPS_TOO, HIPS_TOO, 0);
  out.right.y += 0.02 * bump(t, 3, 5, 0.6);
  out.lean = 0.05;
  out.twist = 0.15 * bump(t, 9, 18, 1.4);
  out.lookYaw = 0.9 * bump(t, 9, 18, 1.4);
  out.lookPitch = 0.1;
}
