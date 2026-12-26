/**
 * HOW A LORRY'S VISIT LOOKS (art entries D4 and A23).
 *
 * `truckController.ts` owns the visit: when a lorry comes, docks, may be loaded
 * and goes. This module only redraws it. It turns the controller's own progress
 * into seconds of the nominal visit (`visitSecond`), and looks the picture up in
 * a second timetable of exactly the same length (`lorryPlan`): out of the tunnel
 * at road speed, a stop at the closed arm, on the shipping side a stop on the
 * weighbridge, a slower turn, a short pull-forward and a slower-looking reverse.
 * The short pull-forward is what pays for the two stops. Docked is docked at the
 * same second, a held lorry holds the picture too, and nothing here is ever read
 * back by the plant.
 *
 * Everything is in the controller's frame, which is the shipping yard's; the
 * receiving yard is that turned half a revolution about the site origin. There
 * the lorry has a footbridge across the end of its yard: its steps start 104.24 m
 * out, and the step-free ramp beside them stands on x 4.8-7.2 from 94 m. So it
 * stops with its nose short of 101 m, and on its way out crosses the ramp's line
 * before the ramp begins.
 *
 * The plant's lorry begins and ends 18 m inside the road tunnel, among its lamps.
 * The drawn one comes out of the dark behind them, and rolls on into it after the
 * plant has let it go (`lost`).
 */
import { LORRY_PACE, LORRY_WAY_OUT } from './lorryVisitTimes';
import {
  createTruckController,
  stepTruckController,
  type TruckControllerState,
} from './truckController';
import type { TruckPhase } from './useTruckPhysics';

type Dock = 'shipping' | 'receiving';

export interface LorryPose {
  x: number;
  z: number;
  yaw: number;
  trailerYaw: number;
  /** Lock of the front wheels in the controller's sign: positive is to the right. */
  steer: number;
  /** Metres the wheels have rolled, forwards less backwards. */
  travel: number;
  /** Metres a second, backwards negative, and its rate of change. */
  speed: number;
  acceleration: number;
}

/** What the lorry is doing, second by second, for its lamps, its sounds and the arms. */
export type LorryBeat =
  | 'road'
  | 'braking'
  | 'at-arm'
  | 'onto-scale'
  | 'on-scale'
  | 'turning'
  | 'changing'
  | 'backing'
  | 'docked'
  | 'leaving';

const WHEELBASE = 3.8;
const TRAILER = 8.2;
const DS = 0.05;
export const PLAN_STEP = 1 / 20;

// ---- Paths ----------------------------------------------------------------

interface Path {
  readonly x: number[];
  readonly z: number[];
  readonly yaw: number[];
  readonly bend: number[];
  readonly trailer: number[];
  readonly length: number;
}
type Piece = readonly [length: number, bend: (t: number) => number];
const straight = (length: number): Piece => [length, () => 0];
/** A bend of `turn` radians over `length` metres, eased in and out over `ease` of it. */
const bend = (turn: number, length: number, ease = 0.22): Piece => {
  const peak = turn / length / (1 - ease);
  return [length, (t) => peak * Math.max(0, Math.min(1, t / ease, (1 - t) / ease))];
};

function drive(x: number, z: number, yaw: number, trailer: number, pieces: readonly Piece[]): Path {
  const path = { x: [x], z: [z], yaw: [yaw], bend: [0], trailer: [trailer], length: 0 };
  for (const [length, at] of pieces) {
    const steps = Math.max(1, Math.round(length / DS));
    const ds = length / steps;
    path.length += length;
    for (let i = 0; i < steps; i += 1) {
      const k = at((i + 0.5) / steps);
      const middle = yaw + (k * ds) / 2;
      x += Math.sin(middle) * ds;
      z += Math.cos(middle) * ds;
      yaw += k * ds;
      trailer += (Math.sin(yaw - trailer) * ds) / TRAILER;
      path.x.push(x);
      path.z.push(z);
      path.yaw.push(yaw);
      path.bend.push(at((i + 1) / steps));
      path.trailer.push(trailer);
    }
  }
  return path;
}
const last = <T>(list: readonly T[]): T => list[list.length - 1];

