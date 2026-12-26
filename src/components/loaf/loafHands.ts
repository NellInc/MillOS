/**
 * HANDS ON FLOUR AND BREAD (art entry C13). Whoever carries something and the
 * thing itself read the same second of the same story (`simulation/loafTrail.ts`),
 * so they agree without asking each other.
 *
 * Plain numbers in the person's own frame: +z ahead, +x to their left, y from
 * the ground. Nothing here keeps any state.
 */
import {
  LAY,
  LIFT,
  PUT_BY,
  SALE,
  SET_DOWN,
  SET_OUT,
  SLIDE_SECONDS,
  TRUCK_REACH,
  type LoafPose,
} from '../../simulation/loafTrail';
import {
  bump,
  ease,
  follow,
  look,
  mirror,
  put,
  SIDE,
  walkingHands,
  wave,
  type Grip,
  type Look,
  type Row,
} from '../market/marketHands';
import { createFlourTestState, type FlourTestState } from '../workers/flourTest';

export type { Grip };
const smooth = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

/** `mirror` for every frame: always the same array, good until the next call. */
const flipped: number[] = Array.from({ length: 10 }, () => 0);
function flip(grip: Grip): Grip {
  for (let k = 0; k < 10; k++) flipped[k] = k % 3 === 0 && k < 9 ? -grip[k] : grip[k];
  return flipped as unknown as Grip;
}

/* ------------------------------------------------------------ the sack truck */

export const TRUCK = { axle: 0.13, handle: 1.03, half: 0.21 } as const;
export interface TruckNow {
  /** From the carrier's middle to the axle, m, and how far it leans back to them, radians. */
  reach: number;
  tilt: number;
}
const LEANT = 0.62;
/** Where the truck is to the carrier: leant back to roll, stood up to leave the sacks. */
export function truckNow({ does, second }: LoafPose, out: TruckNow): TruckNow {
  out.reach = TRUCK_REACH.push;
  out.tilt = LEANT;
  if (does === 'set-down') {
    const up = smooth(second, 0.1, SET_DOWN.stood);
    const clear = smooth(second, SET_DOWN.stood + 0.3, SET_DOWN.clear);
    out.reach += (TRUCK_REACH.stood - out.reach) * up;
    out.reach += (TRUCK_REACH.clear + 0.2 * smooth(second, 2.6, 3.4) - out.reach) * clear;
    out.tilt = LEANT * (1 - up) + 0.3 * clear;
  } else if (does === 'back') {
    const off = smooth(second, 0, 2.2);
    out.reach = 0.6 + (TRUCK_REACH.push - 0.6) * off;
    out.tilt = 0.3 + (LEANT - 0.3) * off;
  }
  return out;
}
const handle: number[] = [0, 0, 0, 0.12, -0.3, 0.94, 0, -0.95, -0.3, 0.85];
function onTheTruck(out: FlourTestState, { reach, tilt }: TruckNow) {
  handle[0] = TRUCK.half;
  handle[1] = TRUCK.axle + TRUCK.handle * Math.cos(tilt);
  handle[2] = Math.max(0.2, reach - TRUCK.handle * Math.sin(tilt));
  const left = handle as unknown as Grip;
  put(out.left, left, left, 0);
  const right = flip(left);
  put(out.right, right, right, 0);
}

/* ---------------------------------------------------------- a sack, and a tray */

/** The middle of a sack hugged upright to the chest, and of a tray held level. */
export const SACK_HELD = { y: 1.03, z: 0.25 } as const;
export const TRAY_HELD = { y: 1.06, z: 0.44 } as const;
const UNDER_SACK: Grip = [0.17, 0.83, 0.3, -0.3, 0.2, 0.93, 0, 0.98, -0.2, 0.5];
const UNDER_TRAY: Grip = [0.255, 1.035, 0.42, -0.3, 0.02, 0.95, -0.35, 0.93, 0, 0.4];
/** Taking hold of a sack by its two ends, `y` above the ground. */
const end: number[] = [0.35, 0, 0.6, -0.1, -0.55, 0.8, -0.95, -0.1, 0, 0.5];
const both = (out: FlourTestState, left: Grip, share: number) => {
  ease(out.left, left, share);
  ease(out.right, flip(left), share);
};

