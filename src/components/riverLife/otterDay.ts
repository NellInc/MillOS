/**
 * What the otter does at dusk and before sunrise (art entry G6): it comes up the river
 * close under the lookout, dives and rolls, climbs out on a flat stone to eat and shake
 * itself, slides back in, and goes home further out. The whole animal follows one line.
 */
import { blend, smooth, swell } from './dayPlan';
import { OTTER_SPINE, OTTER_STAND, otterPose, type OtterPose } from './otterBody';
import { DAY_SECONDS, OTTER_STONE, RIVER_WATER, SECONDS_AN_HOUR } from './riverPlaces';

const FINE = 0.05;
interface Trip {
  /** x and z at every FINE metres, and the second it is reached. */
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly time: Float32Array;
  readonly long: number;
  readonly lasts: number;
  /** Where it goes under and where it comes up, in metres along the line. */
  readonly dives: readonly (readonly [from: number, to: number])[];
  /** Where its head is while it stays on the stone, or -1, and when it gets there. */
  readonly rest: number;
  readonly restAt: number;
}
/** Seconds on the stone. */
export const OTTER_RESTS = 21;

function makeTrip(
  knots: readonly (readonly [number, number])[],
  dives: Trip['dives'],
  stone: boolean
): Trip {
  const x: number[] = [],
    z: number[] = [];
  let long = 0,
    [px, pz] = knots[0],
    due = 0;
  for (let k = 0; k < knots.length - 1; k++) {
    const a = knots[Math.max(0, k - 1)],
      b = knots[k],
      c = knots[k + 1],
      d = knots[Math.min(knots.length - 1, k + 2)];
    for (let i = 0; i <= 400; i++) {
      const f = i / 400;
      const at = (n: 0 | 1) =>
        b[n] +
        0.5 *
          f *
          (c[n] -
            a[n] +
            f * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + f * (3 * (b[n] - c[n]) + d[n] - a[n])));
      const qx = at(0),
        qz = at(1);
      long += Math.hypot(qx - px, qz - pz);
      px = qx;
      pz = qz;
      while (long >= due) {
        x.push(qx);
        z.push(qz);
        due += FINE;
      }
    }
  }
  const last = (x.length - 1) * FINE;
  // Its head stops a little past the middle of the stone.
  let rest = -1;
  if (stone) {
    let near = 9;
    for (let i = 0; i < x.length; i++) {
      const off = Math.hypot(x[i] - (OTTER_STONE.x - 0.42), z[i] - OTTER_STONE.z);
      if (off < near) [near, rest] = [off, i * FINE];
    }
  }
  const time = new Float32Array(x.length);
  let t = 0,
    restAt = -1;
  for (let i = 0; i < x.length; i++) {
    const s = i * FINE;
    if (i) {
      const under = dives.some(([from, to]) => s > from && s < to);
      const ashore = rest < 0 ? 0 : 1 - smooth(Math.abs(s - rest), 0, 2.4);
      t += FINE / blend(under ? 1.25 : 0.82, 0.2, ashore ** 1.5);
    }
    time[i] = t;
    if (rest >= 0 && restAt < 0 && s >= rest) {
      restAt = t;
      t += OTTER_RESTS;
    }
  }
  return {
    x: Float32Array.from(x),
    z: Float32Array.from(z),
    time,
    long: last,
    lasts: t,
    dives,
    rest,
    restAt,
  };
}

const { x: SX, z: SZ } = OTTER_STONE;
let made: readonly [Trip, Trip] | undefined;
/** Past the bench by way of the stone, and home again further out. */
export const otterTrips = (): readonly [Trip, Trip] =>
  (made ??= [
    makeTrip(
      [
        [46, -146],
        [34, -140.5],
        [24, -138.8],
        // Wide of the shallows where the heron stands.
        [17, -137.7],
        [13.6, -136.2],
        [SX + 0.75, SZ - 0.1],
        [SX - 0.42, SZ],
        [SX - 1.3, SZ - 0.25],
        [7.6, -136],
        [2, -139],
        [-8, -142],
        [-24, -144],
      ],
      [
        [9, 14.5],
        [21.5, 25.5],
        [31, 33.4],
        [45.5, 50],
        [58, 63],
      ],
      true
    ),
    makeTrip(
      [
        [-24, -145],
        [-8, -143.5],
        [4, -139.8],
        [13, -138.2],
        [22, -139.6],
        [34, -144],
        [48, -148],
      ],
      [
        [13, 18],
        [25.5, 29.5],
        [35.5, 38.4],
        [47, 52],
      ],
      false
    ),
  ]);

/** Seconds between its goings by. */
const PAUSE = 9;
/** Hours it is about. */
export const OTTER_HOURS = [
  [4.7, 6.6],
  [17, 21.1],
] as const;

