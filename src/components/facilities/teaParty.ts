/**
 * WHAT HAPPENS AT THE TEA TABLE (C4). The engineer pours, the old miller tells the one
 * about the fish, and the table laughs; in between, everybody drinks. One script for the
 * four of them, read off one second, so the mug is under the spout when the tea runs and
 * the laugh comes when his hands are widest. Somebody who is not there is left out: with
 * no teller nobody laughs, and with no pourer the mugs were filled before.
 *
 * Plain numbers in each person's own frame (`sip.ts`), seconds from when all four sit.
 * Nothing keeps any state: a pause, a rewind and a jump agree.
 */
import { STAFF_TEA_TABLE } from '../../constants/flourLab';
import { TEA_LAID, TEA_MUG_PLACES, TEA_ROOTS, type TeaSeat } from '../../constants/teaBreak';
import { bump, ease, follow, put, wave, type Grip, type Row } from '../market/marketHands';
import type { FlourTestState } from '../workers/flourTest';
import {
  gripOf,
  mugPose,
  raiseMug,
  ramp,
  sipAt,
  standMug,
  type HandleFit,
  type Lips,
  type MugPose,
  type Side,
  type Sip,
} from '../workers/sip';
import { TEAPOT } from './staffTeaSizes';

/** The table's top, on the room's own floor (12 mm up) where the roots stand at 0. */
const TOP = STAFF_TEA_TABLE.height;

/** The script's length: the first of them gets up a little after it. */
export const TEA_SCRIPT_SECONDS = 72;
/** The moment shown when nothing may move: he tells it, she has just poured. */
export const TEA_STILL_SECOND = 21.4;

interface Drinker {
  readonly side: Side;
  readonly lips: Lips;
  /** When each sip begins. */
  readonly sips: readonly number[];
  /** Under the spout: pushed there from, back from (seconds). */
  readonly offers?: readonly [number, number];
  /** How early and how hard they laugh. */
  readonly laughs: { readonly after: number; readonly hard: number };
}
export const TEA_DRINKERS: Readonly<Record<TeaSeat, Drinker>> = {
  w: {
    side: -1,
    lips: { y: 1.245, z: 0.235 },
    sips: [9.6, 38, 61],
    offers: [1.6, 7.4],
    laughs: { after: 0.5, hard: 0.7 },
  },
  n: {
    side: -1,
    lips: { y: 1.208, z: 0.125 },
    sips: [2.4, 34.6, 52.5],
    laughs: { after: 1.1, hard: 0.55 },
  },
  e: {
    side: -1,
    lips: { y: 1.28, z: 0.115 },
    sips: [14.2, 43.5, 64],
    offers: [5.6, 12],
    laughs: { after: 0, hard: 1 },
  },
  s: {
    side: 1,
    lips: { y: 1.187, z: 0.088 },
    sips: [20.6, 40.6, 58],
    laughs: { after: 0.3, hard: 0.8 },
  },
};

/** When the tea runs into each mug. */
export const TEA_POURS: Readonly<Partial<Record<TeaSeat, readonly [number, number]>>> = {
  w: [4.3, 6.9],
  e: [8.8, 11.4],
  s: [13.2, 15.6],
};
/** Hand to the pot, off the mat, back on it, hand away. */
const POT = { reach: 1, up: 2.1, down: 16.6, away: 18.2 } as const;
/** The long story, and the short answer to it. */
const STORY = [10.5, 27.6] as const;
const ANSWER = [46.5, 52] as const;
export const TEA_LAUGHS: readonly (readonly [from: number, to: number, hard: number])[] = [
  [25.4, 33.4, 1],
  [51, 56.6, 0.75],
];

