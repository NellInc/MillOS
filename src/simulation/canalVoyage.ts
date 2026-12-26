/**
 * The narrowboat's day (ART E8): out from the mill wharf, up through the lock,
 * a call at the landing above it, round in the bay, and home the same way.
 *
 * It is a pure function of the game's hour, so pause, pace and rewind all hold
 * and two pages at the same hour show the same boat. One second below is one
 * second at the standard pace (`STANDARD_GAME_SPEED`: 30 game seconds). The
 * load is scenery: nothing in the plant reads the boat, and it reads nothing.
 */
import {
  CANAL_BAYS,
  CANAL_HALF_WATER,
  CANAL_LEVELS,
  CANAL_LIFT,
  CANAL_X,
} from '../constants/canalLockLayout';
import { CANAL_BOAT_BUILT, CANAL_BOAT_OUTLINE } from '../constants/canalBoatShape';
import { STANDARD_GAME_SPEED } from './pace';

/** Seconds at standard pace in one game hour. */
const SECONDS_PER_HOUR = 3600 / STANDARD_GAME_SPEED;

/** Four sailings a day, none in the small hours. It is home again well before the next. */
export const CANAL_SAILINGS = [8.2, 12.2, 16.2, 20.2] as const;

/** Where the boat lies: hull and fenders just off the coping. */
// ART E8boat: 1.5, and the older hull below, go when E8boat is on for good.
const ALONGSIDE = CANAL_X - CANAL_HALF_WATER + (CANAL_BOAT_BUILT ? 1.24 : 1.5);
export const CANAL_BERTH = { x: ALONGSIDE, z: 15 } as const;
export const CANAL_LANDING = { x: ALONGSIDE, z: 92 } as const;
/** The middle of the chamber: 0.7 m clear of the lower leaves' swing at the stern. */
export const CANAL_CHAMBER_STOP = { x: CANAL_X, z: 60 } as const;
const [WEST_BAY, EAST_BAY] = CANAL_BAYS;

/** Outline of the hull at its widest, half-breadth by distance from the middle. */
const BROAD_HULL: readonly (readonly [along: number, half: number])[] = [
  [-6.475, 0.3],
  [-6.2, 0.9],
  [-5.5, 1.18],
  [-4.5, 1.32],
  [-3.8, 1.355],
  [3.8, 1.355],
  [4.5, 1.3],
  [5.5, 1.16],
  [6.1, 0.64],
  [6.475, 0.3],
];
export const CANAL_HULL = CANAL_BOAT_BUILT ? CANAL_BOAT_OUTLINE : BROAD_HULL;

export type CanalLeg =
  | 'moored'
  | 'cast-off'
  | 'to-lock'
  | 'shut-lower'
  | 'fill'
  | 'open-upper'
  | 'to-landing'
  | 'landing'
  | 'turn-above'
  | 'back-to-lock'
  | 'shut-upper'
  | 'empty'
  | 'open-lower'
  | 'out-of-lock'
  | 'turn-below'
  | 'astern'
  | 'tie-up';

export interface CanalVoyageSample {
  leg: CanalLeg;
  /** 0 to 1 through the leg. */
  t: number;
  /** Seconds at standard pace since casting off; -1 while moored. */
  seconds: number;
  /** The boat's middle, and the height of the water it floats on. */
  x: number;
  z: number;
  water: number;
  /** Heading, continuous through a voyage: 0 bow south, pi bow north, 2 pi bow south again. */
  yaw: number;
  /** Metres a second at standard pace, astern negative. */
  speed: number;
  /** Radians a second, for the tiller and the wash. */
  turning: number;
  /** Water in the chamber. */
  chamber: number;
  /** Leaves: 0 shut, 1 folded back. */
  lower: number;
  upper: number;
  /** Paddles: 0 down, 1 wound up. */
  lowerPaddle: number;
  upperPaddle: number;
  /** Water through the paddles now: 1 at its strongest, filling above 0, emptying below. */
  flow: number;
  /** The mooring lines: 0 made fast ashore, 1 coiled on deck. */
  lines: number;
  /** Where the lines' shore ends belong now. */
  mooring: 'wharf' | 'landing';
}

