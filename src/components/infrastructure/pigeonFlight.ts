/**
 * THE PIGEONS ON THE CLOCK TOWER (art entry F9): where each one is.
 *
 * They sit under the great dial, along the parapet beside it and at the foot of
 * the lantern. The first stroke puts them up, each a moment after its neighbour;
 * they wheel round the tower while it strikes and come back to their own places
 * when it has been quiet for a while. A bird's place is a function of the seconds
 * since that stroke and nothing else. Plain numbers, no three.js.
 */
import { SWING_S } from './millBellClock';

export interface PigeonPerch {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way it faces while it sits. */
  readonly yaw: number;
  /** 0 to 1, its own. */
  readonly seed: number;
}

/** A repeatable 0 to 1 from two whole numbers. */
const chance = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Under the dial: the stone course between the two pilasters. */
const LEDGE = { y: 23.143, z: 51.13 };
/** The iron parapet either side of the clock house. */
const PARAPET = { y: 22.371, z: 50.597 };
/** The lantern's own deck, at its two front corners. */
const DECK = { y: 34.989, x: 2.2, z: 48.55 };

const seats: readonly (readonly [number, number, number])[] = [
  ...[-3.1, -2.65, -1.7, -1.2, -0.2, 0.9, 1.35, 2.3, 2.7, 3.2].map(
    (x) => [x, LEDGE.y, LEDGE.z] as const
  ),
  ...[-10.4, -9.6, -8.1, -7.6, -6.2, 6.3, 6.8, 7.7, 9.3, 9.8, 11.4].map(
    (x) => [x, PARAPET.y, PARAPET.z] as const
  ),
  [-DECK.x, DECK.y, DECK.z],
  [-DECK.x + 0.42, DECK.y, DECK.z + 0.05],
  [DECK.x - 0.1, DECK.y, DECK.z],
];

export const PIGEONS: readonly PigeonPerch[] = seats.map(([x, y, z], i) => ({
  x: x + (chance(i, 1) - 0.5) * 0.16,
  y,
  z,
  yaw: (chance(i, 2) - 0.5) * 2.6 + (chance(i, 3) > 0.72 ? Math.PI : 0),
  seed: chance(i, 4),
}));

export interface PigeonPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up is positive. */
  pitch: number;
  /** Left wing up is positive. */
  roll: number;
  /** The wing's lift at the shoulder, and its tip's lag behind it, radians. */
  wing: number;
  tip: number;
  /** 1 folded along the back, 0 spread. */
  fold: number;
}
export const createPigeonPose = (): PigeonPose => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  wing: 0,
  tip: 0,
  fold: 1,
});

/** A sitting bird holds its breast up, radians. */
const SITTING_PITCH = 0.42;
/** One round of the tower takes about this long, seconds. */
const ROUND_S = 9.5;
/** The last bird is down this long after the first is due. */
const STRAGGLE_S = 2.4;
const RISE_S = 2.9;
const SETTLE_S = 3.6;

/** Seconds from the first stroke until the first birds are due back. */
export function flightSeconds(strokes: number): number {
  const wanted = (strokes - 1) * SWING_S + 11;
  return Math.max(2, Math.round(wanted / ROUND_S)) * ROUND_S;
}
/** Seconds from the first stroke until every bird sits again. */
export const flightOver = (strokes: number) => flightSeconds(strokes) + STRAGGLE_S;

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** When this bird leaves, and when it is down again. */
const leaves = (bird: PigeonPerch, i: number) =>
  0.06 + bird.seed * 0.75 + (i < 10 || i > 20 ? 0 : 0.25);
const lands = (bird: PigeonPerch, strokes: number) =>
  flightSeconds(strokes) + ((bird.seed * 7.3) % 1) * STRAGGLE_S;