const REST_ON_TABLE = (side: Side, ahead: number): Grip => [
  side * 0.19,
  0.775,
  ahead,
  -side * 0.5,
  -0.06,
  0.86,
  0,
  -1,
  0,
  0.24,
];
/** On the hard hat that lies there (`teaHats.ts`). */
const IN_LAP = (side: Side): Grip => [
  side * 0.12,
  0.815,
  0.24,
  -side * 0.55,
  -0.2,
  0.77,
  -side * 0.15,
  -0.97,
  -0.1,
  0.42,
];
const TELLS: Grip = [-0.24, 1.02, 0.38, 0.1, 0.28, 0.95, 0.5, 0.82, 0, 0.2];
const TELLS_TOO: Grip = [0.24, 1.0, 0.36, -0.1, 0.24, 0.96, -0.55, 0.8, 0, 0.2];
const CASTS: Grip = [-0.2, 1.24, 0.3, 0.1, 0.86, 0.45, 0.7, -0.1, 0.7, 0.75];
const CAST_OUT: Grip = [-0.16, 1.06, 0.55, 0.12, 0.1, 0.98, 0.8, -0.5, 0, 0.75];
const SPAN_IN: Grip = [-0.13, 1.03, 0.42, 0.02, 0.2, 0.98, 1, 0, 0, 0.1];
const SPAN_MID: Grip = [-0.28, 1.05, 0.4, -0.02, 0.22, 0.97, 1, 0.05, 0.1, 0.08];
const SPAN_WIDE: Grip = [-0.47, 1.1, 0.3, -0.08, 0.3, 0.95, 0.96, 0.05, 0.25, 0.06];
const SLAPS: Grip = [-0.22, 0.768, 0.46, 0.25, -0.05, 0.96, 0, -1, 0, 0.08];
const flip = (g: Grip): Grip => [-g[0], g[1], g[2], -g[3], g[4], g[5], -g[6], g[7], g[8], g[9]];
const RIGHT_RESTS = REST_ON_TABLE(-1, 0.38);
const LEFT_RESTS = REST_ON_TABLE(1, 0.38);
const LAP_RIGHT = IN_LAP(-1);
const LAP_LEFT = IN_LAP(1);
/** In a wheelchair the hat is on the armrest. */
const ON_ARMREST: Grip = [0.27, 0.875, 0.2, -0.45, -0.2, 0.85, -0.15, -0.97, -0.1, 0.42];

const STORY_RIGHT: readonly Row[] = [
  [STORY[0] - 0.8, RIGHT_RESTS],
  [11.4, TELLS],
  [13.4, TELLS],
  [14.3, CASTS],
  [14.9, CASTS],
  [15.4, CAST_OUT],
  [16.8, CAST_OUT],
  [17.8, TELLS],
  [19, TELLS],
  [19.9, SPAN_IN],
  [20.7, SPAN_IN],
  [21.4, SPAN_MID],
  [22.6, SPAN_MID],
  [23.6, SPAN_WIDE],
  [26.2, SPAN_WIDE],
  [27, SLAPS],
  [29.4, SLAPS],
  [30.6, RIGHT_RESTS],
];
const STORY_LEFT: readonly Row[] = [
  [STORY[0] - 0.8, LAP_LEFT],
  [12, LAP_LEFT],
  [12.9, TELLS_TOO],
  [13.8, TELLS_TOO],
  [14.6, LEFT_RESTS],
  [19, LEFT_RESTS],
  [19.9, flip(SPAN_IN)],
  [20.7, flip(SPAN_IN)],
  [21.4, flip(SPAN_MID)],
  [22.6, flip(SPAN_MID)],
  [23.6, flip(SPAN_WIDE)],
  [26.2, flip(SPAN_WIDE)],
  [27.4, LEFT_RESTS],
  [30.6, LEFT_RESTS],
];

