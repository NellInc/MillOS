/**
 * THE FRONT YARD'S THREE (art entry D7): one on the pallet truck, one checking
 * the trailer, one counting the loads by the dispatch bays.
 *
 * Each has a beat: an authored loop, laid out once and then only read at a
 * time. So a picture taken at one hour is always the same picture, a stop
 * holds everybody by holding the clock, and nobody has to look out for anybody
 * else: `yardLifeLayout.test.ts` holds the beats apart for good.
 *
 * Time is seconds of the mill's standard pace. Pure: no React, no store, no clock.
 */
import {
  CREW_WALKWAY,
  DISPATCH_X,
  FLAT_TRAILER,
  STACK_SLOTS,
  type PlanPoint,
  type StackSlot,
} from '../constants/yardLifeLayout';
import { buildRoad, createRoadPose, sampleRoad, type RoadPath } from './vehicles/roadPath';

export interface CrewPose {
  x: number;
  z: number;
  yaw: number;
  /** Metres a second over the ground, along the facing. */
  speed: number;
  /** What the hands are doing. */
  task: 'walk' | 'stand' | 'work' | 'push' | 'pull';
}
export const createCrewPose = (): CrewPose => ({ x: 0, z: 0, yaw: 0, speed: 0, task: 'stand' });

/** The shorter way round from heading `a` to heading `b`. */
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const turnBetween = (a: number, b: number, t: number) => a + turnTo(a, b) * t * t * (3 - 2 * t);
const at = (path: RoadPath, s: number) => sampleRoad(path, s, createRoadPose());

// ---------------------------------------------------------------------------
// The pallet truck
// ---------------------------------------------------------------------------

/**
 * The truck's own frame: its load wheels are the origin (they roll straight,
 * so they are what its path is the path of) and the handle is toward +z.
 */
export const PALLET_TRUCK = {
  /** Middle of the load, ahead of the load wheels. */
  load: 0.42,
  /** The steered wheels the handle turns on. */
  hinge: 1.14,
  /** From there to the grip, level, and how high the grip is. */
  tiller: 0.45,
  gripY: 1.05,
  /** The hands reach this far in front of the body, or behind it when pulling. */
  reach: 0.2,
  lift: 0.075,
} as const;
const BODY = PALLET_TRUCK.tiller + PALLET_TRUCK.reach;

export interface PalletTruckPose {
  /** The load wheels. */
  x: number;
  z: number;
  /** Which way the handle end points. */
  yaw: number;
  /** The handle's own turn from straight, radians. */
  steer: number;
  /** Forks up, 0 to 1. */
  lift: number;
  /** Metres rolled, for the wheels. */
  rolled: number;
  /** The stack on the forks, or -1. */
  carrying: number;
}
export const createPalletTruckPose = (): PalletTruckPose => ({
  x: 0,
  z: 0,
  yaw: 0,
  steer: 0,
  lift: 0,
  rolled: 0,
  carrying: -1,
});

/** Pallets in each of the four stacks on the ground. */
export const YARD_STACKS = [6, 4, 7, 5] as const;
/** Where each stack stands when the loop begins. */
export const STACKS_AT_START: readonly StackSlot[] = ['s0', 's1', 't0', 't1'];
/**
 * One round of the loop: which place a stack is taken from and where it is put
 * down. The truck never crosses the aisle empty, and never along one line, so
 * it always has a bend to swing round in. A round leaves the same four places
 * filled, each by the next stack along; after four, every stack is home.
 */
const ROUND: readonly (readonly [from: StackSlot, to: StackSlot])[] = [
  ['s0', 't2'],
  ['t0', 's2'],
  ['s1', 't0'],
  ['t1', 's0'],
  ['s2', 't1'],
  ['t2', 's1'],
];
export const STACK_MOVES = [...ROUND, ...ROUND, ...ROUND, ...ROUND];

const PULL = 0.95;
const PUSH = 0.8;
const LIFT_SECONDS = 2.2;
const TURN_SECONDS = 1.5;
const REST_SECONDS = 5;

/**
 * The walk of whoever pulls the truck along `path`: in a bend they go further
 * than its wheels do, and it is their pace that has to be a walk.
 */