/** How far a sack has come from the pile into the arms, 0 to 1; and how low the lifter goes, m. */
export const lifted = (second: number) => smooth(second, LIFT.takes, LIFT.seconds - 0.2);
export const crouch = (second: number, height: number) =>
  Math.max(0, 0.62 - height) *
  0.86 *
  smooth(second, 0, LIFT.takes - 0.1) *
  (1 - smooth(second, LIFT.takes + 0.3, LIFT.seconds - 0.2));
export const putBy = (second: number) => smooth(second, 0.1, PUT_BY.down);

/* --------------------------------------------------------------- over a counter */

/** The loaf in its paper, on somebody's left arm and against the shoulder. */
export const LOAF_HELD = { x: 0.15, y: 1.17, z: 0.2, lean: -0.32 } as const;
const HUGS: Grip = [0.1, 1.0, 0.29, -0.62, 0.1, 0.76, -0.2, 0.85, -0.4, 0.5];

const EDGE: Grip = [-0.22, 0.86, 0.38, 0.3, -0.15, 0.94, 0, -1, -0.1, 0.2];
const leftEdge = mirror(EDGE);
/** The tray of long loaves is on the baker's left. */
const AT_LOAF: Grip = [0.2, 0.96, 0.6, -0.12, -0.45, 0.88, 0, -0.9, -0.42, 0.55];
const OVER_LOAF: Grip = [0.18, 1.12, 0.56, -0.1, -0.3, 0.94, 0, -0.95, -0.3, 0.2];
const WRAPS: Grip = [-0.12, 1.0, 0.44, 0.35, -0.2, 0.9, 0.85, -0.45, 0, 0.45];
/** Under the loaf's two ends: the buyer's hands come in between, under its middle. */
const HOLDS_OUT: Grip = [-0.165, 1.075, 0.77, 0.12, 0.02, 0.99, 0.2, 0.97, 0, 0.35];
/** A cupped palm, and well above it the buyer's fingers with the money. */
const PALM: Grip = [-0.03, 1.03, 0.7, 0.12, 0.05, 0.99, 0, 1, -0.1, 0.45];
const TO_POCKET: Grip = [-0.2, 0.92, 0.2, 0.3, -0.9, 0.2, 0.9, 0.2, 0, 0.5];

const BAKER_RIGHT: readonly Row[] = [
  [0, EDGE],
  [1.6, EDGE],
  [2.6, OVER_LOAF],
  [3.2, AT_LOAF],
  [3.5, AT_LOAF],
  [4.5, WRAPS],
  [8.4, WRAPS],
  [9.2, WRAPS],
  [10.4, HOLDS_OUT],
  [SALE.given, HOLDS_OUT],
  [12.8, EDGE],
  [14.3, EDGE],
  [15.1, PALM],
  [16.2, PALM],
  [17.2, TO_POCKET],
  [17.8, TO_POCKET],
  [19, EDGE],
];
const BAKER_LEFT: readonly Row[] = [
  [0, mirror(EDGE)],
  [3.4, mirror(EDGE)],
  [4.5, mirror(WRAPS)],
  [9.2, mirror(WRAPS)],
  [10.4, mirror(HOLDS_OUT)],
  [SALE.given, mirror(HOLDS_OUT)],
  [12.6, mirror(EDGE)],
  [19, mirror(EDGE)],
];
const BAKER_LOOK: readonly Look[] = [
  [0, 0.03, 0, 0, 0],
  [1.4, 0.03, 0, 0, 0],
  [2.6, 0.3, 0.3, 0.3, 0.4],
  [3.5, 0.3, 0.3, 0.3, 0.42],
  [4.6, 0.09, 0, 0, 0.42],
  [8.8, 0.09, 0, 0, 0.42],
  [10.4, 0.42, 0, 0, -0.2],
  [SALE.given, 0.42, 0, 0, -0.22],
  [12.8, 0.03, 0, 0, 0],
  [15.1, 0.42, 0.24, -0.16, -0.1],
  [16.2, 0.42, 0.24, -0.16, -0.12],
  [17.4, 0.05, 0, 0, 0.1],
  [19, 0.03, 0, 0, 0],
];

const POINTS: Grip = [-0.1, 1.16, 0.52, 0.25, -0.35, 0.9, 0, -0.95, -0.3, 0.45];
const TAKES: Grip = [-0.055, 1.07, 0.66, 0.03, 0.06, 0.99, 0.1, 0.99, 0, 0.3];
const TO_CHEST: Grip = [-0.02, 1.16, 0.33, 0.5, 0.1, 0.8, 0.85, 0.3, -0.3, 0.45];
/** The money, held out flat between finger and thumb, and where it is from the hand. */
const NOTE_OUT: Grip = [0.0, 1.13, 0.62, 0.16, -0.16, 0.97, 0.8, -0.6, 0.05, 0.62];