/** Where eyes go: somebody at the table, a mug or the pot, or nothing in particular. */
type Mark = TeaSeat | 'mug' | 'pot' | 'biscuits' | 'far';
const LOOKS: Readonly<Record<TeaSeat, readonly (readonly [number, Mark])[]>> = {
  w: [
    [0, 's'],
    [1.4, 'mug'],
    [2.8, 'pot'],
    [7, 's'],
    [8.6, 'mug'],
    [10.4, 'n'],
    [27.5, 'e'],
    [29.5, 'n'],
    [32, 's'],
    [34, 'n'],
    [46.5, 'e'],
    [53, 'n'],
    [57, 'e'],
    [66, 's'],
  ],
  n: [
    [0, 's'],
    [2.4, 'mug'],
    [4, 'far'],
    [8, 'pot'],
    [10.4, 'w'],
    [12.6, 'e'],
    [14.2, 'far'],
    [16.2, 's'],
    [18, 'w'],
    [19.8, 'mug'],
    [21.4, 'e'],
    [23.6, 's'],
    [26, 'w'],
    [28, 'e'],
    [31, 's'],
    [35, 'mug'],
    [41.6, 'e'],
    [52, 'far'],
    [60, 'w'],
    [66, 's'],
  ],
  e: [
    [0, 'w'],
    [2, 'pot'],
    [5.4, 'mug'],
    [8, 'pot'],
    [11.6, 's'],
    [13, 'n'],
    [25.6, 'w'],
    [27.5, 's'],
    [29.4, 'n'],
    [34, 'w'],
    [44, 'mug'],
    [46.4, 'n'],
    [48.6, 'w'],
    [50.4, 's'],
    [53.4, 'n'],
    [60, 'w'],
  ],
  s: [
    [0, 'w'],
    [0.9, 'pot'],
    [7, 'pot'],
    [11.6, 'e'],
    [12.4, 'mug'],
    [16, 'pot'],
    [18, 'n'],
    [27.4, 'e'],
    [29.6, 'n'],
    [33.6, 'w'],
    [40.6, 'mug'],
    [43, 'n'],
    [46.6, 'e'],
    [53, 'w'],
    [58, 'e'],
  ],
};

/** The way to look from a seat: its bearing from ahead (+ to their left) and how far down. */
function mark(seat: TeaSeat, at: Mark, out: { yaw: number; pitch: number }) {
  if (at === 'far') {
    out.yaw = seat === 'n' ? 0.3 : -0.4;
    out.pitch = -0.06;
    return;
  }
  if (at === 'mug') {
    out.yaw = 0.25 * TEA_DRINKERS[seat].side;
    out.pitch = 0.42;
    return;
  }
  const from = TEA_ROOTS[seat];
  const table = STAFF_TEA_TABLE.centre;
  const to =
    at === 'pot'
      ? { x: table[0] + TEA_LAID.pot.x, z: table[2] + TEA_LAID.pot.z * 0.5 }
      : at === 'biscuits'
        ? { x: table[0] + TEA_LAID.plate.x, z: table[2] + TEA_LAID.plate.z }
        : TEA_ROOTS[at];
  const turn = Math.atan2(to.x - from.x, to.z - from.z) - from.yaw;
  out.yaw = Math.atan2(Math.sin(turn), Math.cos(turn));
  out.pitch = at === 'pot' || at === 'biscuits' ? 0.44 : 0.03;
}
const here = { yaw: 0, pitch: 0 };
const there = { yaw: 0, pitch: 0 };

/** Everything one of them does at one second. */
export interface TeaMoment {
  readonly hands: FlourTestState;
  /** Their mug as it stands or is held, and how far the hand has it. */
  readonly mug: MugPose;
  held: number;
  /** The pot, when this is the pourer. */
  readonly pot: MugPose;
  potHeld: number;
  smile: number;
  /** 0 to 1: the mouth open, for talk and for a laugh. */
  mouth: number;
  /** The back, over the hands' own lean: a laugh throws it about. */
  shake: number;
  nod: number;
  /** 0 to 1: nothing in the hands and nothing to say, so somebody new may be seen to. */
  free: number;
}
export const teaMoment = (hands: FlourTestState): TeaMoment => ({
  hands,
  mug: mugPose(),
  held: 0,
  pot: mugPose(),
  potHeld: 0,
  smile: 0,
  mouth: 0,
  shake: 0,
  nod: 0,
  free: 1,
});

export interface TeaCompany {
  readonly w: boolean;
  readonly n: boolean;
  readonly e: boolean;
  readonly s: boolean;
}
const sip: Sip = { reach: 0, held: 0, lift: 0, tip: 0 };