/** The value of `t` between `a` and `b` where a rising or falling `f` crosses nought. */
function solve(f: (t: number) => number, a: number, b: number): number {
  const sign = Math.sign(f(a));
  for (let i = 0; i < 40; i += 1) {
    const middle = (a + b) / 2;
    if (Math.sign(f(middle)) === sign) a = middle;
    else b = middle;
  }
  return (a + b) / 2;
}

/** Two equal and opposite bends that move the lorry `across` metres while going +z. */
const swerve = (across: number, turn: number, diagonal = 0): Piece[] => {
  const angle = Math.sign(across) * turn;
  const moved = (length: number) =>
    last(drive(0, 0, 0, 0, [bend(angle, length), straight(diagonal), bend(-angle, length)]).x);
  const length = solve((l) => moved(l) - across, 2, 60);
  return [bend(angle, length), straight(diagonal), bend(-angle, length)];
};

export const LORRY_ROUTE = {
  /** The dock, and the end of the plant's road in the tunnel. */
  dockZ: 62.28,
  roadZ: 238,
  /** Behind the tunnel's black end (z 274, `roadTunnelGloom.ts`): its nose as it comes, its tail as it goes. */
  comesZ: 280,
  goesZ: 287,
  inboundX: 22.5,
  outboundX: 17.5,
  /** Where the tractor's origin stands: nose 0.6 m short of the arm's stop line, then all wheels on the deck. */
  armZ: 121,
  scaleZ: 99.6,
  /** Where the first bend starts, and where the lorry stops to change into reverse. */
  turnZ: 90.6,
  changeZ: 95,
  changeX: -5.5,
  /**
   * Receiving's way out: a bend this sharp from this far off the dock, to a line
   * between the ramp (to x 7.3) and the time-clock post (from x 17.9), and over
   * into the lane once the post is behind it.
   */
  exitZ: 66.4,
  exitTurn: 0.95,
  exitBend: 17,
  exitX: 16,
  laneZ: 104,
} as const;

const R = LORRY_ROUTE;

/** In: down the road from `from`, round, and up to the place where it changes into reverse. */
function wayIn(from: number): Path {
  const across = R.changeX - R.inboundX;
  const uTurn = (length: number) => drive(0, 0, Math.PI, Math.PI, [bend(Math.PI, length, 0.14)]);
  const length = solve((l) => last(uTurn(l).x) - across, 20, 80);
  const turned = uTurn(length);
  const run = R.changeZ - (R.turnZ + last(turned.z));
  return drive(R.inboundX, from, Math.PI, Math.PI, [
    straight(from - R.turnZ),
    bend(Math.PI, length, 0.14),
    straight(run),
  ]);
}

/**
 * Back: the drive OUT of the dock onto that place, run backwards. A trailer
 * pushed along the line it would have been pulled along stays on it, which is
 * what a good driver does. The bend's place is chosen so that the trailer stands
 * at the angle the way in has left it at.
 */
function wayBack(trailerAtChange: number): Path {
  const make = (straightFirst: number) => {
    const s = swerve(R.changeX, 0.46);
    const span = last(drive(0, 0, 0, 0, s).z);
    const rest = R.changeZ - R.dockZ - straightFirst - span;
    return rest < 0
      ? null
      : drive(0, R.dockZ, 0, 0, [straight(straightFirst), ...s, straight(rest)]);
  };
  const s = last(drive(0, 0, 0, 0, swerve(R.changeX, 0.46)).z);
  const most = R.changeZ - R.dockZ - s;
  const at = solve(
    (first) => last(make(first)!.trailer) - (trailerAtChange - Math.PI * 2),
    0,
    most - 1e-6
  );
  return make(at)!;
}

