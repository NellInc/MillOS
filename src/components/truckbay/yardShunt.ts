/**
 * THE YARD TRACTOR'S JOB (art entry D5): where the tractor and the drop yard's
 * two trailers are at any second of its round. Pure: no React, no store, no
 * clock of its own.
 *
 * Three bays, two empty trailers, so one bay is always free. The tractor backs
 * its plate under a trailer, lifts the nose, pulls it out of the bay, backs it
 * into the free bay, sets it down, and drives round to the other trailer. Six
 * such moves bring both trailers back to the bays they began in, so the round
 * repeats without a jump.
 *
 * Everything rolls. A pull and the reverse into another bay end on one common
 * line out on the apron, where the outfit stands straight, and a reverse is
 * its own bay's pull run backwards. A trailer's path is given by the middle of
 * its tandem, which follows a straight, a bend whose curve starts and ends at
 * nothing, and a straight. The tractor's heading comes from that by the no-slip
 * rule at its drive axle.
 *
 * Metres, in the drop yard pad's own frame: x east, z towards the road, trailer
 * noses at +z. A yaw of 0 faces +z.
 */
import * as THREE from 'three';
import { PARKED_TRAILER_HALF, TRAILER_DROP_YARD } from './dockYardDressingLayout';
import { TRAILER_AXLE_Z, TRAILER_KINGPIN } from './hollowTrailerParts';

/** The tractor's running gear. Its origin is on the ground under the drive axle. */
export const YARD_TRACTOR = {
  wheelbase: 2.7,
  /** The coupling plate's jaw, behind the drive axle: the trailer's bed is lower than its tyres. */
  hitch: 2.1,
  wheelRadius: 0.5,
  /** Its reach ahead of and behind the drive axle, and its half width. */
  front: 3.62,
  back: 2.72,
  halfWidth: 1.25,
  /** The plate's top when it is down, where it meets the trailer, and at full lift. */
  plateDown: 0.43,
  plateMeets: TRAILER_KINGPIN.plateY - 0.018,
  plateUp: TRAILER_KINGPIN.plateY - 0.018 + 0.13,
} as const;

/** Tandem to kingpin. */
const DRAW = TRAILER_KINGPIN.z - TRAILER_AXLE_Z;
const WHEEL = 0.52;

/** Where each bay's trailer stands: its coupling point, as `ParkedTrailers` places it. */
export const SHUNT_BAYS = TRAILER_DROP_YARD.trailers.map(({ x, z }) => ({
  x,
  z: z + PARKED_TRAILER_HALF.length,
}));
/** Which bay trailer 0 and trailer 1 stand in as the round begins. */
export const SHUNT_FIRST_BAYS = [0, 1] as const;

/** One pull along x-z: a straight, a bend to the east, and a straight. */
interface Course {
  /** Metres between samples, and the whole length. */
  readonly step: number;
  readonly length: number;
  /** The point that is led: the tandem's middle, or a lone tractor's drive axle. */
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** The trailer's yaw (for a lone tractor, its own). */
  readonly yaw: Float64Array;
  readonly tractorX: Float64Array;
  readonly tractorZ: Float64Array;
  readonly tractorYaw: Float64Array;
  readonly steer: Float64Array;
  /** Metres the drive axle has rolled. */
  readonly rolled: Float64Array;
}

const SAMPLE = 0.05;
const smoother = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const smootherSlope = (t: number) => 30 * t * t * (1 - t) * (1 - t);

interface CourseShape {
  readonly turn: number;
  readonly bend: number;
  /** z where the bend may begin, clear of the bays. */
  readonly bendZ: number;
  readonly runOut: number;
}
const LOADED: CourseShape = { turn: 1.05, bend: 16, bendZ: 14.6, runOut: 5 };
const ALONE: CourseShape = { turn: 1.2, bend: 10, bendZ: 13.6, runOut: 1.5 };

/**
 * The pull out of one bay of a pair. The eastern one bends later and the
 * western one runs on further, so both finish on one spot.
 */
