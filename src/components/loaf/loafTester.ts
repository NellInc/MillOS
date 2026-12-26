/**
 * The tester's flour, tipped into the sieve that the technician holds out at the laboratory's
 * bench (art entry C13, `simulation/sampleRound.ts`). Both read one second of one visit, and
 * the technician's own test (B18) is what follows from it: that very flour is sifted, scooped
 * up and weighed while the tester looks on.
 */
import * as THREE from 'three';
import { FLOUR_LAB } from '../../constants/flourLab';
import {
  STANDARD_HOURS_PER_REAL_SECOND,
  WALK_HOURS_PER_METRE,
  type CommunityPerson,
} from '../../simulation/communityLife';
import { walkingLegMetres } from '../../simulation/millCommute';
import {
  POURS,
  SAMPLE_FACING,
  SAMPLE_ROUND_ON,
  SAMPLE_SECONDS,
  SAMPLE_STAND,
  sampleMoment,
  TIN_DOWN,
  TIN_SPOT,
  type SampleMoment,
} from '../../simulation/sampleRound';
import { ease, follow, look, mirror, put, SIDE, walkingHands } from '../market/marketHands';
import type { Grip, Look, Row } from '../market/marketHands';
import {
  createFlourTestState,
  FLOUR_TEST_BENCH,
  FLOUR_TEST_SECONDS,
  SIEVE_OFFERED,
  type FlourTestCue,
  type SieveOffer,
  type TestHand,
} from '../workers/flourTest';
import type { LoafWork } from './loafBaker';

const smooth = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

/* ------------------------------------------------------------------ the technician */

/** The visit to the laboratory: seconds since the tester stood there, below nought before. */
export const VISIT = { second: -Infinity };
/** The sieve is taken up as the tester comes to the bench, held out, and then goes on its way. */
const TAKES_UP = -1.5;
const HELD_AT = 0.8;
const SIFTS = 3.7;
/** Seconds before that in which the test comes round so that it begins just then. */
const COMES_ROUND = 40;
/** What is in the sieve before the tin has been tipped into it, of what it holds then. */
const LEFT_OVER = 0.2;

const offer: SieveOffer = { out: 0, load: 1, eyes: 0, lookYaw: 0, lookPitch: 0 };
const during: { at?: number; offer?: SieveOffer } = { offer };
/** Up at whoever has come, into the sieve as it fills, and up again with a word. */
const OFFER_LOOK: readonly Look[] = [
  [-1.2, 0, 0, -0.8, -0.12],
  [0.8, 0, 0, -0.85, -0.16],
  [1.5, 0, 0, -0.62, 0.32],
  [2.8, 0, 0, -0.62, 0.34],
  [3.3, 0, 0, -0.8, -0.16],
  [4, 0, 0, -0.8, -0.14],
];
const looks = createFlourTestState();
let last = -Infinity;

/** What a visit makes of the technician's test: the second it is at, and the sieve held out. */
export function technicianVisit(seconds: number, cut: boolean): typeof during | undefined {
  const { second } = VISIT;
  const passed = second - last;
  last = second;
  if (!(second > TAKES_UP - COMES_ROUND && second < SAMPLE_SECONDS)) return undefined;
  if (second < TAKES_UP) {
    // A little faster or slower than by itself, so that the last test ends as this begins.
    const to = TAKES_UP - second;
    const left = FLOUR_TEST_SECONDS - seconds;
    const rounds = Math.max(0, Math.round((to - left) / FLOUR_TEST_SECONDS));
    const pace = Math.max(0.6, Math.min(1.7, (left + rounds * FLOUR_TEST_SECONDS) / to));
    during.at =
      cut || !(passed >= 0 && passed < 1)
        ? FLOUR_TEST_SECONDS - (to % FLOUR_TEST_SECONDS)
        : (seconds + passed * pace) % FLOUR_TEST_SECONDS;
  } else during.at = Math.min(HELD_AT, second - TAKES_UP) + Math.max(0, second - SIFTS);
  offer.out = smooth(second, -1.3, -0.3) * (1 - smooth(second, 3.1, 3.8));
  // While the sieve stands empty for the last time, what will be poured back becomes little.
  offer.load =
    second < TAKES_UP - 6
      ? 1
      : LEFT_OVER + (1 - LEFT_OVER) * smooth(second, POURS.from + 0.1, POURS.until + 0.1);
  offer.eyes = smooth(second, -1.1, -0.4) * (1 - smooth(second, 3.6, 4.2));
  look(looks, OFFER_LOOK, second);
  offer.lookYaw = looks.lookYaw;
  offer.lookPitch = looks.lookPitch;
  return during;
}

