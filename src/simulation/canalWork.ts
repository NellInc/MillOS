/**
 * The canal's working day (ART E8boat): who works the lock, the boat and the two hand
 * cranes, and where each tray of flour is. Like the voyage it is a pure function of the
 * game's hour, in the seconds of the standard pace, so pause, pace and rewind hold it.
 *
 * Three people. One steers, and works the crane at the wharf. One keeps each lockside:
 * they push the beams open and draw them shut, wind the paddles from the shut gate,
 * and the west one walks up to the landing to work the crane there. Four trays go up in
 * a day, one a voyage; at midnight, with nobody about, the stacks stand as at the start.
 *
 * It is scenery. No order, stock or figure of the plant reads it, and it reads none.
 *
 * Working if a hand is on the beam while it moves, nobody stands on a gate that opens,
 * and every tray is always in one place.
 */
import { CANAL_BOAT_BUILT, canalBoatDeck } from '../constants/canalBoatShape';
import { CANAL_GATES, CANAL_LEVELS, CANAL_X, lockLeafAngle } from '../constants/canalLockLayout';
import {
  CANAL_BERTH,
  CANAL_LANDING,
  CANAL_PADDLES,
  CANAL_SAILINGS,
  CANAL_VOYAGE_SECONDS,
  canalLegStart as leg,
} from './canalVoyage';
import { WalkPlan, createWalkState, type WalkState, type WayPoint } from './footsteps';
import { STANDARD_GAME_SPEED } from './pace';
import { WALK_STYLES, type WalkStyle } from './walkStyles';

