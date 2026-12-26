/**
 * FOOTSTEPS (C2): one walk from standing to standing, planned whole.
 *
 * A plan is worked out once for a trip (turn towards the way, set off, walk,
 * stop, turn to the next thing) and then only read: every value is a function of
 * the seconds into the trip, so pause, rewind and a jump to any moment show the
 * same body (D-122). Nothing here knows about the clock, a person or a rig.
 *
 * - The way: straight legs with rounded corners, at the timetable's own times.
 *   Setting off and stopping are eased inside the trip, so a walker leaves and
 *   arrives exactly when the timetable says.
 * - The turn: on the spot, in steps, before the first stride and after the last.
 * - The steps: `stride` counts footfalls. Footprint n is planted while the count
 *   runs from n - LAND to n + LIFT, at the place the body passes over at n. A
 *   planted boot therefore cannot slide, at any speed, round any corner.
 *
 * Working if `footsteps.test.ts` finds each planted print still, no jump in the
 * body or a boot, and the same answer whichever way the clock was moved.
 */
import type { WalkStyle } from './walkStyles';

/** A point of the way, and the timetable's second at which the walker is there. */
export interface WayPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly at: number;
}

export interface Standing {
  /** Which way they stand; null keeps the way's own heading (a doorway). */
  readonly yaw: number | null;
  /** The walk does not begin or end here, only the plan: no start, no stop. */
  readonly through?: boolean;
  /** The boots stand where this person's seat wants them, not in the plain stance. */
  readonly seat?: boolean;
  /** Turn before the trip's own time (there is a dwell to do it in). */
  readonly spare?: boolean;
}

export interface FootState {
  /** Where the boot is over the ground: under the ankle when flat, world metres. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Radians, toe up. Turned about the heel when up, about the toe when down. */
  pitch: number;
  /** Extra height of a swinging boot, m. */
  lift: number;
  /** 0 planted at the start of a swing, 1 as it lands; 0 on the ground. */
  swing: number;
  /** How far the boot is at this person's own place in front of a seat, 0 to 1. */
  seat: number;
}

export interface WalkState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Footfalls so far; half way between two when standing. */
  stride: number;
  /** Which foot printed the even footfalls: 0 left, 1 right. */
  even: 0 | 1;
  /** 0 standing or turning on the spot, 1 at a full walk. */
  walk: number;
  /** Whether a boot is on the move, or about to be. */
  stepping: boolean;
  /** How much the hips are carried by the steps, 0 standing to 1. */
  carried: number;
  /** Lean into setting off, back into stopping, radians. */
  lean: number;
  /** Where the head goes first, radians from the body. */
  look: number;
  feet: [FootState, FootState];
}

const foot = (): FootState => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  lift: 0,
  swing: 0,
  seat: 0,
});
export const createWalkState = (): WalkState => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  speed: 0,
  stride: 0.5,
  even: 0,
  walk: 0,
  stepping: false,
  carried: 0,
  lean: 0,
  look: 0,
  feet: [foot(), foot()],
});

/** The walking speed the shared step is drawn for, m/s. */
export const WALK_SPEED = 1.25;
/** Seconds to reach the walking speed, and to come to a stand. */
export const START_SECONDS = 0.7;
/** A print is down from this much before the body passes over it... */
const LAND = 0.45;
/** ...to this much after. */
const LIFT = 0.7;
/** A comfortable step round on the spot, radians, and its time, s. */
const TURN_STEP = (42 * Math.PI) / 180;
const TURN_STEP_SECONDS = 0.45;
/** The first stride and the last overlap the turn by this much, s. */
const TURN_OVERLAP = 0.25;
/** Less than this is taken up in the hips and the first stride, radians. */
const TURN_LEAST = 0.16;
/** How far from a corner the way leaves its leg, m. */
const CORNER = 0.6;
/** A shorter leg than this at either end is walked as one line with the next, m. */
const STUB = 0.6;
/** Seconds over which a change of pace on the way is spread, each side. */
const PACE_CHANGE = 0.36;
/** The most a walker makes up on the way for a start and a stop. */
const HASTE = 1.07;
/** The body faces where it will be this much later, s; the eyes further on. */
const BODY_LEAD = 0.12;
const HEAD_LEAD = 0.5;
/** Somebody about to sit stands this far in front of where they will sit, m. */
export const SEAT_STAND = 0.27;
/** Standing, the boots are this far each side of the middle, m, and turned out, radians. */
export const STAND_WIDTH = 0.125;
export const STAND_TOES = 0.26;
/** The ankles stand this much behind the body's own line, m. */
export const ANKLE_BACK = 0.035;