/** Receiving's way out, clear of the ramp before the ramp begins. */
function wayOut(): Path {
  const across = R.exitX;
  const make = (diagonal: number) => [
    bend(R.exitTurn, R.exitBend, 0.2),
    straight(diagonal),
    bend(-R.exitTurn, R.exitBend, 0.2),
  ];
  const diagonal = solve((d) => last(drive(0, 0, 0, 0, make(d)).x) - across, 0, 30);
  const bends = [straight(R.exitZ - R.dockZ), ...make(diagonal)];
  const straightened = last(drive(0, R.dockZ, 0, 0, bends).z);
  const pieces = [
    ...bends,
    straight(R.laneZ - straightened),
    ...swerve(R.outboundX - R.exitX, 0.26),
  ];
  const reached = last(drive(0, R.dockZ, 0, 0, pieces).z);
  return drive(0, R.dockZ, 0, 0, [...pieces, straight(R.goesZ - reached)]);
}

// ---- Speed along them -----------------------------------------------------

interface Beat {
  readonly beat: LorryBeat;
  readonly from: number;
  readonly to: number;
  /** Speed and metres along at a second of this stretch. */
  readonly at: (t: number) => readonly [distance: number, speed: number, acceleration: number];
}
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Area under `smooth` from 0. */
const smoothArea = (t: number) => t * t * t * (1 - t / 2);

/** Speeds joined by eased changes: no jerk a visitor could see, and exact distances. */
class Timetable {
  readonly beats: Beat[] = [];
  clock = 0;
  distance = 0;
  speed: number;
  constructor(speed: number) {
    this.speed = speed;
  }
  hold(beat: LorryBeat, seconds: number) {
    const { distance, speed, clock } = this;
    this.beats.push({
      beat,
      from: clock,
      to: clock + seconds,
      at: (t) => [distance + speed * t, speed, 0],
    });
    this.clock += seconds;
    this.distance += speed * seconds;
  }
  change(beat: LorryBeat, to: number, seconds: number) {
    const { distance, speed, clock } = this;
    this.beats.push({
      beat,
      from: clock,
      to: clock + seconds,
      at: (t) => {
        const u = Math.min(1, t / seconds);
        return [
          distance + speed * t + (to - speed) * smoothArea(u) * seconds,
          speed + (to - speed) * smooth(u),
          ((to - speed) * 6 * u * (1 - u)) / seconds,
        ];
      },
    });
    this.clock += seconds;
    this.distance += ((speed + to) / 2) * seconds;
    this.speed = to;
  }
  /** From here to rest `metres` on, no faster than `top`: up, along and down. */
  runTo(
    beat: LorryBeat,
    metres: number,
    top: number,
    up: number,
    down: number,
    ending: LorryBeat = beat
  ) {
    const ends = ((this.speed + top) / 2) * up + (top / 2) * down;
    if (ends > metres) {
      // Too short to reach that speed: go only as fast as it allows.
      top = (metres - (this.speed / 2) * up) / ((up + down) / 2);
      this.change(beat, top, up);
    } else {
      this.change(beat, top, up);
      this.hold(beat, (metres - ends) / top);
    }
    this.change(ending, 0, down);
  }
}

// ---- The controller's own visit -------------------------------------------

interface Marks {
  /** For each phase: how far on it is (metres, or seconds standing) at each second. */
  readonly phases: Partial<Record<TruckPhase, { by: number[]; at: number[]; speed: number[] }>>;
  readonly docked: number;
  readonly pulls: number;
  readonly gone: number;
  /** Its own way out, one pose a step from `pulls` on. */
  readonly away: readonly TruckControllerState[];
}
const STEP = 1 / 60;
/** The steps that are so many seconds and no distance. */
const STANDING: ReadonlySet<TruckPhase> = new Set([
  'stopping_to_back',
  'docked',
  'preparing_to_leave',
]);