function course(bay: number, partner: number, shape: CourseShape, coupled: boolean): Course {
  const from = SHUNT_BAYS[bay];
  const across = SHUNT_BAYS[partner].x - from.x;
  const startZ = from.z + (coupled ? TRAILER_AXLE_Z : TRAILER_KINGPIN.z + YARD_TRACTOR.hitch);
  const straight = shape.bendZ - startZ + (across < 0 ? -across / Math.tan(shape.turn) : 0);
  const run = shape.runOut + (across > 0 ? across / Math.sin(shape.turn) : 0);
  const length = straight + shape.bend + run;
  const count = Math.ceil(length / SAMPLE) + 1;
  const step = length / (count - 1);
  const make = () => new Float64Array(count);
  const out = {
    step,
    length,
    x: make(),
    z: make(),
    yaw: make(),
    tractorX: make(),
    tractorZ: make(),
    tractorYaw: make(),
    steer: make(),
    rolled: make(),
  };
  const yawAt = (s: number) =>
    shape.turn * smoother(THREE.MathUtils.clamp((s - straight) / shape.bend, 0, 1));
  const curveAt = (s: number) =>
    s > straight && s < straight + shape.bend
      ? (shape.turn * smootherSlope((s - straight) / shape.bend)) / shape.bend
      : 0;
  let x = from.x;
  let z = startZ;
  for (let i = 0; i < count; i += 1) {
    if (i) {
      const middle = yawAt((i - 0.5) * step);
      x += Math.sin(middle) * step;
      z += Math.cos(middle) * step;
    }
    out.x[i] = x;
    out.z[i] = z;
    out.yaw[i] = yawAt(i * step);
  }
  if (!coupled) {
    for (let i = 0; i < count; i += 1) {
      out.tractorX[i] = out.x[i];
      out.tractorZ[i] = out.z[i];
      out.tractorYaw[i] = out.yaw[i];
      out.steer[i] = Math.atan(YARD_TRACTOR.wheelbase * curveAt(i * step));
      out.rolled[i] = i * step;
    }
    return out;
  }
  // The no-slip rule at the drive axle, h ahead of the kingpin. It settles when
  // the kingpin moves back, so it is worked from the far end, where the outfit
  // is straight, towards the bay.
  const h = YARD_TRACTOR.hitch;
  const slope = (s: number, yaw: number) => {
    const fold = yawAt(s) - yaw;
    return -(Math.sin(fold) + DRAW * curveAt(s) * Math.cos(fold)) / h;
  };
  let yaw = shape.turn;
  for (let i = count - 1; i >= 0; i -= 1) {
    const s = i * step;
    out.tractorYaw[i] = yaw;
    const fold = out.yaw[i] - yaw;
    const speed = Math.cos(fold) - DRAW * curveAt(s) * Math.sin(fold);
    out.steer[i] = Math.atan((YARD_TRACTOR.wheelbase * slope(s, yaw)) / speed);
    out.tractorX[i] = out.x[i] + DRAW * Math.sin(out.yaw[i]) + h * Math.sin(yaw);
    out.tractorZ[i] = out.z[i] + DRAW * Math.cos(out.yaw[i]) + h * Math.cos(yaw);
    const k1 = slope(s, yaw);
    const k2 = slope(s - step / 2, yaw - (step / 2) * k1);
    const k3 = slope(s - step / 2, yaw - (step / 2) * k2);
    const k4 = slope(s - step, yaw - step * k3);
    yaw -= (step / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
  }
  for (let i = 1; i < count; i += 1)
    out.rolled[i] =
      out.rolled[i - 1] +
      Math.hypot(out.tractorX[i] - out.tractorX[i - 1], out.tractorZ[i] - out.tractorZ[i - 1]);
  return out;
}

/** What the tractor is doing, for its lamps and for a picture. */
export type ShuntAct = 'rest' | 'lift' | 'pull' | 'gear' | 'back' | 'lower' | 'drive' | 'align';

interface Piece {
  readonly act: ShuntAct;
  readonly start: number;
  readonly seconds: number;
  /** The trailer on the plate, or -1. */
  readonly trailer: number;
  /** The bays trailer 0 and trailer 1 stand in, the one on the plate apart. */
  readonly bays: readonly [number, number];
  readonly course: Course;
  /** The course is run from its far end back to the bay. */
  readonly reverse: boolean;
  readonly moves: boolean;
  /** Radians each set of wheels had turned when the piece began, and how much its roll counts. */
  readonly rolled: readonly [tractor: number, a: number, b: number];
  readonly gain: readonly [tractor: number, trailer: number];
}

const RAMP = 2.4;
const SPEED = { pull: 1.9, back: 1.05, drive: 2.6, align: 1.25 } as const;
const WAIT = { rest: 26, lift: 5.5, gear: 2.2, lower: 5 } as const;

const travelSeconds = (length: number, speed: number) => length / speed + RAMP;
/** Metres covered `t` seconds into a run: a smooth start, a steady pace and a smooth stop. */
function travelled(length: number, speed: number, t: number): number {
  const total = travelSeconds(length, speed);
  const ramp = (s: number) => {
    const u = THREE.MathUtils.clamp(s / RAMP, 0, 1);
    return speed * RAMP * (u * u * u - (u * u * u * u) / 2);
  };
  if (t <= 0) return 0;
  if (t >= total) return length;
  if (t < RAMP) return ramp(t);
  if (t > total - RAMP) return length - ramp(total - t);
  return speed * (t - RAMP / 2);
}

const round = (() => {
  let made: { pieces: readonly Piece[]; seconds: number } | undefined;
  return () => {
    if (made) return made;
    const bays: [number, number] = [...SHUNT_FIRST_BAYS];
    const TURN = Math.PI * 2;
    // Six moves: the trailer that was not moved last goes to the free bay.
    const legs = Array.from({ length: 6 }, (_, i) => {
      const trailer = i % 2 ? 0 : 1;
      const from = bays[trailer];
      const to = 3 - bays[0] - bays[1];
      const before: [number, number] = [bays[0], bays[1]];
      bays[trailer] = to;
      const after: [number, number] = [bays[0], bays[1]];
      const next = bays[1 - trailer];
      return {
        trailer,
        before,
        after,
        out: course(from, to, LOADED, true),
        into: course(to, from, LOADED, true),
        leave: course(to, next, ALONE, false),
        reach: course(next, to, ALONE, false),
      };
    });
    if (bays[0] !== SHUNT_FIRST_BAYS[0] || bays[1] !== SHUNT_FIRST_BAYS[1])
      throw new Error('The yard tractor’s round does not end where it began');
    const wheel = (c: Course) => c.rolled[c.rolled.length - 1] / YARD_TRACTOR.wheelRadius;
    // Forward and back differ a little, so the last move's wheels are given the
    // few degrees that bring every wheel round to where it began.
    const net = [0, 0, 0];
    for (const leg of legs) {
      net[0] += wheel(leg.out) - wheel(leg.into) + wheel(leg.leave) - wheel(leg.reach);
      net[1 + leg.trailer] += (leg.out.length - leg.into.length) / WHEEL;
    }
    const left = (turned: number) => turned - TURN * Math.round(turned / TURN);
    const pieces: Piece[] = [];
    const rolled: [number, number, number] = [0, 0, 0];
    let start = 0;
    const add = (
      act: ShuntAct,
      leg: (typeof legs)[number],
      c: Course,
      reverse: boolean,
      coupled: boolean,
      stand: readonly [number, number],
      gain: readonly [number, number] = [1, 1]
    ) => {
      const speed = act in SPEED ? SPEED[act as keyof typeof SPEED] : 0;
      const seconds = speed ? travelSeconds(c.length, speed) : WAIT[act as keyof typeof WAIT];
      pieces.push({
        act,
        start,
        seconds,
        trailer: coupled ? leg.trailer : -1,
        bays: stand,
        course: c,
        reverse,
        moves: speed > 0,
        rolled: [...rolled],
        gain,
      });
      start += seconds;
      if (!speed) return;
      const way = reverse ? -1 : 1;
      rolled[0] += way * wheel(c) * gain[0];
      if (coupled) rolled[1 + leg.trailer] += (way * c.length * gain[1]) / WHEEL;
    };
    legs.forEach((leg, i) => {
      const last = i >= 4;
      const settle = 1 - left(net[1 + leg.trailer]) / (leg.out.length / WHEEL);
      const settleTractor = 1 - left(net[0]) / wheel(leg.leave);
      add('rest', leg, leg.out, false, false, leg.before);
      add('lift', leg, leg.out, false, true, leg.before);
      add('pull', leg, leg.out, false, true, leg.before, [1, last ? settle : 1]);
      add('gear', leg, leg.into, true, true, leg.before);
      add('back', leg, leg.into, true, true, leg.after);
      add('lower', leg, leg.into, false, true, leg.after);
      add('drive', leg, leg.leave, false, false, leg.after, [i === 5 ? settleTractor : 1, 1]);
      add('gear', leg, leg.reach, true, false, leg.after);
      add('align', leg, leg.reach, true, false, leg.after);
    });
    made = { pieces, seconds: start };
    return made;
  };
})();

/** One whole round, in plant seconds at 1x. */
export const shuntRoundSeconds = (): number => round().seconds;
/** When each act begins, for tests, pictures and the round's first moment. */
export const shuntActs = (): readonly { act: ShuntAct; start: number; seconds: number }[] =>
  round().pieces;

export interface ShuntTrailer {
  x: number;
  z: number;
  yaw: number;
  lift: number;
  roll: number;
}
export interface ShuntPose {
  act: ShuntAct;
  /** The drive axle on the ground, and the way the tractor faces. */
  x: number;
  z: number;
  yaw: number;
  /** Front wheels, radians, positive to the tractor's +x. */
  steer: number;
  roll: number;
  /** Height of the plate's top. */
  plate: number;
  /** Metres a second it is moving, negative in reverse. */
  speed: number;
  /** Which trailer is on the plate, or -1. */
  coupled: number;
  readonly trailers: readonly [ShuntTrailer, ShuntTrailer];
}
export const createShuntPose = (): ShuntPose => ({
  act: 'rest',
  x: 0,
  z: 0,
  yaw: 0,
  steer: 0,
  roll: 0,
  plate: YARD_TRACTOR.plateDown,
  speed: 0,
  coupled: -1,
  trailers: [
    { x: 0, z: 0, yaw: 0, lift: 0, roll: 0 },
    { x: 0, z: 0, yaw: 0, lift: 0, roll: 0 },
  ],
});

const TAU = Math.PI * 2;
const ease = (t: number) => THREE.MathUtils.smootherstep(t, 0, 1);

/** The pose `seconds` into the round (any number; it repeats), written into `out`. */
export function shuntPose(seconds: number, out: ShuntPose): ShuntPose {
  const { pieces, seconds: whole } = round();
  const t = ((seconds % whole) + whole) % whole;
  let low = 0;
  let high = pieces.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (pieces[middle].start <= t) low = middle;
    else high = middle - 1;
  }
  const piece = pieces[low];
  const { course: c, act } = piece;
  const into = Math.min(piece.seconds, t - piece.start);
  const pace = piece.moves ? SPEED[act as keyof typeof SPEED] : 0;
  const gone = piece.moves ? travelled(c.length, pace, into) : 0;
  const s = piece.reverse ? c.length - gone : gone;
  const last = c.x.length - 1;
  const at = Math.min(last, s / c.step);
  const i = Math.min(last - 1, Math.floor(at));
  const f = at - i;
  const read = (values: Float64Array) => values[i] + (values[i + 1] - values[i]) * f;

  out.act = act;
  out.coupled = piece.trailer;
  out.x = read(c.tractorX);
  out.z = read(c.tractorZ);
  out.yaw = read(c.tractorYaw);
  out.steer = read(c.steer);
  const way = piece.reverse ? -1 : 1;
  out.speed = piece.moves ? way * pace * ease(Math.min(into, piece.seconds - into) / RAMP) : 0;
  const rolledHere = read(c.rolled);
  const rolledFrom = piece.reverse ? c.rolled[last] : 0;
  out.roll =
    (piece.rolled[0] +
      (piece.moves ? ((rolledHere - rolledFrom) / YARD_TRACTOR.wheelRadius) * piece.gain[0] : 0)) %
    TAU;

  const { plateDown, plateUp, plateMeets } = YARD_TRACTOR;
  let raised = piece.trailer >= 0 ? 1 : 0;
  if (act === 'lift') raised = ease(into / piece.seconds);
  if (act === 'lower') raised = 1 - ease(into / piece.seconds);
  out.plate = plateDown + (plateUp - plateDown) * raised;

  for (let k = 0; k < 2; k += 1) {
    const trailer = out.trailers[k];
    trailer.roll = piece.rolled[1 + k] % TAU;
    if (piece.trailer === k) {
      trailer.yaw = read(c.yaw);
      trailer.x = read(c.x) - TRAILER_AXLE_Z * Math.sin(trailer.yaw);
      trailer.z = read(c.z) - TRAILER_AXLE_Z * Math.cos(trailer.yaw);
      trailer.lift = Math.max(0, out.plate - plateMeets);
      if (piece.moves)
        trailer.roll = (piece.rolled[1 + k] + (way * gone * piece.gain[1]) / WHEEL) % TAU;
    } else {
      const bay = SHUNT_BAYS[piece.bays[k]];
      trailer.x = bay.x;
      trailer.z = bay.z;
      trailer.yaw = 0;
      trailer.lift = 0;
    }
  }
  return out;
}

/**
 * The round's first moment for a fresh page: the middle trailer coupled and
 * lifted, about to pull out, so whoever walks up sees it go.
 */
export const shuntFirstSecond = (): number => {
  const pull = round().pieces.find(({ act }) => act === 'pull');
  return (pull?.start ?? 0) - 4;
};