export interface OtterNow {
  readonly pose: OtterPose;
  away: boolean;
  /** Middle of the body, for what has to know where it is. */
  x: number;
  y: number;
  z: number;
  /** The wake it draws: its bow, its course and how strong. */
  bowX: number;
  bowZ: number;
  course: number;
  wake: number;
  /** Seconds since it came out on the stone, or -1. */
  ashore: number;
  /** Where it broke the water, or breathes out below it: age in seconds, and drops thrown up. */
  readonly marks: { x: number; z: number; age: number; strength: number; drops: number }[];
  /** The number of this trip in the day, and metres along it. */
  trip: number;
  along: number;
}
export const otterNow = (): OtterNow => ({
  pose: otterPose(),
  away: true,
  x: 0,
  y: 0,
  z: 0,
  bowX: 0,
  bowZ: 0,
  course: 0,
  wake: 0,
  ashore: -1,
  marks: Array.from({ length: 4 }, () => ({ x: 0, z: 0, age: -1, strength: 0, drops: 0 })),
  trip: 0,
  along: 0,
});

/** Joints above or below the water while it swims, and above the stone while it stands. */
const SWIM = [0.012, -0.028, -0.052, -0.05, -0.052, -0.055, -0.06, -0.07],
  STAND = [0.075, 0.03, 0.02, 0.045, 0.01, -0.04, -0.085, -0.115];

function reached(trip: Trip, time: number): number {
  let low = 0,
    high = trip.time.length - 1;
  while (low < high - 1) {
    const mid = (low + high) >> 1;
    if (trip.time[mid] <= time) low = mid;
    else high = mid;
  }
  if (trip.rest >= 0 && time >= trip.restAt && time < trip.restAt + OTTER_RESTS) return trip.rest;
  // The line is given at whole steps; the stay on the stone lies after its own.
  const from =
    Math.abs(trip.time[low] - trip.restAt) < 1e-4 ? trip.restAt + OTTER_RESTS : trip.time[low];
  return (low + Math.min(1, Math.max(0, (time - from) / (trip.time[high] - from)))) * FINE;
}

/** How far a point of the line is under: over in a roll of the back, up again nose first. */
function depth(trip: Trip, s: number): number {
  let y = 0;
  for (const [from, to] of trip.dives) {
    if (s < from - 0.8 || s > to + 0.6) continue;
    y += 0.1 * swell(s - (from - 0.75), 0.95, 0.42);
    y -= 0.62 * smooth(s, from, from + 0.75) * (1 - smooth(s, to - 1.1, to + 0.25));
  }
  return y;
}
/** 0 in the water, 1 over the stone. */
function onStone(trip: Trip, x: number, z: number): number {
  if (trip.rest < 0) return 0;
  const { long, wide } = OTTER_STONE;
  return (
    (1 - smooth(Math.abs(x - SX), long - 0.16, long + 0.2)) *
    (1 - smooth(Math.abs(z - SZ), wide + 0.1, wide + 0.4))
  );
}

/** Where the otter is and how it holds itself at a second of the day. */
export function otterAt(seconds: number, out: OtterNow): OtterNow {
  const day = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const trips = otterTrips();
  const round = trips[0].lasts + trips[1].lasts + PAUSE * 2;
  out.away = true;
  out.wake = 0;
  out.ashore = -1;
  for (const [from, to] of OTTER_HOURS) {
    const since = day - from * SECONDS_AN_HOUR;
    if (since < 0 || day > to * SECONDS_AN_HOUR) continue;
    const rounds = Math.floor(since / round);
    // It does not set out on a trip that the hour would cut short.
    let into = since - rounds * round;
    const home = into >= trips[0].lasts + PAUSE;
    if (home) into -= trips[0].lasts + PAUSE;
    const trip = trips[home ? 1 : 0];
    if (into > trip.lasts || day + trip.lasts - into > to * SECONDS_AN_HOUR) return out;
    out.away = false;
    out.trip = rounds * 2 + (home ? 1 : 0);
    go(trip, into, out);
    return out;
  }
  return out;
}