/** One visit with nothing in its way, which is the timetable everybody else keeps. */
function nominalVisit(): Marks {
  let state = createTruckController('shipping', true);
  const phases: Marks['phases'] = {};
  let t = 0;
  let docked = 0;
  let pulls = 0;
  const away: TruckControllerState[] = [];
  const note = () => {
    const kept = (phases[state.phase] ??= { by: [], at: [], speed: [] });
    kept.by.push(STANDING.has(state.phase) ? state.phaseElapsed : state.phaseDistance);
    kept.at.push(t);
    kept.speed.push(Math.abs(state.motion.speed));
  };
  note();
  for (let i = 0; i < 60 * 400 && state.active; i += 1) {
    const result = stepTruckController(state, {
      deltaSeconds: STEP,
      arrivalReady: false,
      safetyHold: false,
      serviceComplete: true,
      speedMultiplier: 1,
    });
    t += STEP;
    if (result.dockedThisStep) docked = t;
    if (result.phaseChanged && result.state.phase === 'pulling_out') pulls = t;
    if (!result.state.active) break;
    state = result.state;
    if (pulls) away.push(state);
    note();
  }
  return { phases, docked, pulls, gone: t, away };
}

let marks: Marks | null = null;
export const nominalMarks = (): Marks => (marks ??= nominalVisit());

const find = (list: readonly number[], value: number): number => {
  let low = 0;
  let high = list.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (list[middle] <= value) low = middle;
    else high = middle;
  }
  return low;
};

/**
 * The second of the nominal visit a controller has got to, and how fast that
 * clock is running for it (1 in an ordinary visit, 0 when it is held).
 */
export function visitSecond(
  state: TruckControllerState,
  out: { seconds: number; rate: number }
): { seconds: number; rate: number } {
  const kept = nominalMarks().phases[state.phase];
  out.seconds = 0;
  out.rate = 0;
  if (!kept) return out;
  const moving = !STANDING.has(state.phase);
  const value = moving ? state.phaseDistance : state.phaseElapsed;
  const i = find(kept.by, value);
  const j = Math.min(kept.by.length - 1, i + 1);
  const gap = kept.by[j] - kept.by[i];
  const t = gap > 1e-9 ? Math.max(0, Math.min(1, (value - kept.by[i]) / gap)) : 0;
  out.seconds = kept.at[i] + (kept.at[j] - kept.at[i]) * t;
  const speed = kept.speed[i] + (kept.speed[j] - kept.speed[i]) * t;
  out.rate = moving
    ? speed > 0.05
      ? Math.min(3, Math.abs(state.motion.speed) / speed)
      : 1
    : state.phase === 'docked'
      ? 0
      : 1;
  return out;
}

// ---- The visit as it is drawn ---------------------------------------------

export interface LorryPlan {
  readonly dock: Dock;
  readonly docked: number;
  readonly pulls: number;
  /** When the plant has let it go, and when the last of it is out of sight. */
  readonly gone: number;
  readonly lost: number;
  readonly beats: readonly {
    readonly beat: LorryBeat;
    readonly from: number;
    readonly to: number;
  }[];
  /** One pose every `PLAN_STEP` seconds, eight numbers each. */
  readonly table: Float32Array;
  readonly count: number;
}
const WIDTH = 8;