/* ---------------------------------------------------------------------- the tester */

/** The tin, in the world, and the flour that runs out of it. */
export const SAMPLE_TIN = {
  shown: false,
  foot: new THREE.Vector3(),
  up: new THREE.Vector3(0, 1, 0),
  /** How full it is, 0 to 1. */
  level: 1,
  /** How much is running out now, 0 to 1, from where, and down to what height. */
  runs: 0,
  lip: new THREE.Vector3(),
  lands: 0,
  second: 0,
};
/** The tin is held a little above its middle; its width and its height over that. */
const HOLD = 0.047;
const ROUND = 0.043;
const OVER = 0.087 - HOLD;
/** From the palm's middle to the tin's: half the tin, and the hand itself. */
const PALM = 0.064;
const ALONG = 0.022;

const [FS, FC] = [Math.sin(SAMPLE_FACING), Math.cos(SAMPLE_FACING)];
/** A place in the world, in the frame of the tester at the bench. */
const there = (x: number, z: number): [number, number] => {
  const [dx, dz] = [x - SAMPLE_STAND[0], z - SAMPLE_STAND[2]];
  return [dx * FC - dz * FS, dx * FS + dz * FC];
};
const SIEVE = there(FLOUR_LAB.post[0] + SIEVE_OFFERED.x, FLOUR_LAB.post[2] + SIEVE_OFFERED.z);
const BRIM = SIEVE_OFFERED.y + FLOUR_TEST_BENCH.sieve.height / 2;
const SPOT = there(TIN_SPOT[0], TIN_SPOT[2]);
/** Where the hand holds the tin, how far it is tipped to the left, and where the fingers point. */
type TinRow = readonly [
  second: number,
  x: number,
  y: number,
  z: number,
  tip: number,
  fx: number,
  fy: number,
  fz: number,
];
const [SX, SZ] = SIEVE;
const CARRIED = [-0.035, 1.03, 0.3, 0, 0.42, 0.02, 0.9] as const;
const OVER_IT = [SX - 0.012, BRIM + 0.115, SZ - 0.01] as const;
const DOWN = [SPOT[0], TIN_SPOT[1] + HOLD, SPOT[1]] as const;
const TIN: readonly TinRow[] = [
  [0, ...CARRIED],
  [0.15, ...CARRIED],
  [1.15, OVER_IT[0] - 0.05, OVER_IT[1] + 0.03, OVER_IT[2] - 0.05, 0.35, 0.2, -0.05, 0.98],
  [1.75, ...OVER_IT, 1.5, 0.12, -0.1, 0.98],
  [2.45, ...OVER_IT, 2.02, 0.12, -0.12, 0.98],
  [3.05, ...OVER_IT, 2.08, 0.12, -0.12, 0.98],
  [3.8, OVER_IT[0] - 0.13, OVER_IT[1] + 0.02, OVER_IT[2] - 0.12, 0.35, 0.15, -0.1, 0.98],
  [4.65, DOWN[0], DOWN[1] + 0.09, DOWN[2] - 0.01, 0, 0.12, -0.22, 0.97],
  [TIN_DOWN, ...DOWN, 0, 0.12, -0.18, 0.97],
  [TIN_DOWN + 0.3, ...DOWN, 0, 0.12, -0.18, 0.97],
];
const tin = [0, 0, 0, 0, 0, 0, 0];
/** Through the rows without stopping, but for where one repeats. */
function tinAt(second: number) {
  let i = 0;
  while (i < TIN.length - 2 && second >= TIN[i + 1][0]) i++;
  const [a, b] = [TIN[i], TIN[i + 1]];
  const [before, after] = [TIN[Math.max(0, i - 1)], TIN[Math.min(TIN.length - 1, i + 2)]];
  const span = b[0] - a[0];
  const s = Math.max(0, Math.min(1, (second - a[0]) / span));
  const slope = (k: number, p: TinRow, m: TinRow, n: TinRow) =>
    p === m || m === n || p[k] === m[k] || m[k] === n[k]
      ? 0
      : ((n[k] - p[k]) / (n[0] - p[0])) * span;
  for (let k = 1; k < 8; k++)
    tin[k - 1] =
      (2 * s ** 3 - 3 * s ** 2 + 1) * a[k] +
      (s ** 3 - 2 * s ** 2 + s) * slope(k, before, a, b) +
      (3 * s ** 2 - 2 * s ** 3) * b[k] +
      (s ** 3 - s ** 2) * slope(k, a, b, after);
  // Two knocks shake the last of it out.
  const knock = smooth(second, 2.6, 2.66) * (1 - smooth(second, 3, 3.06));
  tin[1] -= 0.013 * knock * Math.abs(Math.sin((second - 2.6) * Math.PI * 5));
}
const fingers = new THREE.Vector3();
const palm = new THREE.Vector3();
const across = new THREE.Vector3();
const up = new THREE.Vector3();
/** The right hand round the tin, for where the tin is; `up` is left as the tin's own axis. */
function roundTheTin(hand: TestHand) {
  const [x, y, z, tip, fx, fy, fz] = tin;
  fingers.set(fx, fy, fz).normalize();
  across.set(0, 1, 0).cross(fingers).normalize();
  up.crossVectors(fingers, across);
  palm.copy(across).multiplyScalar(Math.cos(tip)).addScaledVector(up, -Math.sin(tip));
  up.multiplyScalar(Math.cos(tip)).addScaledVector(across, Math.sin(tip));
  hand.x = x - palm.x * PALM - fingers.x * ALONG;
  hand.y = y - palm.y * PALM - fingers.y * ALONG;
  hand.z = z - palm.z * PALM - fingers.z * ALONG;
  [hand.fx, hand.fy, hand.fz] = [fingers.x, fingers.y, fingers.z];
  [hand.px, hand.py, hand.pz] = [palm.x, palm.y, palm.z];
  hand.curl = 0.52;
}