interface PullWalk {
  readonly length: number;
  /** Metres walked, and which way, at each even step along the wheels' path. */
  readonly walked: Float64Array;
  readonly yaw: Float64Array;
}
const PULL_STEP = 0.1;
function pullWalk(path: RoadPath): PullWalk {
  const count = Math.ceil(path.length / PULL_STEP) + 1;
  const xs: number[] = [];
  const zs: number[] = [];
  const walked = new Float64Array(count);
  const yaw = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const p = at(path, (path.length * i) / (count - 1));
    const lead = p.yaw + Math.atan(PALLET_TRUCK.hinge * p.bend);
    xs.push(p.x + Math.sin(p.yaw) * PALLET_TRUCK.hinge + Math.sin(lead) * BODY);
    zs.push(p.z + Math.cos(p.yaw) * PALLET_TRUCK.hinge + Math.cos(lead) * BODY);
    if (i) walked[i] = walked[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  }
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 3);
    const b = Math.min(count - 1, i + 3);
    yaw[i] = Math.atan2(xs[b] - xs[a], zs[b] - zs[a]);
    if (i) yaw[i] = yaw[i - 1] + turnTo(yaw[i - 1], yaw[i]);
  }
  return { length: walked[count - 1], walked, yaw };
}
/** Wheels' distance and the walker's heading after `metres` of walking. */
function readWalk(walk: PullWalk, path: RoadPath, metres: number) {
  const last = walk.walked.length - 1;
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (walk.walked[middle] <= metres) low = middle;
    else high = middle;
  }
  const span = walk.walked[high] - walk.walked[low];
  const t = span > 0 ? Math.min(1, (metres - walk.walked[low]) / span) : 0;
  going.s = (path.length * (low + t)) / last;
  going.yaw = walk.yaw[low] + (walk.yaw[high] - walk.yaw[low]) * t;
}

type TruckStep = { start: number; seconds: number; carrying: number; rolled: number } & (
  | { kind: 'pull'; path: RoadPath; walk: PullWalk }
  | { kind: 'push'; path: RoadPath }
  | { kind: 'lift' | 'lower' | 'turn' | 'rest'; x: number; z: number; yaw: number; to: 1 | -1 }
);

const roadPose = createRoadPose();
const going = { s: 0, v: 0, yaw: 0 };

/** Seconds to cover `length` from rest to rest, easing over the first and last half metre. */
const EASE = 0.5;
const strollSeconds = (length: number, speed: number) => (length + 2 * EASE) / speed;
/** Distance and speed `t` seconds into such a stroll. */
function stroll(length: number, speed: number, t: number, out: { s: number; v: number }) {
  // Constant acceleration over EASE metres at each end takes 2 EASE / speed.
  const ramp = (2 * EASE) / speed;
  const end = strollSeconds(length, speed);
  const u = Math.max(0, Math.min(end, t));
  const back = end - u;
  if (u < ramp) {
    out.s = (0.5 * speed * u * u) / ramp;
    out.v = (speed * u) / ramp;
  } else if (back < ramp) {
    out.s = length - (0.5 * speed * back * back) / ramp;
    out.v = (speed * back) / ramp;
  } else {
    out.s = EASE + speed * (u - ramp);
    out.v = speed;
  }
}

/** Which way the handle points while the forks are in this place. */
const handleYaw = (slot: StackSlot) => (-STACK_SLOTS[slot].forks * Math.PI) / 2;
/** The load wheels, forks fully in. */
const inPlace = (slot: StackSlot): PlanPoint => {
  const { x, z, forks } = STACK_SLOTS[slot];
  return [x + forks * PALLET_TRUCK.load, z];
};