const TICK = 1 / 30;
const TAU = Math.PI * 2;
/** The short way round from `a` to `b`. */
export const turnBetween = (a: number, b: number) => {
  const d = (b - a) % TAU;
  return d > Math.PI ? d - TAU : d <= -Math.PI ? d + TAU : d;
};
const unit = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => {
  const u = unit(value);
  return u * u * (3 - 2 * u);
};
/** The part of a change made by `u`: a quarter to gather way, a quarter to lose it. */
const steady = (value: number) => {
  const u = unit(value);
  const r = 0.25;
  const peak = 1 / (1 - r);
  if (u < r) return (peak * u * u) / (2 * r);
  if (u > 1 - r) return 1 - (peak * (1 - u) * (1 - u)) / (2 * r);
  return peak * (u - r / 2);
};
/** Metres, in seconds of full pace, covered `t` seconds into gathering way over `ramp`. */
const gathered = (t: number, ramp: number) => {
  const u = unit(t / ramp);
  return ramp * (u * u * u - (u * u * u * u) / 2);
};
/** Seconds a turn on the spot takes; nothing for one the hips take up. */
export function turnSeconds(angle: number): number {
  const size = Math.abs(angle);
  return size < TURN_LEAST ? 0 : Math.max(2, size / TURN_STEP) * TURN_STEP_SECONDS + 0.1;
}

/* ------------------------------------------------------------------ the way */

interface Leg {
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly dx: number;
  readonly dz: number;
  readonly climb: number;
  readonly length: number;
  readonly from: number;
  readonly start: number;
  readonly seconds: number;
  /** Metres of this leg given to the corner at its end. */
  cut: number;
}

