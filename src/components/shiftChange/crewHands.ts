/**
 * HANDS AT A CHANGE OF SHIFT (art entry C9): a clipboard passed from one operator to
 * the next, a word about the mill and a pat on the shoulder; two friends at the gate;
 * two who wait for the coach.
 *
 * Plain numbers in the person's own frame, as the market has them: +z ahead, +x to
 * their left, y from the soles. All of it follows from the second of the change.
 */
import { HANDOVER } from '../../simulation/shiftChange/shiftPlan';
import { SIDE, bump, ease, mirror, put, telling, wave, type Grip } from '../market/marketHands';
import type { FlourTestState } from '../workers/flourTest';
import { flatHand, grasp } from '../workers/postJobs';

type V3 = readonly [number, number, number];
type Spot = readonly [number, number];
const PAD = 0.16;
const SIDE_L = mirror(SIDE);
const facing = (a: Spot, b: Spot) => Math.atan2(b[0] - a[0], b[1] - 0.45 - a[1]);
/** The two as they stand at R.M. 103. */
export const GIVER = { at: HANDOVER.going, yaw: facing(HANDOVER.going, HANDOVER.coming) } as const;
export const TAKER = { at: HANDOVER.coming, yaw: facing(HANDOVER.coming, HANDOVER.going) } as const;
type Stand = { readonly at: Spot; readonly yaw: number };

/** A place in the hall, in the frame of somebody who stands at the mill. */
const own = ({ at, yaw }: Stand, [x, y, z]: V3): V3 => {
  const [dx, dz] = [x - at[0], z - at[1]];
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return [dx * c - dz * s, y - PAD, dx * s + dz * c];
};
const world = ({ at, yaw }: Stand, [x, y, z]: V3): V3 => {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return [at[0] + x * c + z * s, y + PAD, at[1] - x * s + z * c];
};
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Where the board is given and taken: between them, a little to the mill's side. */
const BETWEEN: V3 = [
  (HANDOVER.going[0] + HANDOVER.coming[0]) / 2,
  1.2 + PAD,
  HANDOVER.going[1] - 0.18,
];
/** The board on a forearm, its middle: held against the ribs, tilted to be read. */
const CRADLE: V3 = [0.13, 1.1, 0.29];
const HOLDS: Grip = grasp([0.17, 1.06, 0.3], [0.86, 0, 0.5], [-0.4, 0.1, 0.9], 0.55);
const BOARD_HALF = 0.13;

/** One hand on the near edge of the board as it goes over. */
const onEdge = (who: Stand, side: 1 | -1): Grip => {
  const [x, y, z] = own(who, BETWEEN);
  return flatHand(
    [x + side * 0.02, y - 0.015, z - BOARD_HALF],
    [0, 0.05, 1],
    [-side * 0.5, 0.86, 0],
    0.5
  );
};
const GIVES = onEdge(GIVER, 1);
const TAKES = onEdge(TAKER, -1);
/** The same hand on the same edge, once the board has come home. */
const BRINGS: Grip = flatHand([0.03, 1.07, 0.27], [0.5, 0.2, 0.85], [0.45, 0.86, -0.2], 0.5);
const WRITES: Grip = grasp([0.03, 1.155, 0.3], [0.2, 0.75, -0.6], [0.5, -0.55, 0.65], 0.7);

const AT = HANDOVER.controls;
const pointing = (who: Stand): Grip => {
  const target = own(who, [AT.x, AT.y, AT.z]);
  const shoulder: V3 = [-0.18, 1.38, 0.02];
  const [dx, dy, dz] = minus(target, shoulder);
  const long = Math.hypot(dx, dy, dz);
  const reach = Math.min(0.56, long - 0.2);
  const f: V3 = [dx / long, dy / long, dz / long];
  return flatHand(
    [shoulder[0] + f[0] * reach, shoulder[1] + f[1] * reach, shoulder[2] + f[2] * reach],
    f,
    [0.35, -0.9, 0],
    0.3
  );
};
const POINTS = pointing(GIVER);
const pointYaw = (who: Stand) => {
  const [x, , z] = own(who, [AT.x, AT.y, AT.z]);
  return Math.atan2(x, z);
};
/** The next one's near shoulder, from the one who goes. */
const SHOULDER = own(GIVER, world(TAKER, [0.17, 1.44, 0.03]));
const PATS: Grip = flatHand(
  [SHOULDER[0], SHOULDER[1] + 0.03, SHOULDER[2] - 0.05],
  [0.1, -0.12, 1],
  [0, -1, -0.1],
  0.2
);
const HELLO: Grip = flatHand([-0.3, 1.36, 0.26], [0.02, 0.98, 0.16], [0, -0.1, 1], 0.16);

const clear = (out: FlourTestState) => {
  put(out.right, SIDE, SIDE, 0);
  put(out.left, SIDE_L, SIDE_L, 0);
  out.lean = out.twist = out.lookYaw = out.lookPitch = 0;
};
const soft = (t: number, a: number, b: number) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const nod = (t: number, at: number) => 0.16 * bump(t, at, at + 0.5, 0.25);