function pallets() {
  const steps: TruckStep[] = [];
  /** When each stack reaches the ground, and where. */
  const drops: { at: number; stack: number; place: StackSlot }[] = [];
  let start = 0;
  let rolled = 0;
  const add = (
    step: { seconds: number; carrying: number } & (
      | { kind: 'pull'; path: RoadPath; walk: PullWalk }
      | { kind: 'push'; path: RoadPath }
      | { kind: 'lift' | 'lower' | 'turn' | 'rest'; x: number; z: number; yaw: number; to: 1 | -1 }
    )
  ) => {
    steps.push({ ...step, start, rolled } as TruckStep);
    start += step.seconds;
    if ('path' in step) rolled += step.path.length * (step.kind === 'push' ? -1 : 1);
  };
  const places = new Map<number, StackSlot>(STACKS_AT_START.map((slot, i) => [i, slot]));
  /** Out of one place, round, and into another. */
  const travel = (from: StackSlot, to: StackSlot, carrying: number) => {
    const a = inPlace(from);
    const b = inPlace(to);
    const side = STACK_SLOTS[to].forks;
    // Lined up in the middle of the aisle, the forks toward the new place.
    const lined = side > 0 ? -37.35 : -35.3;
    const across = STACK_SLOTS[from].forks === side;
    const corner = across ? (side > 0 ? -34.6 : -38.05) : side > 0 ? -35.05 : -37.6;
    const radius = Math.min(0.85, Math.abs(b[1] - a[1]) / 2 - 0.02);
    const out = buildRoad([a, [corner, a[1], radius], [corner, b[1], radius], [lined, b[1]]], 9, 2);
    const still = { x: a[0], z: a[1], yaw: handleYaw(from) };
    add({ kind: 'turn', ...still, to: 1, seconds: TURN_SECONDS, carrying });
    const walk = pullWalk(out);
    add({ kind: 'pull', path: out, walk, seconds: strollSeconds(walk.length, PULL), carrying });
    add({
      kind: 'turn',
      x: lined,
      z: b[1],
      yaw: handleYaw(to),
      to: -1,
      seconds: TURN_SECONDS,
      carrying,
    });
    const into = buildRoad([[lined, b[1]], b], 9, 2);
    add({ kind: 'push', path: into, seconds: strollSeconds(into.length, PUSH), carrying });
  };
  STACK_MOVES.forEach(([from, to], i) => {
    const stack = [...places].find(([, slot]) => slot === from)![0];
    const pick = { x: inPlace(from)[0], z: inPlace(from)[1], yaw: handleYaw(from), to: 1 as const };
    add({ kind: 'lift', ...pick, seconds: LIFT_SECONDS, carrying: stack });
    travel(from, to, stack);
    const drop = { x: inPlace(to)[0], z: inPlace(to)[1], yaw: handleYaw(to), to: 1 as const };
    add({ kind: 'lower', ...drop, seconds: LIFT_SECONDS, carrying: stack });
    places.set(stack, to);
    drops.push({ at: start, stack, place: to });
    add({ kind: 'rest', ...drop, seconds: REST_SECONDS, carrying: -1 });
    travel(to, STACK_MOVES[(i + 1) % STACK_MOVES.length][0], -1);
  });
  return { steps, drops, seconds: start, home: places };
}

let made: ReturnType<typeof pallets> | undefined;
const truckLoop = () => (made ??= pallets());
/** Seconds round the pallet truck's loop. */
export const palletLoopSeconds = () => truckLoop().seconds;

const stepAt = <T extends { start: number; seconds: number }>(steps: readonly T[], t: number) => {
  let i = 0;
  while (i < steps.length - 1 && steps[i].start + steps[i].seconds <= t) i += 1;
  return steps[i];
};
const wrap = (t: number, period: number) => ((t % period) + period) % period;

/** The pallet truck and whoever has hold of it, `seconds` into the loop. */
export function samplePalletTruck(seconds: number, truck: PalletTruckPose, person: CrewPose): void {
  const { steps, seconds: period } = truckLoop();
  const t = wrap(seconds, period);
  const step = stepAt(steps, t);
  const into = t - step.start;
  truck.carrying = step.carrying;
  truck.steer = 0;
  truck.lift = step.carrying >= 0 ? 1 : 0;
  truck.rolled = step.rolled;
  let facing: number;
  if (step.kind === 'pull' || step.kind === 'push') {
    const pull = step.kind === 'pull';
    if (step.kind === 'pull') {
      stroll(step.walk.length, PULL, into, going);
      readWalk(step.walk, step.path, going.s);
    } else stroll(step.path.length, PUSH, into, going);
    sampleRoad(step.path, going.s, roadPose);
    truck.x = roadPose.x;
    truck.z = roadPose.z;
    truck.yaw = pull ? roadPose.yaw : roadPose.yaw + Math.PI;
    truck.rolled += pull ? going.s : -going.s;
    // Pulled round a bend, the handle leads: the hinge's own way is ahead of
    // the wheels' by as much as it swings wide of them.
    if (pull) truck.steer = Math.atan(PALLET_TRUCK.hinge * roadPose.bend);
    facing = pull ? going.yaw : roadPose.yaw;
    person.speed = going.v;
    person.task = step.kind;
  } else {
    truck.x = step.x;
    truck.z = step.z;
    truck.yaw = step.yaw;
    const u = Math.min(1, into / step.seconds);
    person.speed = 0;
    if (step.kind === 'turn') {
      // Hands off, half a turn, and hold of it again.
      const from = step.to > 0 ? step.yaw + Math.PI : step.yaw;
      facing = turnBetween(from, from + (step.to > 0 ? -1 : 1) * 3.1415, u);
      person.task = 'stand';
    } else {
      facing = step.yaw + Math.PI;
      person.task = step.kind === 'rest' ? 'stand' : 'push';
      const smooth = u * u * (3 - 2 * u);
      if (step.kind === 'lift') truck.lift = smooth;
      if (step.kind === 'lower') truck.lift = 1 - smooth;
    }
  }
  const sin = Math.sin(truck.yaw);
  const cos = Math.cos(truck.yaw);
  person.x = truck.x + sin * PALLET_TRUCK.hinge + Math.sin(truck.yaw + truck.steer) * BODY;
  person.z = truck.z + cos * PALLET_TRUCK.hinge + Math.cos(truck.yaw + truck.steer) * BODY;
  person.yaw = facing;
}