const SECONDS_PER_HOUR = 3600 / STANDARD_GAME_SPEED;
const SIDE_Y = CANAL_LEVELS.highCoping;
const BOARD_Y = SIDE_Y + 0.1;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** The gates' own easing, solved for the moment they have opened by `share`. */
function whenOpen(share: number) {
  let [a, b] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (smooth(m) < share) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

// ---- The day ---------------------------------------------------------------------

/** They are about from before the first sailing until the last boat is home. */
export const CREW_HOURS = [7.6, 23.95] as const;
/** The lift at the wharf comes before a sailing, by so many seconds from and to. */
const LOAD = { from: -46, to: -22, back: -14 } as const;
/** At the landing it starts this long after the boat is alongside. */
const UNLOAD = { swing: 0.5, from: 3.5, to: 27.5 } as const;
/** Seconds before a sailing at which the steerer's round begins. */
const ROUND = -60;

export interface CanalMoment {
  /** Which of the day's sailings this is about, and the seconds since it: from -60. */
  sailing: number;
  seconds: number;
  hour: number;
}
export function canalMoment(worldHour: number, out: CanalMoment): CanalMoment {
  const hour = Number.isFinite(worldHour) ? ((worldHour % 24) + 24) % 24 : 12;
  let sailing = 0;
  CANAL_SAILINGS.forEach((at, i) => {
    if ((hour - at) * SECONDS_PER_HOUR >= ROUND) sailing = i;
  });
  out.hour = hour;
  out.sailing = sailing;
  out.seconds = (hour - CANAL_SAILINGS[sailing]) * SECONDS_PER_HOUR;
  return out;
}

// ---- The cranes and the trays ------------------------------------------------------

/** Where a tray stands in the hold, along the boat. */
export const HOLD_DROP = 0.6;
/** A hand crane: its pillar, how far its jib reaches, and the height of the jib's head. */
export const CRANE = { x: -151.2, reach: CANAL_BERTH.x + 151.2, head: 2.55, crank: 1.1 } as const;
export const CRANES = [
  { z: CANAL_BERTH.z + HOLD_DROP, coping: CANAL_LEVELS.lowCoping },
  { z: CANAL_LANDING.z + HOLD_DROP, coping: CANAL_LEVELS.highCoping },
] as const;
/** The ground behind the banks, where the trays wait on their bearers. */
const GROUND = -0.012;
/** A loaded tray, its bearers, and the ring its slings meet in, above its foot. */
export const TRAY = { count: 4, high: 0.86, ring: 1.42 } as const;
/** The jib's heading: 0 out over the boat, turning by way of the south. */
export const SPOT = [Math.PI + 0.5, Math.PI - 0.5] as const;
const PARKED = Math.PI / 2;

interface Berth {
  spot: number;
  layer: number;
}
/**
 * Each tray's place at the wharf and at the landing: top ones go first. The nearer stack
 * is taken first and built last, so no tray swings through the other one.
 */
const AT_WHARF: readonly Berth[] = [
  { spot: 1, layer: 1 },
  { spot: 1, layer: 0 },
  { spot: 0, layer: 1 },
  { spot: 0, layer: 0 },
];
const AT_LANDING: readonly Berth[] = [
  { spot: 0, layer: 0 },
  { spot: 0, layer: 1 },
  { spot: 1, layer: 0 },
  { spot: 1, layer: 1 },
];

export interface CraneState {
  heading: number;
  /** The hook, metres above the coping the crane stands on. */
  hook: number;
  /** Turns of the crank so far. */
  turns: number;
  /** The tray on the hook, or -1. */
  tray: number;
}
export interface TrayState {
  /** On the ground at one end, on the hook, or in the boat. */
  on: 'wharf' | 'hook' | 'boat' | 'landing';
  x: number;
  y: number;
  z: number;
  yaw: number;
}
export interface CanalCargo {
  cranes: [CraneState, CraneState];
  trays: TrayState[];
}
export const createCanalCargo = (): CanalCargo => ({
  cranes: [0, 1].map(() => ({ heading: PARKED, hook: 2, turns: 0, tray: -1 })) as [
    CraneState,
    CraneState,
  ],
  trays: Array.from({ length: TRAY.count }, () => ({ on: 'wharf', x: 0, y: 0, z: 0, yaw: 0 })),
});

const spotFoot = (berth: Berth, crane: number) =>
  GROUND + berth.layer * TRAY.high - CRANES[crane].coping;
/** The hold's floor above the coping, with the boat on her water. */
const holdFoot = (crane: number) =>
  (crane ? CANAL_LEVELS.high : CANAL_LEVELS.low) - 0.05 - 0.11 - CRANES[crane].coping;
const CARRY = 1.85;

/** One lift, `u` 0 to 1: take the tray up, swing it round, set it down, let it go. */
function lift(
  u: number,
  from: { heading: number; foot: number },
  to: { heading: number; foot: number },
  tray: number,
  out: CraneState
) {
  const part = (a: number, b: number) => smooth((u - a) / (b - a));
  const down = part(0, 0.09);
  const up = part(0.12, 0.34);
  const round = part(0.3, 0.68);
  const lower = part(0.63, 0.9);
  const away = part(0.93, 1);
  out.heading = from.heading + (to.heading - from.heading) * round;
  const hung = from.foot + TRAY.ring;
  const set = to.foot + TRAY.ring;
  out.hook =
    u < 0.3
      ? 2 + (hung - 2) * down + (CARRY - hung) * up
      : u < 0.63
        ? CARRY + (hung - CARRY) * (1 - up)
        : CARRY + (set - CARRY) * lower + (2 - set) * away;
  out.turns = 1.5 * down + 7 * up + 6 * lower + 1.5 * away;
  out.tray = u > 0.1 && u < 0.92 ? tray : -1;
}

const _moment: CanalMoment = { sailing: 0, seconds: 0, hour: 0 };

/** Both cranes and all four trays at a world hour. The boat's own trays are in her frame. */
export function sampleCanalCargo(worldHour: number, out: CanalCargo): CanalCargo {
  const { sailing, seconds } = canalMoment(worldHour, _moment);
  const [wharf, landing] = out.cranes;
  const alongside = leg('landing');
  for (const crane of out.cranes) {
    crane.heading = PARKED;
    crane.hook = 2;
    crane.turns = 0;
    crane.tray = -1;
  }
  const boat = (crane: number) => ({ heading: 0, foot: holdFoot(crane) });
  const spot = (berth: Berth, crane: number) => ({
    heading: SPOT[berth.spot],
    foot: spotFoot(berth, crane),
  });
  if (seconds < 0) {
    const start = spot(AT_WHARF[sailing], 0);
    if (seconds < LOAD.from)
      wharf.heading = PARKED + (start.heading - PARKED) * smooth((seconds - LOAD.from + 7) / 6);
    else if (seconds < LOAD.to)
      lift((seconds - LOAD.from) / (LOAD.to - LOAD.from), start, boat(0), sailing, wharf);
    else wharf.heading = PARKED * smooth((seconds - LOAD.to) / (LOAD.back - LOAD.to));
  }
  const ashore = seconds - alongside;
  if (ashore > UNLOAD.swing && ashore < 40) {
    const end = spot(AT_LANDING[sailing], 1);
    if (ashore < UNLOAD.from)
      landing.heading =
        PARKED * (1 - smooth((ashore - UNLOAD.swing) / (UNLOAD.from - UNLOAD.swing)));
    else if (ashore < UNLOAD.to)
      lift((ashore - UNLOAD.from) / (UNLOAD.to - UNLOAD.from), boat(1), end, sailing, landing);
    else landing.heading = end.heading + (PARKED - end.heading) * smooth((ashore - UNLOAD.to) / 8);
  }
  out.trays.forEach((tray, i) => {
    const loaded = seconds >= LOAD.from + 0.92 * (LOAD.to - LOAD.from);
    const landed = ashore >= UNLOAD.from + 0.92 * (UNLOAD.to - UNLOAD.from);
    const done = i < sailing || (i === sailing && landed);
    if (i === sailing && !done && loaded && landing.tray < 0) {
      tray.on = 'boat';
      tray.x = 0;
      tray.y = -0.11;
      tray.z = HOLD_DROP;
      tray.yaw = 0;
      return;
    }
    const hung = wharf.tray === i || landing.tray === i;
    const crane = hung ? (wharf.tray === i ? 0 : 1) : done ? 1 : 0;
    const berth = done ? AT_LANDING[i] : AT_WHARF[i];
    const state = out.cranes[crane];
    const heading = hung ? state.heading : SPOT[berth.spot];
    const foot = hung ? state.hook - TRAY.ring : spotFoot(berth, crane);
    tray.on = hung ? 'hook' : done ? 'landing' : 'wharf';
    tray.x = CRANE.x + CRANE.reach * Math.cos(heading);
    tray.y = CRANES[crane].coping + foot;
    tray.z = CRANES[crane].z + CRANE.reach * Math.sin(heading);
    tray.yaw = -heading;
  });
  return out;
}

// ---- The people ----------------------------------------------------------------------

export type CanalHand = 'steerer' | 'west' | 'east';
export const CANAL_HANDS: readonly CanalHand[] = ['steerer', 'west', 'east'];
export type CrewAct = 'stand' | 'push' | 'draw' | 'wind' | 'crane' | 'steer';
export interface CrewPose {
  present: boolean;
  /** Aboard: the place is in the boat's own frame, and there are no steps. */
  aboard: boolean;
  walk: WalkState;
  walking: boolean;
  act: CrewAct;
  /** How far the hands are in it, 0 to 1. */
  grip: number;
  /** Which pair of gates, for a beam or a paddle: 0 lower, 1 upper. */
  gate: 0 | 1;
  /** The crank's angle, radians. */
  crank: number;
}
export const createCrewPose = (): CrewPose => ({
  present: false,
  aboard: false,
  walk: createWalkState(),
  walking: false,
  act: 'stand',
  grip: 0,
  gate: 0,
  crank: 0,
});

type Point = readonly [x: number, z: number, y?: number];
type Side = -1 | 1;
/** Where along a beam the hands are, from its heel, and how far off it the pusher walks. */
export const BEAM_HOLD = { along: 2.4, off: 0.47 } as const;
const heelAt = (side: Side, gate: number) =>
  [CANAL_X + side * CANAL_GATES.heelX, CANAL_GATES.heels[gate]] as const;

/** Beside the beam, on the side it is pushed from, with the leaf `open`. */
export function besideBeam(side: Side, gate: 0 | 1, open: number) {
  const angle = lockLeafAngle(open);
  const [x, z] = heelAt(side, gate);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return {
    x: x + side * (BEAM_HOLD.along * cos + BEAM_HOLD.off * sin),
    z: z - BEAM_HOLD.along * sin + BEAM_HOLD.off * cos,
    yaw: Math.atan2(-side * sin, -cos),
  };
}
/** On the shut gate's own board, facing the paddle gear. */
function onBoard(side: Side, gate: 0 | 1) {
  const angle = lockLeafAngle(0);
  const [x, z] = heelAt(side, gate);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return {
    x: x - side * (1.225 * cos + 0.6 * sin),
    z: z + 1.225 * sin - 0.6 * cos,
    yaw: Math.atan2(side * sin, cos),
  };
}
/** On the coping beside the gear of the leaf that is folded back. */
const besideGear = (side: Side, gate: 0 | 1) => ({
  x: CANAL_X + side * (CANAL_GATES.heelX + 0.2 + 0.82),
  z: CANAL_GATES.heels[gate] + 1.28,
  yaw: Math.atan2(-side, 0),
});

interface Trip {
  from: number;
  to: number;
  plan: WalkPlan;
  /** Walked backward: the plan's seconds run the other way. */
  back?: boolean;
  /** Seconds of the plan at a second of the round, where they do not simply run. */
  at?: (seconds: number) => number;
}
const STYLE: Record<CanalHand, WalkStyle> = {
  steerer: { ...WALK_STYLES.roll, lead: 1 },
  west: { ...WALK_STYLES.stroll, lead: 1 },
  east: { ...WALK_STYLES.amble, lead: -1 },
};

const ways = (points: readonly Point[], from: number, to: number): WayPoint[] => {
  const at = [0];
  for (let i = 1; i < points.length; i++)
    at.push(
      at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    );
  const long = at[at.length - 1] || 1;
  return points.map(([x, z, y = SIDE_Y], i) => ({
    x,
    y,
    z,
    at: from + ((to - from) * at[i]) / long,
  }));
};

/** A walk that begins and ends, turns and all, between two seconds of the round. */
function trip(
  who: CanalHand,
  points: readonly Point[],
  [fromYaw, toYaw]: readonly [number, number],
  from: number,
  to: number
): Trip {
  const make = (a: number, b: number) =>
    new WalkPlan({
      points: ways(points, a, b),
      from: { yaw: fromYaw },
      to: { yaw: toYaw },
      style: STYLE[who],
    });
  const first = make(from, to);
  const plan = make(from + first.early, to - first.late);
  return { from, to, plan };
}

/** Round with the beam: `open` seconds from and to, or the same way back. */
function swing(
  who: CanalHand,
  side: Side,
  gate: 0 | 1,
  from: number,
  to: number,
  back: boolean
): Trip {
  const steps = 16;
  const points = Array.from({ length: steps + 1 }, (_, i): WayPoint => {
    const share = i / steps;
    const { x, z } = besideBeam(side, gate, share);
    return { x, y: SIDE_Y, z, at: 10 * whenOpen(share) };
  });
  const plan = new WalkPlan({
    points,
    from: { yaw: besideBeam(side, gate, 0).yaw },
    to: { yaw: besideBeam(side, gate, 1).yaw },
    style: STYLE[who],
  });
  const seconds = (s: number) => plan.early + 10 * clamp((s - from) / (to - from));
  return {
    from,
    to,
    plan,
    back,
    at: (s) => (back ? plan.early + 10 - 10 * clamp((s - from) / (to - from)) : seconds(s)),
  };
}

interface Task {
  act: CrewAct;
  gate: 0 | 1;
  from: number;
  to: number;
  /** Turns of a crank over the task, against the paddle's own easing. */
  turns?: number;
}
interface Round {
  trips: Trip[];
  tasks: Task[];
}

function lockRound(who: 'west' | 'east'): Round {
  const side: Side = who === 'west' ? -1 : 1;
  const X = (across: number) => CANAL_X + side * across;
  // The two are never quite in step.
  const late = who === 'west' ? 0 : 0.7;
  const [low, high] = CANAL_GATES.heels;
  const { up, fill, empty, down } = CANAL_PADDLES;
  const place = (p: { x: number; z: number }, y: number = SIDE_Y): Point => [p.x, p.z, y];
  /** Off the board, round the beam's tail to where it is pushed from. */
  const round = (gate: 0 | 1): Point[] => {
    const z = CANAL_GATES.heels[gate];
    return [
      place(onBoard(side, gate), BOARD_Y),
      [X(2.11), z - 0.32, BOARD_Y],
      [X(2.95), z - 0.75],
      [X(4.6), z - 1.3],
      [X(5.55), z - 1.72],
      [X(6.12), z - 1.2],
      [X(6.08), z - 0.42],
      place(besideBeam(side, gate, 0)),
    ];
  };
  const shut = (gate: 0 | 1) => besideBeam(side, gate, 0);
  const wide = (gate: 0 | 1) => besideBeam(side, gate, 1);
  const gear = (gate: 0 | 1) => besideGear(side, gate);
  const board = (gate: 0 | 1) => onBoard(side, gate);
  const walk = (
    points: readonly Point[],
    yaws: readonly [number, number],
    from: number,
    to: number
  ) => trip(who, points, yaws, from, to);
  const toGear = (gate: 0 | 1): Point[] => [
    place(wide(gate)),
    [X(3.24), CANAL_GATES.heels[gate] - 0.6],
    place(gear(gate)),
  ];
  const trips: Trip[] = [
    swing(who, side, 0, leg('to-lock') + 1, leg('to-lock') + 12, false),
    swing(who, side, 0, leg('shut-lower'), leg('shut-lower') + 9.5, true),
    // Up the lockside to the paddles of the upper pair.
    walk(
      [
        place(shut(0)),
        [X(3.95), low + 1.5],
        [X(3.95), high - 3],
        [X(2.95), high - 0.75],
        [X(2.11), high - 0.32, BOARD_Y],
        place(board(1), BOARD_Y),
      ],
      [shut(0).yaw, board(1).yaw],
      leg('shut-lower') + 9.7,
      leg('fill') + fill - 0.5
    ),
    walk(
      round(1),
      [board(1).yaw, shut(1).yaw],
      leg('open-upper') - 13 + late,
      leg('open-upper') - 2.5 + late
    ),
    swing(who, side, 1, leg('open-upper') + 0.5, leg('open-upper') + 10.5, false),
    walk(toGear(1), [wide(1).yaw, gear(1).yaw], leg('open-upper') + 10.8, leg('open-upper') + 15.2),
  ];
  const clear = leg('open-upper') + down[1] + 0.8;
  if (who === 'west') {
    const crane: Point = [CRANE.x, CRANES[1].z - 0.98];
    const bank: Point[] = [
      [X(3.9), high + 3.4],
      [X(5), high + 6],
      [X(5.8), high + 9],
      [X(5.72), 86],
      [X(5.8), 90],
    ];
    trips.push(
      walk([place(gear(1)), ...bank, crane], [gear(1).yaw, 0], clear, leg('landing') + 1.5),
      walk(
        [crane, ...[...bank].reverse(), [X(3.24), high - 0.6], place(wide(1))],
        [0, wide(1).yaw],
        leg('landing') + UNLOAD.to + 0.5,
        leg('landing') + UNLOAD.to + 28
      )
    );
  } else
    trips.push(
      walk(
        [...toGear(1)].reverse(),
        [gear(1).yaw, wide(1).yaw],
        leg('back-to-lock') - 8,
        leg('back-to-lock') - 2
      )
    );
  trips.push(
    swing(who, side, 1, leg('shut-upper'), leg('shut-upper') + 9.5, true),
    // Round the upper beam, down the lockside, round the lower one and out on its board.
    walk(
      [
        ...[...round(1)].reverse().slice(0, 4),
        [X(3.95), high - 3.3],
        [X(3.95), low + 2.6],
        [X(5.1), low + 1.05],
        ...[...round(0)].reverse().slice(1),
      ],
      [shut(1).yaw, board(0).yaw],
      leg('shut-upper') + 9.7,
      leg('empty') + empty - 0.4
    ),
    walk(
      round(0),
      [board(0).yaw, shut(0).yaw],
      leg('open-lower') - 13 + late,
      leg('open-lower') - 2.5 + late
    ),
    swing(who, side, 0, leg('open-lower') + 0.5, leg('open-lower') + 10.5, false),
    walk(toGear(0), [wide(0).yaw, gear(0).yaw], leg('open-lower') + 10.8, leg('open-lower') + 15.2),
    walk(
      [...toGear(0)].reverse(),
      [gear(0).yaw, wide(0).yaw],
      leg('turn-below') - 8 + late,
      leg('turn-below') - 1 + late
    ),
    swing(who, side, 0, leg('turn-below') + 3, leg('turn-below') + 14, true)
  );
  const paddle = (gate: 0 | 1, from: number, to: number, turns: number): Task => ({
    act: 'wind',
    gate,
    from,
    to,
    turns,
  });
  const beam = (act: 'push' | 'draw', gate: 0 | 1, from: number, to: number): Task => ({
    act,
    gate,
    from,
    to,
  });
  const tasks: Task[] = [
    beam('push', 0, leg('to-lock') + 1, leg('to-lock') + 12),
    beam('draw', 0, leg('shut-lower'), leg('shut-lower') + 9.5),
    paddle(1, leg('fill') + fill, leg('fill') + fill + up, 3),
    beam('push', 1, leg('open-upper') + 0.5, leg('open-upper') + 10.5),
    paddle(1, leg('open-upper') + down[0], leg('open-upper') + down[1], -2.5),
    beam('draw', 1, leg('shut-upper'), leg('shut-upper') + 9.5),
    paddle(0, leg('empty') + empty, leg('empty') + empty + up, 3),
    beam('push', 0, leg('open-lower') + 0.5, leg('open-lower') + 10.5),
    paddle(0, leg('open-lower') + down[0], leg('open-lower') + down[1], -2.5),
    beam('draw', 0, leg('turn-below') + 3, leg('turn-below') + 14),
  ];
  if (who === 'west')
    tasks.push({
      act: 'crane',
      gate: 1,
      from: leg('landing') + UNLOAD.from,
      to: leg('landing') + UNLOAD.to,
    });
  return { trips, tasks };
}

/** Where the steerer stands, in the boat's frame. */
export const STEERER_STAND = { x: 0.32, y: canalBoatDeck(-5.05) + 0.004, z: -5.05 } as const;

function steererRound(): Round {
  const boat = { x: CANAL_BERTH.x, y: CANAL_LEVELS.low - 0.05, z: CANAL_BERTH.z };
  const deck = boat.y + STEERER_STAND.y;
  const stand: Point = [boat.x + STEERER_STAND.x, boat.z + STEERER_STAND.z, deck];
  const crane: Point = [CRANE.x, CRANES[0].z - 0.98, CANAL_LEVELS.lowCoping];
  const over: Point[] = [
    stand,
    [boat.x - 0.35, boat.z - 5.08, deck],
    [boat.x - 0.86, boat.z - 5.02, deck],
    [CRANE.x + 0.42, boat.z - 4.9, CANAL_LEVELS.lowCoping],
    [CRANE.x + 0.26, boat.z - 2.4, CANAL_LEVELS.lowCoping],
    crane,
  ];
  return {
    trips: [
      trip('steerer', over, [0, 0], -58.5, LOAD.from - 0.5),
      trip('steerer', [...over].reverse(), [0, 0], LOAD.to + 0.6, -8),
    ],
    tasks: [{ act: 'crane', gate: 0, from: LOAD.from, to: LOAD.to }],
  };
}

let rounds: Record<CanalHand, Round> | null = null;
/** Worked out when somebody first asks; never with the switch off. */
export function canalRounds(): Record<CanalHand, Round> {
  rounds ??= {
    steerer: steererRound(),
    west: lockRound('west'),
    east: lockRound('east'),
  };
  return rounds;
}

/** One of the three at a world hour. */
export function sampleCanalCrew(who: CanalHand, worldHour: number, out: CrewPose): CrewPose {
  const { seconds, hour } = canalMoment(worldHour, _moment);
  const { trips, tasks } = canalRounds()[who];
  out.present = CANAL_BOAT_BUILT && hour >= CREW_HOURS[0] && hour < CREW_HOURS[1];
  let now = trips[0];
  for (const next of trips) if (seconds >= next.from) now = next;
  const second = now.at ? now.at(seconds) : seconds - now.from;
  now.plan.sample(second, out.walk);
  out.walking =
    seconds > now.from && seconds < now.to && out.walk.stepping && out.walk.speed > 0.01;
  out.act = 'stand';
  out.grip = 0;
  out.crank = 0;
  for (const task of tasks) {
    const into = Math.min((seconds - task.from + 0.7) / 0.7, (task.to + 0.7 - seconds) / 0.7);
    if (into <= 0) continue;
    out.act = task.act;
    out.gate = task.gate;
    out.grip = clamp(into) ** 2 * (3 - 2 * clamp(into));
    if (task.turns)
      out.crank = 2 * Math.PI * task.turns * smooth((seconds - task.from) / (task.to - task.from));
  }
  // Between her rounds at the wharf the steerer is aboard, a hand on the tiller.
  out.aboard = who === 'steerer' && (seconds < trips[0].from || seconds >= trips[1].to);
  if (out.aboard) {
    out.walk.x = STEERER_STAND.x;
    out.walk.y = STEERER_STAND.y;
    out.walk.z = STEERER_STAND.z;
    out.walk.yaw = 0;
    out.walking = false;
    out.act = 'steer';
    const sailing = Math.min((seconds + 6) / 3, (CANAL_VOYAGE_SECONDS + 1 - seconds) / 3);
    out.grip = clamp(sailing);
  }
  return out;
}