/** The one who goes. `t` is the second of the change; the bell strikes at 0. */
export function giverHands(out: FlourTestState, t: number, turned: boolean) {
  clear(out);
  if (!turned) {
    // Alone at the mill still: a last figure written down, a look at the controls.
    put(out.left, HOLDS, HOLDS, 0);
    const round = ((t % 9) + 9) % 9;
    const writes = bump(round, 0.6, 5, 0.6);
    ease(out.right, WRITES, writes);
    out.right.x += writes * 0.018 * wave(t, 0.55);
    out.lookPitch = 0.08 + 0.38 * writes;
    return;
  }
  put(out.left, HOLDS, HOLDS, 0);
  ease(out.right, HELLO, bump(t, -14.2, -12.2, 0.5));
  const points = bump(t, -10.8, -5.6, 0.7);
  ease(out.right, POINTS, points);
  out.right.y += points * 0.025 * wave(t, 1.3);
  out.lookYaw = pointYaw(GIVER) * 0.8 * bump(t, -11, -7.6, 0.5);
  out.lookPitch = 0.02 + nod(t, -12.6) + 0.3 * bump(t, -4.6, -1.9, 0.5) + nod(t, 8.4);
  // A finger down the page, then the page itself.
  const page = bump(t, -5, -2.6, 0.5);
  ease(out.right, WRITES, page);
  out.right.y += page * 0.02 * wave(t, 1.6);
  ease(out.left, GIVES, bump(t, -1.7, 0.9, 0.8));
  ease(out.left, SIDE_L, bump(t, 0.5, 60, 0.9));
  const pats = bump(t, 2.6, 6, 0.8);
  ease(out.right, PATS, pats);
  out.right.y += 0.045 * bump(t, 3.5, 5.4, 0.2) * Math.abs(Math.sin((t - 3.5) * Math.PI * 1.6));
  ease(out.right, HELLO, bump(t, 9.6, 11.8, 0.6));
  out.right.x -= 0.05 * bump(t, 10, 11.4, 0.2) * wave(t, 0.7);
  out.lean = 0.1 * bump(t, -1.6, 0.8, 0.7) + 0.31 * pats;
  out.twist = 0.42 * pats + 0.16 * points;
}
/** The one who comes, until they have the mill to themselves. */
export function takerHands(out: FlourTestState, t: number) {
  clear(out);
  // Taken with one hand and drawn in to the other: the first lets go once the second has it.
  put(out.right, TAKES, BRINGS, soft(t, 0.55, 1.5));
  ease(out.right, SIDE, 1 - bump(t, -1.4, 2.9, 0.75));
  ease(out.right, HELLO, bump(t, -13.4, -11.6, 0.5));
  out.lookYaw = pointYaw(TAKER) * 0.8 * bump(t, -10.2, -6.4, 0.5);
  out.lookPitch = 0.02 + nod(t, -7.4) + nod(t, -6.5) + nod(t, 4.8) + 0.3 * bump(t, -4.4, -1.6, 0.5);
  ease(out.left, HOLDS, bump(t, 0.7, 400, 0.9));
  ease(out.right, HELLO, 0.9 * bump(t, 10.4, 12.2, 0.5));
  out.lean = 0.1 * bump(t, -1.4, 0.7, 0.6);
}
/** Whoever has the board and the mill: reads, looks at the controls, writes a figure. */
export function minderHands(out: FlourTestState, t: number) {
  giverHands(out, t, false);
}

/** The board's place in the hall and which way it lies; `way` is the yaw its top points to. */
export interface Board {
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: number;
}
const ends = (who: Stand) => {
  const [x, y, z] = world(who, CRADLE);
  return { x, y, z, yaw: who.yaw, tilt: 0.62 };
};
const FROM = ends(GIVER);
const TO = ends(TAKER);
/** Between the two of them; `first` and `last` are its holders' own turns before and after. */
export function boardAt(out: Board, t: number, first: number, last: number): Board {
  const over = soft(t, -1.7, -0.8);
  const home = soft(t, 0.55, 1.5);
  const hold = t < 0 ? { at: GIVER.at, yaw: first } : { at: TAKER.at, yaw: last };
  const turned = t < 0 ? first !== GIVER.yaw : last !== TAKER.yaw;
  const rest = turned ? ends(hold) : t < 0 ? FROM : TO;
  const s = t < 0 ? over : 1 - home;
  out.x = rest.x + (BETWEEN[0] - rest.x) * s;
  out.y = rest.y + (BETWEEN[1] - rest.y) * s;
  out.z = rest.z + (BETWEEN[2] - rest.z) * s;
  // It is handed over the way it will be read: it turns as it goes.
  const by = Math.atan2(Math.sin(TAKER.yaw - GIVER.yaw), Math.cos(TAKER.yaw - GIVER.yaw));
  out.yaw =
    t < 0 ? rest.yaw + by * soft(t, -2, -0.9) * 0.5 : rest.yaw - by * 0.5 * (1 - soft(t, 0.4, 1.4));
  out.tilt = 0.62 * (1 - s) + 0.12 * s;
  return out;
}

/** Two friends outside the gate, `t` seconds after they stopped, `rest` before they part. */
export function friendHands(out: FlourTestState, t: number, rest: number, first: boolean) {
  clear(out);
  telling(out, Math.max(0, t - 1.4), first);
  ease(out.right, HELLO, bump(t, 0.1, 1.5, 0.45) + bump(-rest, -1.6, 0.4, 0.45));
}
/** Waiting for the coach: a word now and then, and an eye on the road. */
export function waiterHands(out: FlourTestState, t: number, first: boolean) {
  clear(out);
  const round = (t + (first ? 0 : 7)) % 26;
  if (round < 14) telling(out, round, first);
  const looks = bump(round, 15.5, 20, 0.8);
  out.lookYaw += (first ? 0.7 : -0.8) * looks;
  out.lookPitch += 0.35 * bump(round, 21.5, 24.5, 0.7);
}