/** That hand then lies on the bench's edge, and the tester leans on it to look. */
const LEANS: Grip = [-0.115, 0.772, 0.44, 0.22, -0.12, 0.97, 0.05, -1, -0.1, 0.16];
const leftSide = mirror(SIDE);
const LEFT: readonly Row[] = [
  [0, leftSide],
  [0.4, leftSide],
  // Out a little to the side, for balance, while the other arm is out.
  [1.5, [0.27, 0.86, 0.12, -0.1, -0.86, 0.5, -1, 0, 0, 0.25]],
  [3, [0.27, 0.86, 0.12, -0.1, -0.86, 0.5, -1, 0, 0, 0.25]],
  [4.4, leftSide],
  [SAMPLE_SECONDS, leftSide],
];
const LOOK: readonly Look[] = [
  // To the technician, into the sieve, to them again; then the tray, the dial, and a last word.
  [0, 0.03, 0.05, 0.6, 0.22],
  [0.5, 0.06, 0.04, 0.6, 0.24],
  [1.6, 0.42, 0.22, 0, 0.36],
  [3.05, 0.44, 0.22, 0, 0.38],
  [3.85, 0.22, 0.05, 0.6, 0.2],
  [4.3, 0.4, 0.1, -0.1, 0.32],
  [TIN_DOWN, 0.5, 0.14, -0.3, 0.34],
  [5.9, 0.42, 0.14, 0.24, 0.3],
  [8.4, 0.44, 0.14, 0.24, 0.3],
  [9.2, 0.4, 0.14, 0.26, 0.2],
  [10.3, 0.4, 0.14, 0.26, 0.2],
  [10.9, 0.08, 0.04, 0.6, 0.2],
  [11.9, 0.05, 0.02, 0.6, 0.18],
  [SAMPLE_SECONDS, 0, 0, 0, 0],
];