export interface WayPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** The line a walker takes: `at(second)` of the timetable, corners rounded. */
export class Way {
  readonly legs: Leg[] = [];
  readonly seconds: number;
  readonly length: number;
  private readonly changes: { at: number; by: number; over: number }[] = [];
  constructor(points: readonly WayPoint[]) {
    let from = 0;
    const kept = joinStubs(points);
    for (let i = 1; i < kept.length; i += 1) {
      const a = kept[i - 1];
      const b = kept[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      this.legs.push({
        ax: a.x,
        ay: a.y,
        az: a.z,
        dx: length ? (b.x - a.x) / length : 0,
        dz: length ? (b.z - a.z) / length : 1,
        climb: length ? (b.y - a.y) / length : 0,
        length,
        from,
        start: a.at - kept[0].at,
        seconds: Math.max(1e-6, b.at - a.at),
        cut: 0,
      });
      from += length;
    }
    this.length = from;
    this.seconds = kept[kept.length - 1].at - kept[0].at;
    for (let i = 1; i < this.legs.length; i += 1) {
      const a = this.legs[i - 1];
      const b = this.legs[i];
      if (a.dx * b.dx + a.dz * b.dz > -0.94)
        a.cut = Math.min(CORNER, a.length * 0.45, b.length * 0.45);
      const by = b.length / b.seconds - a.length / a.seconds;
      if (Math.abs(by) > 0.02)
        this.changes.push({
          at: b.start,
          by,
          over: Math.min(PACE_CHANGE, a.seconds * 0.45, b.seconds * 0.45),
        });
    }
  }
  /** Metres along the legs at a second of the timetable. */
  metres(second: number): number {
    const { legs } = this;
    const t = Math.max(0, Math.min(this.seconds, second));
    let low = 0;
    let high = legs.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (legs[middle].start <= t) low = middle;
      else high = middle - 1;
    }
    const leg = legs[low];
    let metres = leg.from + leg.length * Math.min(1, (t - leg.start) / leg.seconds);
    for (const { at, by, over } of this.changes) {
      const x = Math.abs(t - at) / over;
      if (x < 1) metres += by * (over / 6) * (1 - x) ** 3;
    }
    return metres;
  }
  at(second: number, out: WayPose): WayPose {
    return this.along(this.metres(second), out);
  }
  along(metres: number, out: WayPose): WayPose {
    const { legs } = this;
    let low = 0;
    let high = legs.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (legs[middle].from <= metres) low = middle;
      else high = middle - 1;
    }
    let leg = legs[low];
    let on = Math.max(0, Math.min(leg.length, metres - leg.from));
    out.y = leg.ay + leg.climb * on;
    const before = low > 0 ? legs[low - 1].cut : 0;
    let next: Leg | undefined;
    if (on < before) {
      next = leg;
      leg = legs[low - 1];
      on += leg.length;
    } else if (leg.cut > 0 && on > leg.length - leg.cut) next = legs[low + 1];
    if (!next) {
      out.x = leg.ax + leg.dx * on;
      out.z = leg.az + leg.dz * on;
      out.yaw = Math.atan2(leg.dx, leg.dz);
      return out;
    }
    // A corner: in along one leg and out along the next, slower at its middle.
    const { cut } = leg;
    const u = unit((on - leg.length + cut) / (2 * cut));
    const into = -cut * (1 - u) * (1 - u);
    const outOf = cut * u * u;
    out.x = next.ax + leg.dx * into + next.dx * outOf;
    out.z = next.az + leg.dz * into + next.dz * outOf;
    out.yaw = Math.atan2(leg.dx * (1 - u) + next.dx * u, leg.dz * (1 - u) + next.dz * u);
    return out;
  }
}

/** A step to one side before the way proper is not a leg of its own: people set
 * off, and arrive, on the diagonal. */