/** The one sip that is going on now, or none. */
function sipNow(sips: readonly number[], t: number) {
  let last = -Infinity;
  for (const from of sips) if (from <= t) last = from;
  return sipAt(Number.isFinite(last) ? t - last : -1, sip);
}
/** How full a mug is, 0 to 1: what was poured, less what each sip took. */
export function teaLevel(seat: TeaSeat, t: number, who: TeaCompany): number {
  const run = TEA_POURS[seat];
  let level = run && who.s ? 0.06 + 0.86 * ramp(t, run[0] + 0.2, run[1]) : 0.92;
  if (who[seat])
    for (const from of TEA_DRINKERS[seat].sips) level -= 0.13 * ramp(t, from + 2.6, from + 4);
  return Math.max(0.04, level);
}

export const POT_BAR: HandleFit = { up: TEAPOT.bar[1], out: -TEAPOT.bar[0], round: 1.25 };
/** The pot with its spout's end at a place, turned to `yaw` (local, + to the left), tipped. */
function pourAt(pot: MugPose, x: number, y: number, z: number, yaw: number, tilt: number) {
  const sx = Math.sin(yaw);
  const sz = Math.cos(yaw);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  pot.ux = s * sx;
  pot.uy = c;
  pot.uz = s * sz;
  // The handle is behind the pot, and goes up as the spout goes down.
  pot.hx = -c * sx;
  pot.hy = s;
  pot.hz = -c * sz;
  const [out, up] = TEAPOT.tip;
  pot.x = x + pot.hx * out - pot.ux * up;
  pot.y = y + pot.hy * out - pot.uy * up;
  pot.z = z + pot.hz * out - pot.uz * up;
}
type PotKey = readonly [second: number, x: number, y: number, z: number, yaw: number, tilt: number];
/** In the frame of whoever is at `seat`, a place that another gives in theirs. */
function between(from: TeaSeat, to: TeaSeat, x: number, z: number): [number, number] {
  const a = TEA_ROOTS[from];
  const b = TEA_ROOTS[to];
  const wx = a.x + x * Math.cos(a.yaw) + z * Math.sin(a.yaw) - b.x;
  const wz = a.z - x * Math.sin(a.yaw) + z * Math.cos(a.yaw) - b.z;
  return [wx * Math.cos(b.yaw) - wz * Math.sin(b.yaw), wx * Math.sin(b.yaw) + wz * Math.cos(b.yaw)];
}
const RIM = TOP + 0.092;
const POT_WAY: readonly PotKey[] = (() => {
  const c = STAFF_TEA_TABLE.centre;
  const s = TEA_ROOTS.s;
  const px = c[0] + TEA_LAID.pot.x - s.x;
  const pz = c[2] + TEA_LAID.pot.z - s.z;
  const yaw = TEA_LAID.pot.yaw + Math.PI / 2;
  const [out, up] = TEAPOT.tip;
  const tip = [px + Math.sin(yaw) * out, TOP + 0.007 + up, pz + Math.cos(yaw) * out] as const;
  const under = (seat: TeaSeat): [number, number] => {
    const { mug, offer } = TEA_MUG_PLACES[seat];
    const at = offer ?? mug;
    return between(seat, 's', at.x, at.z);
  };
  const w = under('w');
  const e = under('e');
  const own = under('s');
  const over = RIM + 0.05;
  const [wf, wt] = TEA_POURS.w!;
  const [ef, et] = TEA_POURS.e!;
  const [sf, st] = TEA_POURS.s!;
  const W_YAW = -0.2;
  const E_YAW = 0.62;
  const S_YAW = 0.95;
  return [
    [POT.up, ...tip, yaw, 0],
    [POT.up + 0.7, tip[0], tip[1] + 0.13, tip[2] - 0.01, yaw, 0.02],
    [wf - 0.5, w[0], over + 0.05, w[1], W_YAW, 0.16],
    [wf, w[0], over, w[1], W_YAW, 0.62],
    [wt - 0.2, w[0], over - 0.01, w[1], W_YAW, 0.78],
    [wt + 0.4, w[0], over + 0.03, w[1], W_YAW, 0.12],
    [ef - 0.5, e[0], over + 0.05, e[1], E_YAW, 0.16],
    [ef, e[0], over, e[1], E_YAW, 0.62],
    [et - 0.2, e[0], over - 0.01, e[1], E_YAW, 0.8],
    [et + 0.4, e[0], over + 0.03, e[1], E_YAW, 0.12],
    [sf - 0.5, own[0], over + 0.05, own[1], S_YAW, 0.16],
    [sf, own[0], over, own[1], S_YAW, 0.64],
    [st - 0.2, own[0], over - 0.01, own[1], S_YAW, 0.84],
    [st + 0.4, own[0], over + 0.03, own[1], S_YAW, 0.12],
    [POT.down - 0.45, tip[0], tip[1] + 0.05, tip[2], yaw, 0.03],
    [POT.down, ...tip, yaw, 0],
  ];
})();
/** The pot at a second, in the pourer's frame. */
export function potAt(pot: MugPose, t: number) {
  let i = 0;
  while (i < POT_WAY.length - 2 && t >= POT_WAY[i + 1][0]) i++;
  const a = POT_WAY[i];
  const b = POT_WAY[i + 1];
  const s = ramp(t, a[0], b[0]);
  const m = (k: number) => a[k] + (b[k] - a[k]) * s;
  pourAt(pot, m(1), m(2), m(3), m(4), m(5));
}
/** How strongly the tea runs, 0 to 1, and into which mug. */
export function teaRuns(t: number, out: { into: TeaSeat | null; run: number }) {
  out.into = null;
  out.run = 0;
  for (const seat in TEA_POURS) {
    const [from, to] = TEA_POURS[seat as TeaSeat]!;
    if (t <= from || t >= to) continue;
    out.into = seat as TeaSeat;
    out.run = bump(t, from, to, 0.25);
  }
  return out;
}