function build(dock: Dock, stops: boolean): LorryPlan {
  const { docked, pulls, gone, away: own } = nominalMarks();
  // Only the timetable with stops has the seconds to spare for the longer road.
  const from = stops ? R.comesZ : R.roadZ;
  const inward = wayIn(from);
  const back = wayBack(last(inward.trailer));
  const times = LORRY_PACE[stops ? dock : 'straight-in'];

  const toArm = from - R.armZ;
  const toScale = from - R.scaleZ;
  const make = (atArm: number, onScale: number, road: number = times.road) => {
    const t = new Timetable(road);
    if (stops) {
      const brake = times.brake;
      t.hold('road', (toArm - (road / 2) * brake) / road);
      t.change('braking', 0, brake);
      t.hold('at-arm', atArm);
      if (dock === 'shipping') {
        t.runTo('onto-scale', toScale - t.distance, times.scale, 3.2, 3);
        t.hold('on-scale', onScale);
      }
      t.runTo('turning', inward.length - t.distance, times.turn, 4, 3.4);
    } else {
      // No stops: slow down on the road, and take the time in the turn.
      const slow = times.brake;
      const turnFrom = from - R.turnZ;
      t.hold('road', (turnFrom - ((road + times.turn) / 2) * slow - 2) / road);
      t.change('braking', times.turn, slow);
      const rest = inward.length - t.distance;
      const down = 3.4;
      t.hold('turning', (rest - (times.turn / 2) * down) / times.turn);
      t.change('turning', 0, down);
    }
    return t;
  };
  const backwards = new Timetable(0);
  const creep = 1.1;
  backwards.hold('changing', times.change);
  backwards.change('backing', times.back, 2.4);
  const toCreep = back.length - creep;
  backwards.hold(
    'backing',
    (toCreep - backwards.distance - ((times.back + 0.4) / 2) * 1.8) / times.back
  );
  backwards.change('backing', 0.4, 1.8);
  const settle = 1.2;
  backwards.hold('backing', (back.length - backwards.distance - 0.2 * settle) / 0.4);
  backwards.change('backing', 0, settle);

  // Whatever is left of the controller's time goes to the stops, so that the
  // lorry is at the dock in the very second the plant says it is.
  // With no stop to make it comes down the road at the pace that takes that long.
  const allowed = docked - backwards.clock;
  const spare = stops ? allowed - make(0, 0).clock : 0;
  const forward = stops
    ? make(spare * times.armShare, spare * (1 - times.armShare))
    : make(
        0,
        0,
        solve((road) => make(0, 0, road).clock - allowed, 4, 16)
      );

  const out = dock === 'receiving' ? wayOut() : null;
  const away = new Timetable(0);
  if (out) {
    const { bend: slow, metres, road } = LORRY_WAY_OUT;
    away.change('leaving', slow, 3.6);
    away.hold('leaving', (metres - away.distance) / slow);
    away.change('leaving', road, 7);
    away.hold('leaving', (out.length - away.distance) / road);
  }

  // The plant's own way out ends at its road's pace; it goes on at that.
  const ends = own[own.length - 1];
  const lost = out ? pulls + away.clock : gone + (R.goesZ - ends.z) / ends.motion.speed;
  const count = Math.ceil(lost / PLAN_STEP) + 2;
  const table = new Float32Array(count * WIDTH);
  const at = (list: readonly number[], d: number) => {
    const s = Math.max(0, Math.min(list.length - 1, d));
    const i = Math.min(list.length - 2, Math.floor(s));
    return list[i] + (list[i + 1] - list[i]) * (s - i);
  };
  const sample = (run: Timetable, t: number) => {
    const beat = run.beats.find((b) => t < b.to) ?? last(run.beats);
    return beat.at(Math.max(0, Math.min(beat.to, t) - beat.from));
  };
  const put = (
    row: number,
    path: Path,
    d: number,
    travel: number,
    speed: number,
    acceleration: number,
    turnBack = 0
  ) => {
    const s = (d / path.length) * (path.x.length - 1);
    table.set(
      [
        at(path.x, s),
        at(path.z, s),
        at(path.yaw, s) - turnBack,
        at(path.trailer, s) - turnBack,
        -Math.atan(at(path.bend, s) * WHEELBASE),
        travel,
        speed,
        acceleration,
      ],
      row * WIDTH
    );
  };
  /** Shipping leaves by the plant's own way out, which is clear of everything in its yard. */
  const putOwn = (row: number, travel: number, t: number) => {
    const s = Math.min(own.length - 1.001, t / STEP);
    const on = (t / STEP - s) * STEP * ends.motion.speed;
    const a = own[Math.floor(s)];
    const b = own[Math.floor(s) + 1];
    const mix = (from: number, to: number) => from + (to - from) * (s % 1);
    table.set(
      [
        mix(a.x, b.x),
        mix(a.z, b.z) + on,
        mix(a.tractorYaw, b.tractorYaw),
        mix(a.trailerYaw, b.trailerYaw),
        mix(a.steeringAngle, b.steeringAngle),
        travel + mix(a.wheelTravel, b.wheelTravel) - own[0].wheelTravel + on,
        mix(a.motion.speed, b.motion.speed),
        mix(a.motion.acceleration, b.motion.acceleration),
      ],
      row * WIDTH
    );
  };
  const half = Math.PI * 2;
  for (let i = 0; i < count; i += 1) {
    const t = i * PLAN_STEP;
    if (t < forward.clock) {
      const [d, v, a] = sample(forward, t);
      put(i, inward, Math.min(inward.length, d), d, v, a, half);
    } else if (t < docked) {
      const [d, v, a] = sample(backwards, t - forward.clock);
      const done = Math.min(back.length, d);
      put(i, back, back.length - done, inward.length - done, -v, -a);
    } else if (t < pulls) {
      put(i, back, 0, inward.length - back.length, 0, 0);
    } else if (!out) {
      putOwn(i, inward.length - back.length, t - pulls);
    } else {
      const [d, v, a] = sample(away, t - pulls);
      put(i, out, Math.min(out.length, d), inward.length - back.length + d, v, a);
    }
  }
  const beats: { beat: LorryBeat; from: number; to: number }[] = [];
  const add = (beat: LorryBeat, from: number, to: number) => {
    const before = beats[beats.length - 1];
    if (before && before.beat === beat) before.to = to;
    else beats.push({ beat, from, to });
  };
  forward.beats.forEach((b) => add(b.beat, b.from, b.to));
  backwards.beats.forEach((b) => add(b.beat, b.from + forward.clock, b.to + forward.clock));
  add('docked', docked, pulls);
  add('leaving', pulls, lost);
  return { dock, docked, pulls, gone, lost, beats, table, count };
}