const BUYER_RIGHT: readonly Row[] = [
  [0, SIDE],
  [0.6, SIDE],
  [1.6, POINTS],
  [3, POINTS],
  [4.2, SIDE],
  [9.6, SIDE],
  [10.8, TAKES],
  [SALE.given + 0.2, TAKES],
  [12.9, TO_CHEST],
  [SALE.tucked - 0.4, TO_CHEST],
  [14.4, TO_POCKET],
  [15.1, NOTE_OUT],
  [15.9, NOTE_OUT],
  [17.2, SIDE],
  [19, SIDE],
];
const BUYER_LEFT: readonly Row[] = [
  [0, mirror(SIDE)],
  [9.6, mirror(SIDE)],
  [10.8, mirror(TAKES)],
  [SALE.given + 0.2, mirror(TAKES)],
  [12.9, HUGS],
  [19, HUGS],
];
const BUYER_LOOK: readonly Look[] = [
  [0, 0.02, 0, 0, 0.04],
  [1.5, 0.1, 0.05, -0.28, 0.36],
  [3.2, 0.1, 0.05, -0.28, 0.36],
  [4.4, 0.02, 0, 0, 0],
  [6, 0.05, 0, 0, 0.3],
  [8.6, 0.05, 0, 0, 0.3],
  [9.6, 0.03, 0, 0, 0],
  [10.8, 0.3, 0, 0, -0.1],
  [SALE.given, 0.3, 0, 0, -0.12],
  [12.9, 0, -0.04, 0.3, 0.3],
  [14, 0, 0, 0.2, 0.26],
  [15.1, 0.3, 0.2, -0.16, 0.06],
  [15.9, 0.3, 0.2, -0.16, 0.04],
  [17.2, 0, 0, 0, 0],
  [19, 0, 0, 0.1, 0.06],
];

/**
 * The money at a second of the sale, in the buyer's hand and in the baker's frame, and how far
 * it has gone from one to the other. False while nobody holds it.
 */
export function noteAt(
  second: number,
  out: { x: number; y: number; z: number; bx: number; by: number; bz: number; given: number }
): boolean {
  if (second < 14.4 || second > 17.2) return false;
  follow(paying.right, BUYER_RIGHT, second);
  const { x, y, z, fx, fy, fz, px, py, pz } = paying.right;
  // Between the finger ends and the thumb.
  out.x = x + fx * 0.12 + px * 0.025;
  out.y = y + fy * 0.12 + py * 0.025;
  out.z = z + fz * 0.12 + pz * 0.025;
  follow(paying.right, BAKER_RIGHT, second);
  const palm = paying.right;
  out.bx = palm.x + palm.fx * 0.03 + palm.px * 0.03;
  out.by = palm.y + palm.fy * 0.03 + palm.py * 0.03;
  out.bz = palm.z + palm.fz * 0.03 + palm.pz * 0.03;
  out.given = smooth(second, 15.4, 15.7);
  return true;
}
const paying = createFlourTestState();

/**
 * What the baker does behind the counter: serving, moving a tray along, or neither,
 * with both hands on the counter's edge and an eye on the square.
 */
export function bakerHands(
  out: FlourTestState,
  does: 'serve' | 'slide' | null,
  second: number,
  hour: number
) {
  if (does !== 'serve') {
    const now = hour * 120;
    put(out.right, EDGE, EDGE, 0);
    put(out.left, leftEdge, leftEdge, 0);
    out.lean = 0.05;
    out.twist = 0;
    out.lookYaw = 0.55 * wave(now, 19) * Math.abs(wave(now, 31));
    out.lookPitch = 0.05 + 0.05 * wave(now, 23);
  }
  if (does === 'slide') {
    const on = bump(second, 0, SLIDE_SECONDS, 0.7);
    // The tray comes from the right hand's side to the left's, both hands on its edge.
    const along = -0.28 + 0.57 * smooth(second, 0.9, 2.4);
    edge[0] = along + 0.13;
    held[0] = along - 0.13;
    ease(out.left, edge as unknown as Grip, on);
    ease(out.right, held as unknown as Grip, on);
    out.lean += 0.15 * on;
    out.twist = along * 0.7 * on;
    out.lookYaw += (along * 0.8 - out.lookYaw) * on;
    out.lookPitch += (0.42 - out.lookPitch) * on;
  }
  if (does !== 'serve') return;
  follow(out.right, BAKER_RIGHT, second);
  follow(out.left, BAKER_LEFT, second);
  look(out, BAKER_LOOK, second);
  // The paper is worked, not held still.
  const wrapping = bump(second, SALE.wraps + 0.6, SALE.wrapped, 0.5);
  out.right.y += wrapping * 0.022 * wave(second, 0.95);
  out.left.y -= wrapping * 0.022 * wave(second, 0.95);
  out.right.x -= wrapping * 0.03 * (0.5 + 0.5 * wave(second, 1.9));
}
const edge: number[] = [0, 0.9, 0.47, 0, -0.4, 0.92, 0, -0.9, -0.4, 0.6];
const held: number[] = [...edge];