/** Where stack `index` stands, unless it is on the forks. */
export function stackPlace(index: number, seconds: number): StackSlot {
  const { drops, seconds: period } = truckLoop();
  const t = wrap(seconds, period);
  let place = STACKS_AT_START[index];
  for (const drop of drops) {
    if (drop.at > t) break;
    if (drop.stack === index) place = drop.place;
  }
  return place;
}

// ---------------------------------------------------------------------------
// Beats on foot
// ---------------------------------------------------------------------------

/** A stop on a beat: where, which way to look, and for how long. */
interface Stop {
  readonly at: PlanPoint;
  readonly look: PlanPoint;
  readonly seconds: number;
  /** Writing on the board, or only standing. */
  readonly work?: boolean;
  /** Corners on the way there from the stop before. */
  readonly by?: readonly PlanPoint[];
}
const WALK = 1.2;
const LOOK_SECONDS = 0.9;

type BeatStep = { start: number; seconds: number; yaw: number; from: number } & (
  | { kind: 'walk'; path: RoadPath }
  | { kind: 'stop'; x: number; z: number; work: boolean }
);
export interface Beat {
  readonly steps: readonly BeatStep[];
  readonly seconds: number;
}

/** Lay a loop of stops out in time. */
export function layBeat(stops: readonly Stop[]): Beat {
  const legs = stops.map((stop, i) => {
    const last = stops[(i + stops.length - 1) % stops.length];
    const corners = (stop.by ?? []).map(([x, z]) => [x, z, 0.45] as const);
    return buildRoad([last.at, ...corners, stop.at], 9, 2);
  });
  const steps: BeatStep[] = [];
  let start = 0;
  stops.forEach((stop, i) => {
    const seconds = strollSeconds(legs[i].length, WALK);
    const before = stops[(i + stops.length - 1) % stops.length];
    steps.push({
      kind: 'walk',
      path: legs[i],
      start,
      seconds,
      yaw: 0,
      from: Math.atan2(before.look[0] - before.at[0], before.look[1] - before.at[1]),
    });
    start += seconds;
    steps.push({
      kind: 'stop',
      x: stop.at[0],
      z: stop.at[1],
      work: stop.work ?? false,
      start,
      seconds: stop.seconds,
      yaw: Math.atan2(stop.look[0] - stop.at[0], stop.look[1] - stop.at[1]),
      from: at(legs[i], legs[i].length).yaw,
    });
    start += stop.seconds;
  });
  return { steps, seconds: start };
}

export function sampleBeat(beat: Beat, seconds: number, out: CrewPose): CrewPose {
  const t = wrap(seconds, beat.seconds);
  const step = stepAt(beat.steps, t);
  const into = t - step.start;
  if (step.kind === 'walk') {
    stroll(step.path.length, WALK, into, going);
    sampleRoad(step.path, going.s, roadPose);
    out.x = roadPose.x;
    out.z = roadPose.z;
    out.yaw = turnBetween(step.from, roadPose.yaw, Math.min(1, into / LOOK_SECONDS));
    out.speed = going.v;
    out.task = 'walk';
  } else {
    out.x = step.x;
    out.z = step.z;
    out.yaw = turnBetween(step.from, step.yaw, Math.min(1, into / LOOK_SECONDS));
    out.speed = 0;
    // A look round before the pen comes out, and again before moving on.
    out.task =
      step.work && into > LOOK_SECONDS + 0.8 && into < step.seconds - 1.2 ? 'work' : 'stand';
  }
  return out;
}