const plans = new Map<string, LorryPlan>();
/** The drawn visit at a dock, with or without the stop at the arm and on the scale. */
export function lorryPlan(dock: Dock, stops: boolean): LorryPlan {
  const key = `${dock}:${stops}`;
  let plan = plans.get(key);
  if (!plan) plans.set(key, (plan = build(dock, stops)));
  return plan;
}

/** The pose at a second of the visit, into `out`. Allocates nothing. */
export function planPose(plan: LorryPlan, seconds: number, out: LorryPose): LorryPose {
  const s = Math.max(0, Math.min(plan.count - 1.001, seconds / PLAN_STEP));
  const i = Math.floor(s);
  const t = s - i;
  const { table } = plan;
  const get = (k: number) => {
    const a = table[i * WIDTH + k];
    return a + (table[(i + 1) * WIDTH + k] - a) * t;
  };
  out.x = get(0);
  out.z = get(1);
  out.yaw = get(2);
  out.trailerYaw = get(3);
  out.steer = get(4);
  out.travel = get(5);
  out.speed = get(6);
  out.acceleration = get(7);
  return out;
}

export function planBeat(plan: LorryPlan, seconds: number): LorryBeat {
  for (const beat of plan.beats) if (seconds < beat.to) return beat.beat;
  return 'leaving';
}
/** The second at which what it is at began. */
export function beatStart(plan: LorryPlan, seconds: number): number {
  for (const beat of plan.beats) if (seconds < beat.to) return beat.from;
  return plan.pulls;
}