export function loafTester(person: CommunityPerson): LoafWork | null {
  if (!SAMPLE_ROUND_ON || person.id !== 'mill-quality') return null;
  const { stops, phase } = person;
  const leaves = stops[0].hours;
  let arrives = leaves;
  let period = 0;
  const stand = stops.findIndex(({ position }) => position === SAMPLE_STAND);
  stops.forEach(({ position, hours }, i) => {
    const on = walkingLegMetres(position, stops[(i + 1) % stops.length].position);
    if (i < stand) arrives += on * WALK_HOURS_PER_METRE;
    period += hours + on * WALK_HOURS_PER_METRE;
  });
  const now: SampleMoment = { does: null, second: 0 };
  const cue: FlourTestCue = {
    state: createFlourTestState(),
    seconds: 0,
    weight: 0,
    fromBody: true,
    bare: true,
  };
  const { state } = cue;
  return (pose, hour, yaw) => {
    const into = (((hour + phase) % period) + period) % period;
    sampleMoment(into, leaves, arrives, STANDARD_HOURS_PER_REAL_SECOND, now);
    VISIT.second = (into - arrives) / STANDARD_HOURS_PER_REAL_SECOND;
    const at = SAMPLE_TIN;
    // Empty on the bench until the next one is on its way.
    at.shown = true;
    at.runs = 0;
    at.level = 0;
    if (!now.does || (now.does === 'give' && now.second > TIN_DOWN)) {
      at.foot.set(...TIN_SPOT);
      at.up.set(0, 1, 0);
    }
    if (!now.does) return undefined;
    const second = now.does === 'give' ? now.second : 0;
    cue.seconds = cue.posed = now.second;
    tinAt(second);
    put(state.right, SIDE, SIDE, 0);
    put(state.left, leftSide, leftSide, 0);
    if (now.does === 'give') {
      follow(state.left, LEFT, second);
      look(state, LOOK, second);
      cue.weight = 1 - smooth(second, SAMPLE_SECONDS - 0.9, SAMPLE_SECONDS);
      roundTheTin(state.right);
      // The hand opens, and goes to the bench's edge.
      state.right.curl *= 1 - 0.6 * smooth(second, TIN_DOWN, TIN_DOWN + 0.35);
      const lets = smooth(second, TIN_DOWN + 0.25, TIN_DOWN + 1);
      ease(state.right, LEANS, lets);
      state.right.y += 0.09 * Math.sin(Math.PI * lets);
      ease(state.right, SIDE, smooth(second, 10.8, 11.9));
    } else {
      state.lean = state.twist = state.lookYaw = state.lookPitch = 0;
      const feet = pose.steps?.feet;
      const stride = feet
        ? ((feet[0].x - feet[1].x) * Math.sin(yaw) + (feet[0].z - feet[1].z) * Math.cos(yaw)) / 0.62
        : 0;
      walkingHands(state, pose.steps?.walk ?? 0, stride, false);
      roundTheTin(state.right);
      cue.weight = smooth(now.second, 0, 0.6);
    }
    at.level = 1 - smooth(second, POURS.from - 0.1, POURS.until);
    if (second <= TIN_DOWN) {
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      const [px, py, pz] = pose.position;
      const world = (out: THREE.Vector3, x: number, y: number, z: number) =>
        out.set(px + x * c + z * s, py + y, pz - x * s + z * c);
      world(at.foot, tin[0] - up.x * HOLD, tin[1] - up.y * HOLD, tin[2] - up.z * HOLD);
      // The lowest part of the brim, where it runs out: down and square to the tin's axis.
      const side = ROUND / Math.max(0.05, Math.hypot(up.x, up.z));
      world(
        at.lip,
        tin[0] + up.x * OVER + up.x * up.y * side,
        tin[1] + up.y * OVER - (up.x * up.x + up.z * up.z) * side,
        tin[2] + up.z * OVER + up.z * up.y * side
      );
      at.up.set(up.x * c + up.z * s, up.y, -up.x * s + up.z * c);
      at.runs =
        smooth(second, POURS.from, POURS.from + 0.2) *
        (1 - 0.75 * smooth(second, 2.45, 2.7)) *
        (1 - smooth(second, POURS.until - 0.1, POURS.until + 0.05));
      at.lands = SIEVE_OFFERED.y + 0.012;
      at.second = second;
    }
    return cue;
  };
}