/** Everybody else's hands. `height` is the sack's or the table's, m. Returns nothing: they are always theirs. */
export function trailHands(
  out: FlourTestState,
  pose: LoafPose,
  truck: TruckNow,
  height: number,
  hasLoaf: boolean,
  reachOver: number
) {
  const { does, second, seconds, steps } = pose;
  put(out.right, SIDE, SIDE, 0);
  put(out.left, mirrorSide, mirrorSide, 0);
  out.lean = out.twist = out.lookYaw = out.lookPitch = 0;
  if (does === 'push' || does === 'set-down' || does === 'back') {
    onTheTruck(out, truckNow(pose, truck));
    out.lean = does === 'push' ? 0.1 : 0.04;
    out.lookPitch = does === 'set-down' ? 0.32 : 0.06;
    return;
  }
  if (does === 'buy') {
    follow(out.right, BUYER_RIGHT, second);
    follow(out.left, BUYER_LEFT, second);
    look(out, BUYER_LOOK, second);
    return;
  }
  if (steps.walk > 0) walkingHands(out, steps.walk, strideOf(pose), false);
  if (does === 'lift') {
    end[1] = height;
    const reach = smooth(second, 0, LIFT.takes - 0.1);
    const up = lifted(second);
    both(out, end as unknown as Grip, reach);
    both(out, UNDER_SACK, up);
    out.lean = 0.75 * reach * (1 - up) - 0.19 * up;
    out.lookPitch = 0.42 * reach * (1 - up);
  } else if (does === 'bring') {
    both(out, UNDER_SACK, 1);
    // Leaning back against the weight.
    out.lean = -0.19;
    out.lookPitch = 0.1;
  } else if (does === 'put-by') {
    both(out, UNDER_SACK, 1 - putBy(second));
    out.lean = 0.8 * bump(second, 0, seconds, 0.7);
  } else if (does === 'tray' || does === 'set-out') {
    const down = does === 'set-out' ? smooth(second, 0.2, SET_OUT.down) : 0;
    const away = does === 'set-out' ? smooth(second, SET_OUT.down + 0.2, seconds) : 0;
    both(out, UNDER_TRAY, 1);
    both(out, ON_COUNTER, down);
    both(out, mirrorSide, away);
    out.lean = 0.3 * down * (1 - away);
    out.lookPitch = 0.12 + 0.3 * down * (1 - away);
  } else if (hasLoaf && does !== 'leave') {
    ease(out.left, HUGS, 1);
    if (does === 'lay') {
      const over = smooth(second, 0.2, LAY.down);
      const away = smooth(second, LAY.down + 0.2, seconds);
      laying[1] = height + 0.09;
      laying[2] = reachOver;
      ease(out.left, flip(laying as unknown as Grip), over);
      ease(out.right, laying as unknown as Grip, over);
      both(out, mirrorSide, away);
      out.lean = 0.42 * over * (1 - away);
      out.lookPitch = 0.42 * over * (1 - away);
    }
  }
}
const mirrorSide = mirror(SIDE);
const ON_COUNTER: Grip = [0.255, 0.885, 0.62, -0.25, -0.25, 0.94, -0.35, 0.93, 0, 0.35];
const laying: number[] = [-0.12, 0, 0.56, 0.1, -0.5, 0.86, 0.5, -0.8, 0, 0.45];

/** The feet are in the world here; along the way they go is the walker's own. */
function strideOf({ steps }: LoafPose) {
  const [left, right] = steps.feet;
  const along = (left.x - right.x) * Math.sin(steps.yaw) + (left.z - right.z) * Math.cos(steps.yaw);
  return Math.max(-1, Math.min(1, along / 0.62));
}