function go(trip: Trip, into: number, out: OtterNow): void {
  const { pose } = out,
    { spine, ahead } = pose;
  const s = reached(trip, into);
  out.along = s;
  const last = trip.x.length - 1;
  const place = (back: number, i: number, to: Float64Array, at: number) => {
    const p = (s - back) / FINE,
      n = Math.min(last - 1, Math.max(0, Math.floor(p))),
      f = p - n;
    const x = blend(trip.x[n], trip.x[n + 1], f),
      z = blend(trip.z[n], trip.z[n + 1], f);
    const land = onStone(trip, x, z);
    // The tail sweeps from side to side while it swims.
    const sweep = i > 3 && !land ? 0.012 * (i - 3) * Math.sin(into * 5.2 - i * 0.8) : 0;
    const dx = trip.x[n + 1] - trip.x[n],
      dz = trip.z[n + 1] - trip.z[n],
      long = Math.hypot(dx, dz) || 1;
    to[at] = x + (dz / long) * sweep;
    to[at + 1] = blend(
      RIVER_WATER + SWIM[i] + depth(trip, s - back) + 0.006 * Math.sin(into * 2.6 - i * 0.7),
      OTTER_STONE.top + OTTER_STAND + STAND[i],
      land
    );
    to[at + 2] = z - (dx / long) * sweep;
    return land;
  };
  let land = 0;
  for (let i = 0; i < OTTER_SPINE.length; i++) land += place(OTTER_SPINE[i], i, spine, i * 3);
  place(-0.12, 0, ahead, 0);
  // A back is as long going up a bank as it is on the level: each joint follows the one before.
  for (let i = 3; i < spine.length; i += 3) {
    const dx = spine[i] - spine[i - 3],
      dy = spine[i + 1] - spine[i - 2],
      dz = spine[i + 2] - spine[i - 1];
    const share = (OTTER_SPINE[i / 3] - OTTER_SPINE[i / 3 - 1]) / Math.hypot(dx, dy, dz);
    spine[i] = spine[i - 3] + dx * share;
    spine[i + 1] = spine[i - 2] + dy * share;
    spine[i + 2] = spine[i - 1] + dz * share;
  }
  out.x = spine[9];
  out.y = spine[10];
  out.z = spine[11];
  pose.look = pose.lift = pose.roll = pose.fish = 0;
  const wading = 1 - Math.min(1, land / 3);
  const stay = trip.rest >= 0 ? into - trip.restAt : -1;
  for (let i = 0; i < 4; i++) {
    // It paddles behind itself in the water, and trots in crossed pairs on the stone.
    const beat = (i === 0 || i === 3 ? 0 : Math.PI) + (wading > 0.5 ? into * 9 : s * 17);
    const still = stay > 0 && stay < OTTER_RESTS ? 1 : 0;
    pose.legs[i] = blend(
      still ? (i > 1 ? 0.12 : 0.05) : 0.5 * Math.sin(beat),
      -1 + 0.5 * Math.sin(beat),
      wading
    );
    pose.folds[i] = blend(
      still ? (i > 1 ? 0.25 : 0) : 0.3 * Math.max(0, Math.cos(beat)),
      0.15,
      wading
    );
  }
  if (stay >= 0 && stay < OTTER_RESTS) {
    out.ashore = stay;
    // The water flies off it; then it eats, looks up at the bench, eats, listens, goes.
    pose.roll = 0.55 * Math.sin(stay * 46) * swell(stay - 0.5, 1.5, 0.35);
    const eats = swell(stay - 2.4, 5.4, 0.6) + swell(stay - 11, 4.6, 0.6);
    pose.fish = 1 - smooth(stay, 15.2, 15.6);
    pose.lift =
      -0.62 * eats +
      0.1 * Math.abs(Math.sin(stay * 8.5)) * eats +
      0.2 * (1 - eats) * smooth(stay, 2, 3);
    pose.look = -1.15 * swell(stay - 8, 2.9, 0.4) + 0.7 * swell(stay - 16, 3.2, 0.5);
    // It hunches over what it eats, its back in a bow.
    spine[1] -= 0.05 * eats;
    spine[10] += 0.03 * eats;
  } else if (trip.rest >= 0 && s < trip.rest && s > trip.dives[2][1]) pose.fish = 1;
  // Rings where it went under and came up, and small ones over the way it goes below.
  const [down, up, ...breath] = out.marks;
  for (const mark of out.marks) mark.age = -1;
  const mark = (to: OtterNow['marks'][number], at: number, strength: number, drops: number) => {
    const n = Math.min(last, Math.max(0, Math.round(at / FINE)));
    to.x = trip.x[n];
    to.z = trip.z[n];
    to.age = into - trip.time[n];
    to.strength = strength;
    to.drops = drops;
  };
  for (const [from, to] of trip.dives) {
    if (s > from && s < to + 6) mark(down, from + 0.25, 0.8, 0.35);
    if (s > to - 0.5 && s < to + 6) mark(up, to - 0.25, 0.7, 0.25);
    if (s < from + 1.4 || s > to + 3) continue;
    const latest = Math.floor((Math.min(s, to - 0.9) - from) / 0.85);
    breath.forEach((each, i) => {
      if (latest - i >= 1) mark(each, from + (latest - i) * 0.85, 0.32, 0);
    });
  }
  // The V runs from the breast, and only while it shows above the water.
  const deep = depth(trip, s - 0.1);
  out.bowX = spine[0];
  out.bowZ = spine[2];
  out.course = Math.atan2(ahead[0] - spine[6], ahead[2] - spine[8]);
  out.wake =
    (1 - smooth(-deep, 0.02, 0.2)) *
    smooth(into, 0, 2.5) *
    (1 - smooth(into, trip.lasts - 2.5, trip.lasts)) *
    (1 - Math.min(1, land));
}

/** For somebody who asked for less motion: in its hours it is out on its stone, looking up. */
export function otterStill(seconds: number, out: OtterNow): OtterNow {
  const day = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const now = OTTER_HOURS.some(
    ([from, to]) => day >= from * SECONDS_AN_HOUR && day <= to * SECONDS_AN_HOUR
  );
  const [trip] = otterTrips();
  otterAt(OTTER_HOURS[1][0] * SECONDS_AN_HOUR + trip.restAt + 9.6, out);
  out.away = !now;
  return out;
}
