/**
 * ONE SIP (C4): the hand goes to the mug, lifts it, tips it at the lips and sets it down.
 * One movement for anybody seated with a mug in front of them.
 *
 * Plain numbers in the person's own frame, as the flour test has them: +z ahead, +x to
 * their left, y from the floor. The mug's way is authored and the hand follows from it, so
 * the fingers are at the handle at every moment; `heldMug` then draws the mug from the
 * hand as it really came out. Nothing here keeps any state.
 */
import type { TestHand } from './flourTest';

/** A mug: the middle of its foot, which way is up, and which way its handle points. */
export interface MugPose {
  x: number;
  y: number;
  z: number;
  ux: number;
  uy: number;
  uz: number;
  hx: number;
  hy: number;
  hz: number;
}
export const mugPose = (): MugPose => ({
  x: 0,
  y: 0,
  z: 0,
  ux: 0,
  uy: 1,
  uz: 0,
  hx: 1,
  hy: 0,
  hz: 0,
});

/** A thing held by a handle: the bar's place on it, and how far round it the hand comes. */
export interface HandleFit {
  /** Up the thing's own axis, and out along the handle, to the middle of the bar. */
  readonly up: number;
  readonly out: number;
  /** 0 the palm faces the thing, a quarter turn it lies along the handle. */
  readonly round: number;
}
export const MUG_HANDLE: HandleFit = { up: 0.048, out: 0.066, round: 0.6 };
/** Radius and height of a mug, for where its rim meets a lip. */
export interface MugRim {
  readonly r: number;
  readonly h: number;
}
const RIM: MugRim = { r: 0.04, h: 0.092 };
/** From the middle of the palm's bones to the middle of what the fingers close round. */
const HOLLOW = 0.03;

/** The person's side with the mug: 1 their left, -1 their right. */
export type Side = 1 | -1;

export const ramp = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

/** The hand that has a thing standing (or held) like this. */
export function gripOf(hand: TestHand, mug: MugPose, side: Side, fit: HandleFit = MUG_HANDLE) {
  const { ux, uy, uz, hx, hy, hz } = mug;
  // Ahead, past the handle: across both.
  const kx = side * (hy * uz - hz * uy);
  const ky = side * (hz * ux - hx * uz);
  const kz = side * (hx * uy - hy * ux);
  const c = Math.cos(fit.round);
  const s = Math.sin(fit.round);
  hand.px = -c * hx - s * kx;
  hand.py = -c * hy - s * ky;
  hand.pz = -c * hz - s * kz;
  hand.fx = -s * hx + c * kx;
  hand.fy = -s * hy + c * ky;
  hand.fz = -s * hz + c * kz;
  hand.x = mug.x + ux * fit.up + hx * fit.out - hand.px * HOLLOW;
  hand.y = mug.y + uy * fit.up + hy * fit.out - hand.py * HOLLOW;
  hand.z = mug.z + uz * fit.up + hz * fit.out - hand.pz * HOLLOW;
  hand.curl = 0.86;
}
/** The thing's foot, from where the middle of the palm has come to. The way it is turned
 * stays as `mug` has it. `held` is how far it has gone over to the hand: taking hold and
 * letting go never move it. */
export function heldAt(
  mug: MugPose,
  hand: TestHand,
  palm: { x: number; y: number; z: number },
  held: number,
  fit: HandleFit = MUG_HANDLE
) {
  mug.x += (palm.x + hand.px * HOLLOW - mug.ux * fit.up - mug.hx * fit.out - mug.x) * held;
  mug.y += (palm.y + hand.py * HOLLOW - mug.uy * fit.up - mug.hy * fit.out - mug.y) * held;
  mug.z += (palm.z + hand.pz * HOLLOW - mug.uz * fit.up - mug.hz * fit.out - mug.z) * held;
}

/** Standing at x, z on a table at `y`: the handle to the drinker's side and a little back. */
export function standMug(mug: MugPose, x: number, y: number, z: number, side: Side) {
  mug.x = x;
  mug.y = y;
  mug.z = z;
  mug.ux = mug.uz = mug.hy = 0;
  mug.uy = 1;
  mug.hx = side * 0.92;
  mug.hz = -0.39;
}

export interface Lips {
  readonly y: number;
  readonly z: number;
}
const TIPPED = 0.95;
/** Raise a standing mug: `lift` 0 on the table to 1 at the lips, `tip` 0 level to 1 drained. */
export function raiseMug(
  mug: MugPose,
  lips: Lips,
  side: Side,
  lift: number,
  tip: number,
  rim = RIM
) {
  if (lift <= 0) return;
  const angle = TIPPED * tip * lift + 0.16 * lift;
  const uy = Math.cos(angle);
  const uz = -Math.sin(angle);
  const x = side * 0.004;
  const y = lips.y - uy * rim.h - uz * rim.r;
  const z = lips.z - uz * rim.h + uy * rim.r;
  // Off the table first, and clear of its edge, then in to the face.
  const rise = Math.min(1, lift * 1.12);
  const near = lift * lift * (1.6 - 0.6 * lift);
  mug.x += (x - mug.x) * near;
  mug.y += (y - mug.y) * rise;
  mug.z += (z - mug.z) * near;
  mug.ux = 0;
  mug.uy = uy;
  mug.uz = uz;
  // The handle swings straight out to the side, square to the tip.
  mug.hx = side * (0.92 + 0.08 * lift);
  const back = -0.39 * (1 - lift);
  mug.hy = -back * uz;
  mug.hz = back * uy;
  const long = Math.hypot(mug.hx, mug.hy, mug.hz);
  mug.hx /= long;
  mug.hy /= long;
  mug.hz /= long;
}

/** Seconds of one sip, hand out to hand back. */
export const SIP_SECONDS = 6.6;
export interface Sip {
  /** How far the hand has come to the handle, 0 to 1. */
  reach: number;
  /** How far the mug is the hand's: 0 it stands on the table. */
  held: number;
  lift: number;
  tip: number;
}
export function sipAt(t: number, out: Sip): Sip {
  out.reach = Math.min(ramp(t, 0, 0.8), 1 - ramp(t, 5.8, SIP_SECONDS));
  out.held = Math.min(ramp(t, 0.85, 1.25), 1 - ramp(t, 5.3, 5.7));
  out.lift = Math.min(ramp(t, 0.95, 2.35), 1 - ramp(t, 4.2, 5.6));
  // It tips a little to find the lip, and further as the tea goes down.
  out.tip = Math.min(0.55 * ramp(t, 1.9, 2.7) + 0.45 * ramp(t, 2.7, 3.7), 1 - ramp(t, 3.75, 4.5));
  return out;
}