const WAY = CREW_WALKWAY[0][0];
const LINE = CREW_WALKWAY[1][1];
const SIDE = FLAT_TRAILER.x - FLAT_TRAILER.halfWidth;

/** The trailer check: round the painted way, stopping at the nose, the load and the store. */
export const TRAILER_CHECK_STOPS: readonly Stop[] = [
  { at: [WAY - 0.3, LINE], look: [FLAT_TRAILER.x, FLAT_TRAILER.noseZ], seconds: 16, work: true },
  { at: [-33.6, 62.6], look: [SIDE, 60.8], seconds: 21, work: true, by: [[-32.6, LINE]] },
  {
    at: [-38.7, 63.1],
    look: [-41.8, 58.4],
    seconds: 18,
    work: true,
    by: [
      [-34.6, LINE],
      [-37.8, LINE],
    ],
  },
  {
    at: [WAY, 70.2],
    look: [-24, 74],
    seconds: 12,
    by: [
      [-37.8, LINE],
      [WAY, LINE],
    ],
  },
];

const COUNT_X = DISPATCH_X;
/** The count: along the dispatch bays to the loads by the gate, and back. */
export const LOAD_COUNT_STOPS: readonly Stop[] = [
  { at: [28.25, 82.3], look: [26.8, 82.2], seconds: 22, work: true, by: [[COUNT_X, 80.6]] },
  {
    at: [28.1, 71],
    look: [24, 69.5],
    seconds: 17,
    work: true,
    by: [
      [COUNT_X, 80.8],
      [COUNT_X, 72],
    ],
  },
  {
    at: [28.1, 61.4],
    look: [23.5, 60.6],
    seconds: 20,
    work: true,
    by: [
      [COUNT_X, 70.2],
      [COUNT_X, 62.4],
    ],
  },
  { at: [COUNT_X, 66.4], look: [22, 74], seconds: 9, by: [[COUNT_X, 62.4]] },
];

const beats = new Map<readonly Stop[], Beat>();
/** A beat, laid out the first time somebody asks for it. */
export function beatOf(stops: readonly Stop[]): Beat {
  let beat = beats.get(stops);
  if (!beat) beats.set(stops, (beat = layBeat(stops)));
  return beat;
}

// ---------------------------------------------------------------------------
// The receiving yard's two (endYard)
// ---------------------------------------------------------------------------

/** How long a talk in the receiving yard lasts. */
export const YARD_TALK_SECONDS = 24;
/** They stop here on every round and talk, an arm's length and a bit apart: on the paved way along
    the hall (`REAR_CROSS_PATH`), by its edge to the yard, so that whoever walks there gets past. */
const TALK = {
  fitter: [-22.5, -60.85],
  clerk: [-21.35, -60.8],
  seconds: YARD_TALK_SECONDS,
} as const;

/** The fitter: the tyre deck's frame, the air line, the pallet truck's charger. */
export const YARD_FITTER_STOPS: readonly Stop[] = [
  { at: TALK.fitter, look: TALK.clerk, seconds: TALK.seconds, by: [[-23.4, -68.4]] },
  {
    at: [-29, -80.7],
    look: [-27.9, -84],
    seconds: 26,
    work: true,
    by: [
      [-24.2, -69.6],
      [-27.6, -76.4],
    ],
  },
  { at: [-28.6, -70.2], look: [-30, -70], seconds: 15, by: [[-28.8, -76]] },
  { at: [-23.7, -73.6], look: [-26, -74], seconds: 18, work: true, by: [[-26.6, -70.9]] },
];

/** Goods in: the empties beside the canopy, the lorry on the dock, a look up the lane. */
export const GOODS_IN_STOPS: readonly Stop[] = [
  // The board is up, and what the fitter says goes on it.
  { at: TALK.clerk, look: TALK.fitter, seconds: TALK.seconds, work: true },
  { at: [-13, -58.2], look: [-13.6, -53.6], seconds: 21, work: true, by: [[-16.4, -61.4]] },
  {
    at: [-6.7, -61.8],
    look: [-0.8, -59.6],
    seconds: 19,
    work: true,
    by: [
      [-12.4, -61.2],
      [-10.6, -61.8],
    ],
  },
  { at: [-15.6, -64.6], look: [-13, -78], seconds: 11, by: [[-10, -63.6]] },
];