/** Where a mug stands on the table: at its place, or pushed under the spout. */
function standing(mug: MugPose, seat: TeaSeat, t: number, who: TeaCompany) {
  const { mug: at, offer } = TEA_MUG_PLACES[seat];
  const { side, offers } = TEA_DRINKERS[seat];
  const slid =
    offers && offer && who.s
      ? ramp(t, offers[0] + 0.9, offers[0] + 2) * (1 - ramp(t, offers[1] + 0.2, offers[1] + 1.3))
      : 0;
  standMug(
    mug,
    at.x + ((offer?.x ?? at.x) - at.x) * slid,
    TOP,
    at.z + ((offer?.z ?? at.z) - at.z) * slid,
    side
  );
  return slid;
}

/** A hand laid on the chest, to laugh. */
const ON_CHEST: Grip = [0.05, 1.07, 0.2, -0.88, 0.42, 0.1, 0, 0.1, -0.99, 0.2];
const ON_CHEST_RIGHT = flip(ON_CHEST);
/**
 * One of them, `t` seconds after all four sat down. Outside the script they sit easily
 * with a hand by the mug.
 */
export function partyMoment(out: TeaMoment, seat: TeaSeat, t: number, who: TeaCompany) {
  const { hands, mug, pot } = out;
  const { side, lips, sips, offers, laughs } = TEA_DRINKERS[seat];
  const left = hands.left;
  const right = hands.right;
  const own = side > 0 ? left : right;
  put(right, side < 0 ? RIGHT_RESTS : LAP_RIGHT, RIGHT_RESTS, 0);
  put(left, side > 0 ? LEFT_RESTS : seat === 'w' ? ON_ARMREST : LAP_LEFT, LEFT_RESTS, 0);
  // In a wheelchair the back comes to the table already, as at the bench.
  hands.lean = seat === 'w' ? -0.06 : 0.1;
  hands.twist = 0;
  out.held = out.potHeld = 0;
  out.free = 1;

  const tells = seat === 'n' && who.n ? bump(t, STORY[0], STORY[1], 0.8) : 0;
  if (seat === 'n' && t > STORY_RIGHT[0][0] && t < 30.6) {
    follow(right, STORY_RIGHT, t);
    follow(left, STORY_LEFT, t);
    // The hands talk with him, and jump once more at the widest.
    const beat = 0.022 * tells;
    right.y += beat * wave(t, 0.86);
    left.y += beat * wave(t, 0.86);
    const boast = bump(t, 24, 26.2, 0.3);
    right.x -= 0.035 * boast * (0.5 - 0.5 * wave(t, 0.62));
    left.x += 0.035 * boast * (0.5 - 0.5 * wave(t, 0.62));
    hands.lean += 0.07 * tells;
    hands.twist = 0.06 * tells * wave(t, 3.7);
  }
  const answers = seat === 'e' && who.n ? bump(t, ANSWER[0], ANSWER[1], 0.7) : 0;
  if (answers > 0) {
    ease(left, TELLS_TOO, answers);
    left.y += 0.03 * answers * wave(t, 0.9);
    hands.lean += 0.05 * answers;
  }

  // Their own mug: under the spout and back, and to the lips.
  const slid = standing(mug, seat, t, who);
  if (offers && who.s && t > offers[0] && t < offers[1] + 2.1) {
    const reach = Math.min(
      ramp(t, offers[0], offers[0] + 0.8),
      1 - ramp(t, offers[1] + 1.4, offers[1] + 2.1)
    );
    grip(own, mug, side, reach);
    out.free = 1 - reach;
    hands.lean += (seat === 'w' ? 0.3 : 0.42) * slid;
    hands.twist += (seat === 'w' ? 0.3 : 0.12) * slid;
    out.held = Math.min(
      ramp(t, offers[0] + 0.8, offers[0] + 1.2),
      1 - ramp(t, offers[1] + 1.05, offers[1] + 1.4)
    );
  }
  const now = sipNow(sips, t);
  if (now.reach > 0) {
    raiseMug(mug, lips, side, now.lift, now.tip);
    grip(own, mug, side, now.reach);
    out.held = now.held;
  }
  const { lift, tip } = now;
  out.free = Math.min(out.free, 1 - now.reach, 1 - tells, 1 - answers);
  hands.lean += 0.12 * now.reach * (1 - lift) - 0.1 * tip;

  // The pot, for whoever pours.
  if (seat === 's') {
    potAt(pot, who.s ? t : -1);
    const reach = who.s
      ? Math.min(ramp(t, POT.reach, POT.up - 0.1), 1 - ramp(t, POT.down + 0.1, POT.away))
      : 0;
    if (reach > 0) {
      gripOf(aim, pot, -1, POT_BAR);
      toward(right, reach);
      out.free = Math.min(out.free, 1 - reach);
      out.potHeld = Math.min(ramp(t, POT.up, POT.up + 0.4), 1 - ramp(t, POT.down - 0.4, POT.down));
      // She leans after the spout, and steadies the lid.
      const far = ramp(pot.z, 0.5, 0.78) * reach;
      hands.lean += 0.06 * reach + 0.3 * far;
      hands.twist += (0.12 + 0.5 * ramp(pot.x, 0.05, 0.4)) * reach;
    } else if (t > POT.away) put(right, LAP_RIGHT, LAP_RIGHT, 0);
  }

  // Eyes: from one mark to the next in half a second.
  const list = LOOKS[seat];
  let i = 0;
  while (i < list.length - 1 && t >= list[i + 1][0]) i++;
  mark(seat, present(list[Math.max(0, i - 1)][1], who), here);
  mark(seat, present(list[i][1], who), there);
  const s = i === 0 ? 1 : ramp(t, list[i][0], list[i][0] + 0.55);
  const still = 1 - 0.85 * lift;
  hands.lookYaw = (here.yaw + (there.yaw - here.yaw) * s) * still;
  hands.lookPitch = here.pitch + (there.pitch - here.pitch) * s;
  hands.lookPitch += (0.1 - 0.34 * tip - hands.lookPitch) * lift;
  hands.twist += 0.16 * hands.lookYaw * (1 - lift) * (1 - 0.7 * out.potHeld);

  // A laugh begins at one end of the table and goes round it.
  let laugh = 0;
  if (who.n)
    for (const [from, to, hard] of TEA_LAUGHS)
      laugh = Math.max(
        laugh,
        hard * bump(t, from + laughs.after, to - (1 - laughs.hard) * 2.4, 0.9)
      );
  laugh *= 1 - Math.max(lift, now.reach * 0.6);
  const beat = Math.abs(wave(t + laughs.after, 0.46));
  const loud = laugh * laughs.hard;
  // One doubles over the table, one is thrown back with a hand on the chest.
  const doubles = seat === 'w' || seat === 'n';
  out.shake = loud * (doubles ? 0.17 : -0.2) + laugh * 0.045 * beat;
  hands.lookPitch += loud * (doubles ? 0.1 : -0.3) - 0.05 * laugh * beat;
  if (!doubles && out.free > 0)
    ease(side > 0 ? right : left, side > 0 ? ON_CHEST_RIGHT : ON_CHEST, loud * out.free);
  // They smile as the fish grows, and for a while after.
  const amused = who.n
    ? Math.max(bump(t, 19.6, 37, 1.6) * 0.5, bump(t, 47, 60, 1.4) * 0.45, tells * 0.3)
    : 0;
  out.smile = Math.max(laugh, amused * (1 - lift));
  const talk = Math.max(tells * (t < 26.4 ? 1 : 0), answers);
  const vowel = Math.max(0, wave(t, 0.37) * (0.7 + 0.3 * wave(t, 1.13)));
  out.mouth = Math.max(
    talk * (0.1 + 0.42 * vowel) * (t % 3.1 < 2.55 ? 1 : 0.1),
    laugh * laughs.hard * (0.32 + 0.3 * beat),
    0.18 * lift * (1 - tip)
  );
  // Whoever listens nods now and then.
  out.nod =
    talk > 0 || laugh > 0 || lift > 0
      ? 0
      : 0.11 * bump((t + laughs.after * 5.3) % 6.7, 1.2, 2, 0.35) * (t > 9 ? 1 : 0);
}
const WELCOMES: Grip = [0.37, 0.93, 0.33, 0.7, 0.14, 0.68, -0.2, 0.92, 0.32, 0.12];
const WELCOMES_RIGHT = flip(WELCOMES);
/**
 * Whoever is nearest to somebody who walks up makes room: they turn to them, draw back a
 * little from the table and open a hand to the place beside them. `bearing` is where the
 * visitor stands, from straight ahead (+ to their left).
 */