const at = { x: 0, y: 0, z: 0 };
/** Where bird `i` is, without the way it is turned. */
function place(i: number, since: number, strokes: number, out: typeof at) {
  const bird = PIGEONS[i];
  const gone = since - leaves(bird, i);
  const left = lands(bird, strokes) - since;
  if (gone <= 0 || left <= 0) {
    out.x = bird.x;
    out.y = bird.y;
    out.z = bird.z;
    return;
  }
  // The round: an oval that lies in front of the tower as much as behind it.
  const s = bird.seed;
  const turn =
    Math.PI / 2 +
    ((since - 0.6) / ROUND_S) * Math.PI * 2 +
    ((s * 3.7) % 1) * 0.55 -
    0.28 +
    0.07 * Math.sin(since * 0.9 + s * 20);
  const wide = 1 + (((s * 9.1) % 1) - 0.5) * 0.26 + 0.05 * Math.sin(since * 0.7 + s * 31);
  const rx = 19 * wide * Math.cos(turn),
    rz = 55 + 18 * wide * Math.sin(turn);
  const ry =
    34 + 3.2 * Math.sin(turn * 2 + 0.6) + (((s * 5.3) % 1) - 0.5) * 4.4 + Math.sin(since + s * 40);
  // Up and away from the wall first, down and in to it last: a line of its own at
  // each end, with the round laid over it.
  const leaving = gone < left;
  const t = leaving ? gone : left;
  const along = Math.min((t * t) / (t + (leaving ? 0.22 : 1.1)), 6);
  const side = Math.sign(bird.x || 1) * (0.4 + s);
  const x = bird.x + side * along * (leaving ? 0.9 : 0.5),
    y = bird.y + along * (leaving ? 2.3 : 0.75),
    z = bird.z + along * (leaving ? 3.1 : 1.7);
  const w = smooth(t / (leaving ? RISE_S : SETTLE_S));
  out.x = x + (rx - x) * w;
  out.y = y + (ry - y) * w;
  // Coming in from behind, it swings out in front of the clock and never through it.
  out.z = z + (rz - z) * w + (leaving ? 0 : 30 * w * (1 - w));
}

const now = { x: 0, y: 0, z: 0 },
  soon = { x: 0, y: 0, z: 0 },
  later = { x: 0, y: 0, z: 0 };
const STEP = 0.09;
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** The whole pose of bird `i`, `since` seconds after the first of `strokes` strokes. */
export function pigeonAt(i: number, since: number, strokes: number, out: PigeonPose): PigeonPose {
  const bird = PIGEONS[i];
  const gone = since - leaves(bird, i);
  const left = lands(bird, strokes) - since;
  place(i, since, strokes, now);
  out.x = now.x;
  out.y = now.y;
  out.z = now.z;
  if (strokes <= 0 || gone <= 0 || left <= 0) {
    out.yaw = bird.yaw;
    out.pitch = SITTING_PITCH;
    out.roll = out.wing = out.tip = 0;
    out.fold = 1;
    return out;
  }
  place(i, since + STEP, strokes, soon);
  place(i, since + STEP * 3, strokes, later);
  const dx = soon.x - now.x,
    dz = soon.z - now.z,
    level = Math.hypot(dx, dz);
  const heading = Math.atan2(dx, dz);
  const turning = wrap(Math.atan2(later.x - soon.x, later.z - soon.z) - heading) / (STEP * 1.5);
  // Out of its sitting pose in the first wingbeats, back into it in the last.
  const flying = Math.min(smooth(gone / 0.35), smooth(left / 0.5));
  out.yaw = bird.yaw + wrap(heading - bird.yaw) * smooth(Math.min(gone / 0.3, left / 0.8));
  const flare = smooth(1 - left / 1.3) * 0.75;
  const climb = Math.atan2(soon.y - now.y, Math.max(level, 0.05));
  out.pitch =
    SITTING_PITCH + (Math.max(-0.4, Math.min(0.9, climb * 0.7)) + flare - SITTING_PITCH) * flying;
  out.roll = Math.max(-0.75, Math.min(0.75, turning * 0.55)) * flying;
  // Hard, clapping beats to get away and to stop; steady ones between, with short glides.
  const effort = Math.max(1 - smooth(gone / 2.2), 1 - smooth(left / 1.6));
  const beats = 5.2 * since + 2.2 * (1 - Math.exp(-Math.max(gone, 0) / 1.1)) + bird.seed * 9;
  const spell = (since * 0.31 + bird.seed * 5) % 1;
  const glide = (1 - effort) * smooth((spell - 0.72) / 0.05) * smooth((1 - spell) / 0.05);
  const beat = Math.sin(beats * Math.PI * 2),
    after = Math.sin(beats * Math.PI * 2 - 0.95);
  const reach = 0.72 + 0.42 * effort;
  out.wing = ((beat * reach + 0.16) * (1 - glide) + 0.24 * glide) * flying;
  out.tip = (after * (0.42 + 0.2 * effort) * (1 - glide) + 0.1 * glide) * flying;
  out.fold = 1 - flying;
  return out;
}