export function createCanalVoyageSample(): CanalVoyageSample {
  return {
    leg: 'moored',
    t: 0,
    seconds: -1,
    x: CANAL_BERTH.x,
    z: CANAL_BERTH.z,
    water: CANAL_LEVELS.low,
    yaw: 0,
    speed: 0,
    turning: 0,
    chamber: CANAL_LEVELS.low,
    lower: 0,
    upper: 0,
    lowerPaddle: 0,
    upperPaddle: 0,
    flow: 0,
    lines: 0,
    mooring: 'wharf',
  };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const ramp = (at: number, from: number, to: number) => smooth((at - from) / (to - from));

/**
 * A run that gathers way over `up` seconds, holds it and loses it over `down`.
 * Returns the share of the distance covered and, in `rate`, its slope against t.
 */
const _run = { at: 0, rate: 0 };
function run(t: number, seconds: number, up: number, down: number) {
  const area = (u: number) => u * u * u - (u * u * u * u) / 2;
  const way = (u: number) => u * u * (3 - 2 * u);
  const total = seconds - (up + down) / 2;
  const s = clamp(t) * seconds;
  if (s < up) {
    _run.at = (area(s / up) * up) / total;
    _run.rate = way(s / up) / total;
  } else if (s < seconds - down) {
    _run.at = (s - up / 2) / total;
    _run.rate = 1 / total;
  } else {
    const u = (seconds - s) / down;
    _run.at = 1 - (area(u) * down) / total;
    _run.rate = way(u) / total;
  }
  return _run;
}

/**
 * The chamber: the flow is strongest just after the paddles are up and dies
 * away as the two levels meet, as the head of water does.
 */
const PADDLE_SHARE = 0.16;
function chamberShare(t: number) {
  const span = 1 - PADDLE_SHARE / 2;
  const u = t < PADDLE_SHARE ? (t * t) / (2 * PADDLE_SHARE) : t - PADDLE_SHARE / 2;
  const head = 1 - clamp(u / span);
  return { at: 1 - head * head, flow: head * clamp(t / PADDLE_SHARE) };
}

interface Leg {
  name: CanalLeg;
  seconds: number;
  /** Which water the boat floats on. */
  on: 'low' | 'chamber' | 'high';
}
/**
 * ART E8boat: a paddle waits for whoever winds it. They have the lockside to walk first,
 * and wind it down again once the gates are back and the boat is on her way.
 */
const WALK_UP = CANAL_BOAT_BUILT ? 16 : 0;
const WALK_DOWN = CANAL_BOAT_BUILT ? 20 : 0;
const RUN_SECONDS = 38;
/** Seconds into opening a pair of gates at which its paddles go down, from and to. */
const PADDLES_DOWN: readonly [number, number] = CANAL_BOAT_BUILT ? [15.5, 18.5] : [5, 8];
export const CANAL_PADDLES = { up: 4.5, fill: WALK_UP, empty: WALK_DOWN, down: PADDLES_DOWN };
const CRUISE = 1.25;
const way = (metres: number, speed = CRUISE, lost = 6) => metres / speed + lost;
const LEGS: readonly Leg[] = [
  { name: 'cast-off', seconds: 7, on: 'low' },
  { name: 'to-lock', seconds: way(CANAL_CHAMBER_STOP.z - CANAL_BERTH.z), on: 'low' },
  { name: 'shut-lower', seconds: 10, on: 'chamber' },
  { name: 'fill', seconds: WALK_UP + RUN_SECONDS, on: 'chamber' },
  { name: 'open-upper', seconds: 11, on: 'chamber' },
  { name: 'to-landing', seconds: way(CANAL_LANDING.z - CANAL_CHAMBER_STOP.z), on: 'high' },
  { name: 'landing', seconds: CANAL_BOAT_BUILT ? 30 : 26, on: 'high' },
  { name: 'turn-above', seconds: 34, on: 'high' },
  { name: 'back-to-lock', seconds: way(EAST_BAY.z - CANAL_CHAMBER_STOP.z), on: 'high' },
  { name: 'shut-upper', seconds: 10, on: 'chamber' },
  { name: 'empty', seconds: WALK_DOWN + RUN_SECONDS, on: 'chamber' },
  { name: 'open-lower', seconds: 11, on: 'chamber' },
  { name: 'out-of-lock', seconds: way(CANAL_CHAMBER_STOP.z - WEST_BAY.z), on: 'low' },
  { name: 'turn-below', seconds: 32, on: 'low' },
  { name: 'astern', seconds: way(WEST_BAY.z - CANAL_BERTH.z, 0.85), on: 'low' },
  { name: 'tie-up', seconds: 7, on: 'low' },
];
const STARTS: readonly number[] = LEGS.reduce<number[]>(
  (starts, leg) => [...starts, starts[starts.length - 1] + leg.seconds],
  [0]
);
export const CANAL_VOYAGE_SECONDS = STARTS[LEGS.length];
export const CANAL_VOYAGE_HOURS = CANAL_VOYAGE_SECONDS / SECONDS_PER_HOUR;
/** When each leg starts, seconds after casting off. */
export const canalLegStart = (name: Exclude<CanalLeg, 'moored'>) =>
  STARTS[LEGS.findIndex((leg) => leg.name === name)];

/**
 * A stretch under way: z runs from `z0` to `z1`, and the boat crosses from `x0`
 * to `x1` between `from` and `to`, heading where it goes (or away from it, astern).
 */
const OPEN_WATER = 2.6;
function follow(
  out: CanalVoyageSample,
  t: number,
  seconds: number,
  z0: number,
  z1: number,
  x0: number,
  x1: number,
  from: number,
  to: number,
  yaw: number,
  astern = false
) {
  const { at, rate } = run(t, seconds, 5, 7);
  out.z = z0 + (z1 - z0) * at;
  const u = clamp((out.z - from) / (to - from));
  out.x = x0 + (x1 - x0) * smooth(u);
  const slope = ((x1 - x0) * 30 * u * u * (1 - u) * (1 - u)) / (to - from);
  // Bow south, a course toward +x turns the bow that way; bow north, the other.
  // Beside a wall it is poled off or drifts in level: turning there would swing
  // the far end into the stone.
  const off = out.x - CANAL_BERTH.x;
  out.yaw = yaw + Math.atan(slope) * smooth(off / OPEN_WATER);
  out.speed = Math.abs(z1 - z0) * rate * Math.hypot(1, slope) * (astern ? -1 : 1);
}

/** Turning in a bay: the boat first draws off to its middle, then swings right round. */
function swing(
  out: CanalVoyageSample,
  t: number,
  seconds: number,
  x0: number,
  z0: number,
  bay: { x: number; z: number },
  yaw: number,
  drawOff: number
) {
  const move = smooth(t / drawOff);
  out.x = x0 + (bay.x - x0) * move;
  out.z = z0 + (bay.z - z0) * move;
  const start = drawOff * 0.42;
  const { at, rate } = run((t - start) / (1 - start), seconds * (1 - start), 8, 9);
  const turning = t > start;
  out.yaw = yaw + Math.PI * (turning ? at : 0);
  out.turning = turning ? Math.PI * rate : 0;
}

const DAY_HOURS = 24;

/** The boat, the gates and the water at a world hour (days times 24, plus the hour). */
export function sampleCanalVoyage(worldHour: number, out: CanalVoyageSample): CanalVoyageSample {
  const hour = Number.isFinite(worldHour) ? ((worldHour % DAY_HOURS) + DAY_HOURS) % DAY_HOURS : 12;
  let sailed = CANAL_SAILINGS[0] as number;
  for (const sailing of CANAL_SAILINGS) if (hour >= sailing) sailed = sailing;
  const seconds = (hour - sailed) * SECONDS_PER_HOUR;
  // At rest: moored, chamber empty, everything shut.
  out.leg = 'moored';
  out.t = 0;
  out.seconds = -1;
  out.x = CANAL_BERTH.x;
  out.z = CANAL_BERTH.z;
  out.yaw = 0;
  out.speed = 0;
  out.turning = 0;
  out.chamber = out.water = CANAL_LEVELS.low;
  out.lower = out.upper = out.lowerPaddle = out.upperPaddle = out.flow = out.lines = 0;
  out.mooring = 'wharf';
  if (seconds < 0 || seconds >= CANAL_VOYAGE_SECONDS) return out;

  let index = 0;
  while (index < LEGS.length - 1 && seconds >= STARTS[index + 1]) index++;
  const leg = LEGS[index];
  const t = clamp((seconds - STARTS[index]) / leg.seconds);
  out.leg = leg.name;
  out.t = t;
  out.seconds = seconds;
  out.lines = 1;
  const since = (name: Exclude<CanalLeg, 'moored'>) => seconds - canalLegStart(name);

  // The lock, all of it by the same clock.
  const filled = chamberShare(clamp((since('fill') - WALK_UP) / RUN_SECONDS));
  const emptied = chamberShare(clamp((since('empty') - WALK_DOWN) / RUN_SECONDS));
  out.chamber = CANAL_LEVELS.low + CANAL_LIFT * (filled.at - emptied.at);
  out.flow =
    filled.flow * Number(leg.name === 'fill') - emptied.flow * Number(leg.name === 'empty');
  // Somebody has the lower gates open by the time the boat is there.
  const lower =
    ramp(since('to-lock'), 1, 12) -
    ramp(since('shut-lower'), 0, 9.5) +
    ramp(since('open-lower'), 0.5, 10.5) -
    ramp(since('turn-below'), 3, 14);
  out.lower = Math.max(0, lower);
  out.upper = ramp(since('open-upper'), 0.5, 10.5) - ramp(since('shut-upper'), 0, 9.5);
  const wound = (from: number) => ramp(from, 0, CANAL_PADDLES.up);
  out.upperPaddle = wound(since('fill') - WALK_UP) - ramp(since('open-upper'), ...PADDLES_DOWN);
  out.lowerPaddle = wound(since('empty') - WALK_DOWN) - ramp(since('open-lower'), ...PADDLES_DOWN);

  switch (leg.name) {
    case 'cast-off':
      out.lines = t;
      break;
    case 'to-lock':
      follow(
        out,
        t,
        leg.seconds,
        CANAL_BERTH.z,
        CANAL_CHAMBER_STOP.z,
        CANAL_BERTH.x,
        CANAL_X,
        CANAL_BERTH.z,
        CANAL_BERTH.z + 26,
        0
      );
      break;
    case 'shut-lower':
    case 'fill':
    case 'open-upper':
      out.x = CANAL_CHAMBER_STOP.x;
      out.z = CANAL_CHAMBER_STOP.z;
      break;
    case 'to-landing':
      follow(
        out,
        t,
        leg.seconds,
        CANAL_CHAMBER_STOP.z,
        CANAL_LANDING.z,
        CANAL_X,
        CANAL_LANDING.x,
        74,
        CANAL_LANDING.z,
        0
      );
      break;
    case 'landing':
      out.x = CANAL_LANDING.x;
      out.z = CANAL_LANDING.z;
      out.mooring = 'landing';
      out.lines = 1 - ramp(t, 0, 0.2) + ramp(t, 0.8, 1);
      break;
    case 'turn-above':
      swing(out, t, leg.seconds, CANAL_LANDING.x, CANAL_LANDING.z, EAST_BAY, 0, 0.5);
      break;
    case 'back-to-lock':
      follow(
        out,
        t,
        leg.seconds,
        EAST_BAY.z,
        CANAL_CHAMBER_STOP.z,
        EAST_BAY.x,
        CANAL_X,
        EAST_BAY.z,
        75,
        Math.PI
      );
      break;
    case 'shut-upper':
    case 'empty':
    case 'open-lower':
      out.x = CANAL_CHAMBER_STOP.x;
      out.z = CANAL_CHAMBER_STOP.z;
      out.yaw = Math.PI;
      break;
    case 'out-of-lock':
      follow(
        out,
        t,
        leg.seconds,
        CANAL_CHAMBER_STOP.z,
        WEST_BAY.z,
        CANAL_X,
        WEST_BAY.x,
        45,
        WEST_BAY.z,
        Math.PI
      );
      break;
    case 'turn-below':
      swing(out, t, leg.seconds, WEST_BAY.x, WEST_BAY.z, WEST_BAY, Math.PI, 0.1);
      break;
    case 'astern':
      follow(
        out,
        t,
        leg.seconds,
        WEST_BAY.z,
        CANAL_BERTH.z,
        WEST_BAY.x,
        CANAL_BERTH.x,
        WEST_BAY.z,
        CANAL_BERTH.z,
        2 * Math.PI,
        true
      );
      break;
    case 'tie-up':
      out.yaw = 2 * Math.PI;
      out.lines = 1 - t;
      break;
  }
  out.water =
    leg.on === 'low' ? CANAL_LEVELS.low : leg.on === 'high' ? CANAL_LEVELS.high : out.chamber;
  return out;
}

/**
 * The tiller, radians from amidships, positive with its end toward the boat's +x. The
 * bow goes the other way from it; on a straight reach a steerer still nurses it.
 */
export function canalTillerAngle({ turning, speed, seconds }: CanalVoyageSample): number {
  const nursing = 0.05 * Math.sin(seconds * 0.55) * Math.min(1, Math.abs(speed));
  return Math.max(-0.62, Math.min(0.62, -4 * turning)) + nursing;
}

/** The next sailing at or after a world hour, for whoever wants to wait for it. */
export function nextCanalSailing(worldHour: number): number {
  const day = Math.floor(worldHour / DAY_HOURS) * DAY_HOURS;
  const today = CANAL_SAILINGS.find((sailing) => day + sailing >= worldHour);
  return today === undefined ? day + DAY_HOURS + CANAL_SAILINGS[0] : day + today;
}