export function makeRoom(out: TeaMoment, amount: number, bearing: number) {
  const s = amount * out.free;
  if (s <= 0) return;
  const { hands } = out;
  ease(bearing > 0 ? hands.left : hands.right, bearing > 0 ? WELCOMES : WELCOMES_RIGHT, s);
  const turn = Math.max(-1.05, Math.min(1.05, bearing));
  hands.lookYaw += (turn - hands.lookYaw) * s;
  hands.lookPitch += (-0.12 - hands.lookPitch) * s;
  hands.twist += (turn * 0.24 - hands.twist) * s;
  hands.lean += (-0.05 - hands.lean) * s;
  out.smile = Math.max(out.smile, 0.65 * s);
  out.nod += 0.1 * s;
}
/** Nobody looks at an empty chair. */
const present = (at: Mark, who: TeaCompany): Mark =>
  (at === 'w' || at === 'n' || at === 'e' || at === 's') && !who[at] ? 'far' : at;

const aim = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, px: 0, py: -1, pz: 0, curl: 0 };
function toward(hand: FlourTestState['left'], share: number) {
  for (const key of ['x', 'y', 'z', 'fx', 'fy', 'fz', 'px', 'py', 'pz'] as const)
    hand[key] += (aim[key] - hand[key]) * share;
  hand.curl += (aim.curl * ramp(share, 0.75, 1) + 0.25 * (1 - share) - hand.curl) * share;
}
function grip(hand: FlourTestState['left'], mug: MugPose, side: Side, share: number) {
  gripOf(aim, mug, side);
  toward(hand, share);
}