function joinStubs(points: readonly WayPoint[]): WayPoint[] {
  const kept = points.filter(
    (p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.01
  );
  if (kept.length < 2) return [points[0], points[points.length - 1]];
  const cutEnd = (end: 0 | -1) => {
    if (kept.length < 3) return;
    const [a, b, c] =
      end === 0 ? [kept[0], kept[1], kept[2]] : [kept.at(-1)!, kept.at(-2)!, kept.at(-3)!];
    const stub = Math.hypot(b.x - a.x, b.z - a.z);
    const leg = Math.hypot(c.x - b.x, c.z - b.z);
    if (stub >= STUB || leg < 1.2) return;
    const part = Math.min(1.2, leg * 0.5) / leg;
    const join = {
      x: b.x + (c.x - b.x) * part,
      y: b.y + (c.y - b.y) * part,
      z: b.z + (c.z - b.z) * part,
      at: b.at + (c.at - b.at) * part,
    };
    kept[end === 0 ? 1 : kept.length - 2] = join;
  };
  cutEnd(0);
  cutEnd(-1);
  return kept;
}

/* ---------------------------------------------------------------- the steps */

interface Print {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly seat: number;
}

export interface WalkOptions {
  readonly points: readonly WayPoint[];
  readonly from: Standing;
  readonly to: Standing;
  readonly style: WalkStyle;
  /** Keep to no timetable: take the start and the stop as extra time. */
  readonly free?: boolean;
  /** Seconds of this trip already walked on another plan with the same beginning:
   * the steps taken by then are kept as they were (see `cutShort`). */
  readonly walked?: number;
  /** The floor a boot finds at a place, when it is not the way's own height. */
  readonly ground?: (x: number, z: number) => number;
  /** Sets a boot clear of an edge it would come down across, before its height is asked. */
  readonly clear?: (print: { x: number; z: number; readonly yaw: number }) => void;
  /** Parts of a step added to the first and to the last, which are long ones without it. */
  readonly short?: readonly [first: number, last: number];
  /** Moves the walker off the plain way (two friends side by side). */
  readonly drift?: (pose: WayPose) => void;
}

const _pose: WayPose = { x: 0, y: 0, z: 0, yaw: 0 };

export class WalkPlan {
  /** Seconds of the whole trip, turns included. */
  readonly seconds: number;
  /** The trip begins this long before the timetable's start. */
  readonly early: number;
  /** ...and ends this long after the timetable's end. */
  readonly late: number;
  readonly way: Way;
  readonly steps: number;
  private readonly walkFrom: number;
  private readonly walkTo: number;
  private readonly pace: number;
  private readonly rampOut: number;
  private readonly rampIn: number;
  private readonly turnOut: { from: number; by: number; seconds: number };
  private readonly turnIn: { to: number; by: number; seconds: number; start: number };
  private readonly strides: Float32Array;
  private readonly prints: Print[] = [];
  readonly even: 0 | 1;
  private readonly drift?: (pose: WayPose) => void;
  private readonly still: boolean;

  constructor(readonly options: WalkOptions) {
    const { points, from, to, free, style, ground, drift } = options;
    this.drift = drift;
    this.way = new Way(points);
    const { way } = this;
    this.still = way.length < 0.02;
    const basis = this.still ? 0 : way.seconds;
    // A dwell with time to give also takes the seconds a start and a stop need,
    // so that nobody rushes a short walk; a long one makes them up on the way.
    const lends = [from, to].map((end) => !end.through && end.spare !== false);
    const lent = free || lends[0] || lends[1];
    const ramp = Math.min(START_SECONDS, basis * (free ? 1 : lent ? 1 / HASTE : 0.4));
    this.rampOut = from.through ? 0 : ramp;
    this.rampIn = to.through ? 0 : ramp;
    const eased = (this.rampOut + this.rampIn) / 2;
    const least = free ? basis + eased : lent ? basis / HASTE + eased : 0;
    const walking = this.still ? 0 : Math.max(free ? 0 : basis, least);
    this.pace = this.still || free ? 1 : basis / (walking - eased);
    const endYaw = to.yaw ?? from.yaw ?? 0;
    const headOff = this.still ? endYaw : this.headingAt(BODY_LEAD, walking);
    const headIn = this.still ? endYaw : this.headingAt(walking, walking);
    const out = from.yaw === null ? 0 : turnBetween(from.yaw, headOff);
    const into = to.yaw === null ? 0 : turnBetween(headIn, to.yaw);
    const fromYaw = headOff - out;
    const toYaw = headIn + into;
    const outSeconds = turnSeconds(out);
    const inSeconds = this.still ? 0 : turnSeconds(into);
    const outAlone = this.still ? outSeconds : Math.max(0, outSeconds - TURN_OVERLAP);
    const inAlone = Math.max(0, inSeconds - TURN_OVERLAP);
    // A turn is made in the dwell it leaves or joins. Where one has no time to
    // spare (a cab waits, a door opens) the whole trip shifts into the other.
    const early = outAlone + (walking - basis) / 2;
    const late = inAlone + (walking - basis) / 2;
    const shift = lends[0] === lends[1] ? 0 : lends[1] ? early : -late;
    this.early = early - shift;
    this.late = late + shift;
    this.walkFrom = outAlone;
    this.walkTo = outAlone + walking;
    this.seconds = this.walkTo + inAlone;
    this.turnOut = { from: fromYaw, by: out, seconds: outSeconds || (this.still ? 0 : 0.5) };
    this.turnIn = {
      to: toYaw,
      by: into,
      seconds: inSeconds || (this.still ? 0 : 0.5),
      start: this.seconds - (inSeconds || (this.still ? 0 : 0.5)),
    };

    // Count the footfalls: by the ground covered, or by the turn when standing.
    // Ticks are the same length in every plan, so that two with one beginning agree.
    const ticks = Math.max(1, Math.ceil(this.seconds / TICK));
    const tickAt = (i: number) => Math.min(i * TICK, this.seconds);
    const strides = new Float32Array(ticks + 1);
    let count = 0;
    for (let i = 0; i < ticks; i += 1) {
      const t = (tickAt(i) + tickAt(i + 1)) / 2;
      const speed = this.speedAt(t);
      const swept = Math.abs(turnBetween(this.yawAt(t - 0.02), this.yawAt(t + 0.02))) / 0.04;
      const step = style.step * (0.3 + 0.7 * Math.min(1.2, speed / WALK_SPEED));
      const round = (swept / TURN_STEP) * (1 - 0.65 * unit(speed / 0.6));
      count += Math.max(speed / step, round) * (tickAt(i + 1) - tickAt(i));
      strides[i + 1] = count;
    }
    const { short } = options;
    if (short) {
      const last = count - 1.4;
      for (let i = 1; i <= ticks; i += 1)
        strides[i] += short[0] * smooth(strides[i]) + short[1] * smooth((strides[i] - last) / 1.4);
      count = strides[ticks];
    }
    const moves = way.length > 0.05 || Math.abs(out) >= TURN_LEAST || Math.abs(into) >= TURN_LEAST;
    const steps = moves ? Math.max(2, Math.round(count)) : 0;
    // Both feet must end together. The odd part of a step goes into the last few.
    // A boot is down before the body reaches it, so what was walked keeps that step too.
    let taken = Math.min(ticks - 1, Math.ceil((options.walked ?? 0) / TICK));
    const landed = strides[taken] + LAND + 0.05;
    while (taken > 0 && taken < ticks - 1 && strides[taken] < landed) taken += 1;
    const settle = Math.max(taken, ticks - Math.round(Math.min(4, this.seconds * 0.6) / TICK));
    const base = strides[settle];
    const rest = count - base;
    for (let i = 0; i <= ticks; i += 1) {
      const u = i / ticks;
      const extra =
        steps === 0
          ? -strides[i]
          : rest > 1e-3
            ? i > settle
              ? ((steps - count) * (strides[i] - base)) / rest
              : 0
            : u * (steps - count);
      strides[i] += extra + 0.5;
    }
    this.strides = strides;
    this.steps = steps;
    // The foot on the side of the turn opens it, so the legs never cross.
    const lead = Math.abs(out) >= TURN_LEAST ? out : way.length > 0.05 ? style.lead : into;
    this.even = lead > 0 ? 0 : 1;

    // Apart and turned out to stand and to turn; closer and straighter to walk.
    const stand = (
      { x, y, z }: WayPose,
      yaw: number,
      n: number,
      { walk = 0, seat = 0 } = {}
    ): Print => {
      const side = this.sideOf(n) ? -1 : 1;
      const width = STAND_WIDTH + (style.width - STAND_WIDTH) * walk;
      const toeOut = STAND_TOES + (style.toeOut - STAND_TOES) * walk;
      const px = x + Math.cos(yaw) * side * width - Math.sin(yaw) * ANKLE_BACK;
      const pz = z - Math.sin(yaw) * side * width - Math.cos(yaw) * ANKLE_BACK;
      const print = { x: px, y, z: pz, yaw: yaw + side * toeOut, seat };
      options.clear?.(print);
      if (ground) print.y = ground(print.x, print.z);
      return print;
    };
    const a = this.placeAt(0, _pose);
    this.prints.push(stand(a, fromYaw, 0, { seat: from.seat ? 1 : 0 }));
    this.prints.push(stand(a, fromYaw, 1, { seat: from.seat ? 1 : 0 }));
    let tick = 0;
    for (let n = 2; n < steps; n += 1) {
      while (tick < ticks && strides[tick + 1] < n) tick += 1;
      const span = strides[tick + 1] - strides[tick];
      const part = span > 0 ? (n - strides[tick]) / span : 0;
      const t = tickAt(tick) + part * (tickAt(tick + 1) - tickAt(tick));
      const yaw = this.yawAt(t);
      const walk = smooth(this.speedAt(t) / 0.95);
      this.prints.push(stand(this.placeAt(t, _pose), yaw, n, { walk }));
    }
    if (steps > 0) {
      const b = this.placeAt(this.seconds, _pose);
      for (const n of [steps, steps + 1])
        this.prints[n] = stand(b, toYaw, n, { seat: to.seat ? 1 : 0 });
    }
  }

  /** 0 for the left foot, 1 for the right. */
  private sideOf(n: number): 0 | 1 {
    return ((n + this.even) & 1) as 0 | 1;
  }
  /** The timetable's second at a second of the walk: eased at both ends. */
  private timetable(t: number, walking: number): number {
    if (walking <= 0) return Math.max(0, t);
    const { rampOut, rampIn, pace } = this;
    if (t < rampOut) return pace * gathered(t, rampOut);
    if (t > walking - rampIn) return this.way.seconds - pace * gathered(walking - t, rampIn);
    return pace * (t - rampOut / 2);
  }
  private headingAt(t: number, walking: number): number {
    const u = Math.max(0.05, Math.min(walking - 0.05, t));
    this.way.at(this.timetable(u, walking), _pose);
    this.drift?.(_pose);
    return _pose.yaw;
  }
  private placeAt(t: number, out: WayPose): WayPose {
    const walking = this.walkTo - this.walkFrom;
    this.way.at(this.timetable(Math.max(0, Math.min(walking, t - this.walkFrom)), walking), out);
    this.drift?.(out);
    return out;
  }
  private readonly near: WayPose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly far: WayPose = { x: 0, y: 0, z: 0, yaw: 0 };
  private speedAt(t: number): number {
    if (this.still || t <= this.walkFrom || t >= this.walkTo) return 0;
    const a = this.placeAt(t - 0.01, this.near);
    const b = this.placeAt(t + 0.01, this.far);
    return Math.hypot(b.x - a.x, b.z - a.z) / 0.02;
  }
  private yawAt(t: number): number {
    const { turnOut, turnIn, walkFrom, walkTo, still } = this;
    if (still) return turnOut.from + turnOut.by * steady(turnOut.seconds ? t / turnOut.seconds : 1);
    const walking = walkTo - walkFrom;
    let yaw = this.headingAt(Math.max(BODY_LEAD, t - walkFrom + BODY_LEAD), walking);
    yaw -= turnOut.by * (1 - steady(t / turnOut.seconds));
    yaw += turnIn.by * steady((t - turnIn.start) / turnIn.seconds);
    return yaw;
  }
  private strideAt(t: number): number {
    const { strides, seconds } = this;
    const last = strides.length - 1;
    const i = Math.min(last - 1, Math.floor(Math.max(0, t) / TICK));
    const from = i * TICK;
    const long = Math.min(from + TICK, seconds) - from;
    return strides[i] + (strides[i + 1] - strides[i]) * (long > 0 ? unit((t - from) / long) : 1);
  }

  /** Metres along the way at a second of the trip. */
  metresAt(second: number): number {
    const walking = this.walkTo - this.walkFrom;
    const t = Math.max(0, Math.min(walking, second - this.walkFrom));
    return this.still ? 0 : this.way.metres(this.timetable(t, walking));
  }
  /** The body at a second of the trip; before it and after it, standing. */
  sample(second: number, out: WalkState): WalkState {
    const t = Math.max(0, Math.min(this.seconds, Number.isNaN(second) ? 0 : second));
    const p = this.placeAt(t, _pose);
    out.x = p.x;
    out.y = p.y;
    out.z = p.z;
    out.yaw = this.yawAt(t);
    out.speed = this.speedAt(t);
    out.walk = smooth(out.speed / 0.95);
    out.stride = this.strideAt(t);
    out.even = this.even;
    out.stepping = this.steps > 0 && t > 1e-4 && t < this.seconds - 1e-4;
    out.carried = out.stepping
      ? Math.max(out.walk, smooth(Math.min(t, this.seconds - t) / 0.22))
      : 0;
    const gain = (this.speedAt(t + 0.12) - this.speedAt(t - 0.12)) / 0.24;
    out.lean = Math.max(-0.06, Math.min(0.08, gain * 0.042));
    out.look = Math.max(-0.75, Math.min(0.75, turnBetween(out.yaw, this.yawAt(t + HEAD_LEAD))));
    for (let i = 0; i < 2; i += 1) this.foot(i as 0 | 1, out.stride, out.feet[i]);
    return out;
  }

  private foot(side: 0 | 1, stride: number, out: FootState) {
    const { prints, steps } = this;
    out.swing = out.lift = out.pitch = 0;
    // This foot's own prints are two apart; find the one it is on, or leaving.
    const own = this.sideOf(0) === side ? 0 : 1;
    let n = own + 2 * Math.floor((stride + LAND - own) / 2);
    n = Math.max(own, Math.min(n, steps + 1 - ((steps + 1 - own) & 1)));
    const a = prints[n];
    const b = prints[n + 2];
    if (b && stride > n + LIFT) {
      // The last step of a trip is down when the trip is over, half a footfall on.
      const w = unit((stride - n - LIFT) / ((n > steps - 2 ? 1.5 : 2 - LAND) - LIFT));
      const go = smooth(w);
      const ahead = strideAlong(a, b);
      out.x = a.x + (b.x - a.x) * go;
      // Up early, over the edge; down, where edges are known, only once past it.
      const drops = b.y < a.y && this.options.clear;
      out.y = a.y + (b.y - a.y) * smooth(drops ? (w - 0.7) / 0.3 : w * 1.6 - 0.1);
      out.z = a.z + (b.z - a.z) * go;
      out.yaw = a.yaw + turnBetween(a.yaw, b.yaw) * go;
      out.seat = a.seat + (b.seat - a.seat) * go;
      out.swing = w < 1 ? w : 0;
      out.lift =
        (0.03 + 0.026 * ahead + Math.max(0, b.y - a.y) * 0.4) * Math.sin(Math.PI * w) ** 1.2;
      out.pitch = swingPitch(w, ahead, n + 2 > steps ? 0 : ahead);
      return;
    }
    out.x = a.x;
    out.y = a.y;
    out.z = a.z;
    out.yaw = a.yaw;
    out.seat = a.seat;
    const before = prints[n - 2];
    if (before && n <= steps) {
      const landing = 1 - unit((stride - n + LAND) / 0.2);
      if (landing > 0) out.pitch = HEEL * strideAlong(before, a) * landing * landing;
    }
    if (b) {
      // The heel comes up behind the walker. Standing at the start it is still down.
      const from = Math.max(n + 0.08, 0.5);
      const raise = unit((stride - from) / (n + LIFT - from));
      if (raise > 0) out.pitch -= TOE_OFF * strideAlong(a, b) * raise ** 1.7;
    }
  }
}

/** Radians: the toe up as the heel lands; the heel up as the toe leaves. */
const HEEL = 0.3;
const TOE_OFF = 0.72;
/** How much of a full forward stride two prints of one foot are apart, 0 to 1. */
function strideAlong(a: Print, b: Print): number {
  const along = (b.x - a.x) * Math.sin(a.yaw) + (b.z - a.z) * Math.cos(a.yaw);
  return 0.12 + 0.88 * unit(along / 1.25);
}
function swingPitch(w: number, leaving: number, landing: number): number {
  // Trails off the toe, levels as it passes the other leg, lifts for the heel.
  if (w < 0.7) return -TOE_OFF * leaving * (1 - smooth(w / 0.7)) * (1 + 0.9 * w);
  return HEEL * landing * smooth((w - 0.7) / 0.28);
}