/** Both rounds, made to last equally long and to begin with both standing at the talk. */
function talkingPair(first: readonly Stop[], second: readonly Stop[]): readonly [Beat, Beat] {
  const [a, b] = [layBeat(first), layBeat(second)];
  const longest = Math.max(a.seconds, b.seconds);
  // Whoever is round sooner takes the longer look at their second stop.
  const even = (stops: readonly Stop[], beat: Beat): Beat => {
    const spare = longest - beat.seconds;
    return spare > 0
      ? layBeat(stops.map((s, i) => (i === 1 ? { ...s, seconds: s.seconds + spare } : s)))
      : beat;
  };
  return [even(first, a), even(second, b)];
}
const DAY_NOON = 12 * 120;
/** A pair on their round, `noon` seconds after the talk began when the clock strikes twelve. */
const samplePair = (
  pair: readonly [Beat, Beat],
  who: 0 | 1,
  seconds: number,
  noon: number,
  out: CrewPose
): CrewPose =>
  // The first step is the walk to the talk: both arrive there together.
  sampleBeat(pair[who], seconds - DAY_NOON + noon + pair[who].steps[0].seconds, out);

let receiving: ReturnType<typeof talkingPair> | undefined;
/** Seconds into the round at which noon finds them: together, in the middle of their talk. */
const NOON = 9;

/** Where the fitter (0) or the clerk (1) is, `seconds` of the mill's standard pace into the day. */
export function sampleReceivingCrew(who: 0 | 1, seconds: number, out: CrewPose): CrewPose {
  receiving ??= talkingPair(YARD_FITTER_STOPS, GOODS_IN_STOPS);
  return samplePair(receiving, who, seconds, NOON, out);
}

/** Seconds into the talk, the same for both, or -1 while they are on their rounds. */
export function receivingTalkAt(seconds: number): number {
  receiving ??= talkingPair(YARD_FITTER_STOPS, GOODS_IN_STOPS);
  const into = wrap(seconds - DAY_NOON + NOON, receiving[0].seconds);
  return into < TALK.seconds ? into : -1;
}

// ---------------------------------------------------------------------------
// The west yard's four (endYard), among `constants/westYardLayout.ts`
// ---------------------------------------------------------------------------

/** One counts the sacks in at the open box, one brings word from the trailer. */
const DOORS = { tally: [-58.7, 46.3], packer: [-57.6, 46.4], seconds: 24 } as const;
const TALLY_STOPS: readonly Stop[] = [
  { at: DOORS.tally, look: DOORS.packer, seconds: DOORS.seconds, by: [[-57.9, 45]] },
  { at: [-59.7, 45.9], look: [-60.35, 43], seconds: 22, work: true },
  {
    at: [-57.9, 37.3],
    look: [-56.4, 39.4],
    seconds: 19,
    work: true,
    by: [
      [-58.7, 46.7],
      [-57.9, 45],
    ],
  },
];
const PACKER_STOPS: readonly Stop[] = [
  { at: DOORS.packer, look: DOORS.tally, seconds: DOORS.seconds, by: [[-53, 46.8]] },
  { at: [-52.9, 53.4], look: [-54.4, 55], seconds: 20, by: [[-53.6, 47.4]] },
  { at: [-53.4, 42], look: [-54.9, 42.2], seconds: 16 },
];
/** Two on their way between the doors and the boxes, side by side. */
const wayDown = (x: number, z: number): readonly Stop[] => [
  { at: [x, 46.8 + z], look: [-54.8, 42.8], seconds: 21 },
  { at: [x, 6.2 + z], look: [-56.4, 2.6], seconds: 17 },
];

let west: ReturnType<typeof talkingPair>[] | undefined;
/** Noon finds the pair on foot half way down the yard, where both the gate and the hall see them. */
const WEST_NOON = [52, 41] as const;

/** Where each of the four is: tally, packer, and the two who walk. */
export function sampleWestCrew(who: 0 | 1 | 2 | 3, seconds: number, out: CrewPose): CrewPose {
  west ??= [
    talkingPair(TALLY_STOPS, PACKER_STOPS),
    talkingPair(wayDown(-51.75, 0), wayDown(-50.95, -0.35)),
  ];
  const of = who >> 1;
  return samplePair(west[of], (who & 1) as 0 | 1, seconds, WEST_NOON[of], out);
}
