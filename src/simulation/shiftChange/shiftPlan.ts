/**
 * A CHANGE OF SHIFT (art entry C9): who comes, who goes, and by which way.
 *
 * Three times a day, when the mill's bell strikes for a new shift, one crew of
 * five walks in at the front gate from Riverside station while another goes home,
 * and at R.M. 103 one operator hands the mill to the next. Everybody here is only
 * drawn: nobody is on the plant's roster, nothing waits for them and no figure
 * reads them, so they cannot change one.
 *
 * Every walk is planned whole (`footsteps.ts`) against seconds from the bell, so a
 * pause, a rewind and a jump to any minute show the same people in the same places.
 * They keep to ways that are walked already, on the left of anybody who comes the
 * other way, and none of them crosses a road.
 *
 * Working if `shiftPlan.test.ts` finds five in and five out at the gate within a
 * minute of the bell, every metre clear of walls, and nobody inside anybody else.
 */
import { WalkPlan, createWalkState, type WalkState, type WayPoint } from '../footsteps';
import { walkStyleOf } from '../walkStyles';
import { lineThrough, type Spot } from '../welcome/welcomeWay';

/** The hours the shifts change (`getShiftForHour`), when the bell in the tower strikes. */
export const CHANGES = [6, 14, 22] as const;
/** One hour of the plant's clock is this many seconds of anybody's walk. */
const SECONDS_IN_HOUR = 120;
/** Everybody of a change is drawn between these seconds of it, and nobody outside them. */
export const WINDOW = { from: -178, until: 300 } as const;

/** Seconds since the nearest change, less than nothing before it, and which one it is. */
export function changeNear(hour: number, out: { change: number; seconds: number }) {
  out.seconds = Infinity;
  for (let i = 0; i < CHANGES.length; i++) {
    const apart = ((((hour - CHANGES[i] + 12) % 24) + 24) % 24) - 12;
    if (Math.abs(apart * SECONDS_IN_HOUR) >= Math.abs(out.seconds)) continue;
    out.change = i;
    out.seconds = apart * SECONDS_IN_HOUR;
  }
  return out;
}

// ---------------------------------------------------------------------------
// The ways
// ---------------------------------------------------------------------------

/** The front gate, between the lamp and the post with the mill's badge. */
export const GATE = { x: 30.95, z: 85.2 } as const;
/** The bank that changes hands, and where its two operators stand on the mills' low pad. */
const PAD = 0.16;
export const HANDOVER = {
  going: [4.37, 31.95],
  coming: [3.66, 31.95],
  /** The middle of the bank's controls. */
  controls: { x: 4, y: 1.5, z: 30.95 },
} as const satisfies Record<string, unknown>;
const PAD_EDGE = 33.5;

/** In at the staff room's own door, and where each of a crew hangs up a coat. */
const STAFF_DOOR = { x: -16.53, z: -28.7 } as const;
const PEGS: readonly Spot[] = [
  [-16.3, -32.2],
  [-16.1, -33.4],
  [-16.4, -34.7],
  [-16, -32.8],
  [-16.3, -34],
  [-16.4, -31.6],
];
const roomTo = (place: number): Spot[] => [
  [STAFF_DOOR.x, -27.4],
  [STAFF_DOOR.x, -29.1],
  // Wide of whoever has tea in a wheelchair at the west side of the round table (D-058).
  [-16.42, -30.6],
  [-16.4, -31.3],
  PEGS[place],
];
const roomFrom = (place: number) => roomTo(place).reverse();
/** The marked walk along the east side and across to the staff room. */
const HALL_IN: readonly Spot[] = [
  [36.3, 44.2],
  [36.3, 20],
  // Wide of whoever sits at the last bay with a wheelchair.
  [37.6, 6],
  [37.6, -16.5],
  [36.95, -24.5],
  [-16.53, -24.5],
];
const HALL_OUT: readonly Spot[] = [
  [-16.53, -23.6],
  [37.85, -23.6],
  [37.85, 44.4],
];
/** Keeping left. The doorway leaves a body a hand's breadth either side: straight through it. */
const YARD_IN: readonly Spot[] = [
  [30.44, 88.1],
  [30.44, 82],
  [36.5, 75.9],
  [36.4, 54],
  [37, 52.7],
  [37, 47.6],
];
const YARD_OUT: readonly Spot[] = [
  [37, 47.6],
  [37, 52.7],
  [37.5, 54.8],
  [37.5, 76.3],
  [31.32, 82.42],
];
/** Riverside station's booking hall, down its ramp and along outside the mill's front fence. */
const FROM_STATION: readonly Spot[] = [
  [140.25, 61.2],
  [140.25, 88.15],
  [98.4, 88.15],
  [33.6, 88.15],
];
const TO_STATION: readonly Spot[] = [
  [31.32, 87.1],
  [34, 87.1],
  [98.4, 87.1],
  [139.4, 87.1],
  [139.45, 61.2],
];
/** Up the brick path to the coach stop. */
const TO_COACH: readonly Spot[] = [
  [31.3, 90.6],
  [33.85, 96.2],
  [34, 134.2],
];
/** The two who take the first coach wait on its paving, clear of whoever gets off. */
const STOP_SPOTS: readonly { at: Spot; look: Spot }[] = [
  { at: [31.55, 136.75], look: [32.9, 135.9] },
  { at: [32.55, 136.35], look: [30.9, 137.6] },
];
/** The coach's door as it stands, and how far in each of the two stands for the ride. */
export const COACH_DOOR = { x: 26.8, z: 137.6 } as const;
export const COACH_BAYS = [1.45, 0.64] as const;
/** On the coach's own clock (`sampleCommunityBus`): after the last to get off is clear. */
export const BOARDS_AT = [1.33, 1.385] as const;

/** Between the lockers and the mills by the west side, clear of the forklift's drop. */
const TO_MILL: readonly Spot[] = [
  ...roomFrom(5),
  [-16.53, -24.6],
  [-24.6, -23.4],
  [-26.2, -19.2],
  [-37, -19.2],
  [-37, 34.45],
  [1.6, 34.45],
  [3.2, 32.9],
];

/** Moves a line sideways, to a person's own left, less near a doorway or the coach stop. */
function aside(points: readonly Spot[], by: number): Spot[] {
  return points.map(([x, z], i) => {
    const [ax, az] = points[Math.max(0, i - 1)];
    const [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    const long = Math.hypot(bx - ax, bz - az) || 1;
    const narrow = Math.min(
      Math.abs(z - 50) - 1.5,
      Math.hypot(x - STAFF_DOOR.x, z - STAFF_DOOR.z) - 3.5,
      Math.hypot(x - GATE.x, z - GATE.z) - 1.2,
      Math.hypot(x - STOP_SPOTS[0].at[0], z - STOP_SPOTS[0].at[1]) - 1.2
    );
    const room = Math.max(0, Math.min(1, narrow / 2.5));
    const own = by * room;
    return [x + ((bz - az) / long) * own, z - ((bx - ax) / long) * own];
  });
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export type Ground = (x: number, z: number) => number;
/** What somebody who stands is about, for their hands. */
export type Doing = 'none' | 'talk' | 'wait' | 'give' | 'take' | 'mind';

interface Leg {
  readonly plan: WalkPlan;
  readonly start: number;
  /** What they do once they stand at its end. */
  readonly then: Doing;
}

export interface Now {
  readonly state: WalkState;
  doing: Doing;
  /** Seconds since they stopped; less than nothing while they walk. */
  stood: number;
  /** Seconds until they set off again. */
  rest: number;
}
export const createNow = (): Now => ({
  state: createWalkState(),
  doing: 'none',
  stood: -1,
  rest: Infinity,
});

/** One person's way through a change, from their first second to their last. */
export class Journey {
  constructor(private readonly legs: readonly Leg[]) {}
  get from() {
    return this.legs[0].start;
  }
  get until() {
    const last = this.legs[this.legs.length - 1];
    return last.start + last.plan.seconds;
  }
  /** The second at which they come nearest to a depth of the way, on their first leg past it. */
  crosses(z: number, x: number, reach = 2): number | null {
    for (const { plan, start } of this.legs) {
      const state = createWalkState();
      let side: number | null = null;
      for (let t = 0; t <= plan.seconds; t += 0.1) {
        plan.sample(t, state);
        const now = Math.sign(state.z - z);
        if (side !== null && now !== side && Math.abs(state.x - x) < reach) return start + t;
        side = now;
      }
    }
    return null;
  }
  /** Where they are. Before the first second and after the last they stand at that end. */
  sample(second: number, out: Now): Now {
    const { legs } = this;
    let i = legs.length - 1;
    while (i > 0 && legs[i].start > second) i--;
    const { plan, start, then } = legs[i];
    const t = second - start;
    plan.sample(t, out.state);
    out.stood = t - plan.seconds;
    out.doing = out.stood >= 0 ? then : 'none';
    out.rest = i + 1 < legs.length ? legs[i + 1].start - second : Infinity;
    return out;
  }
}

interface WalkWish {
  readonly line: readonly Spot[];
  readonly pace: number;
  readonly style: string;
  readonly ground: Ground;
  /** Turned this way when they set off, and once they have stopped; null keeps the way's. */
  readonly from?: number | null;
  readonly to?: number | null;
  readonly then?: Doing;
  /** Walk on from nowhere, or off to nowhere: no start, or no stop, is drawn. */
  readonly on?: boolean;
  readonly off?: boolean;
}
const planOf = ({ line, pace, style, ground, from = null, to = null, on, off }: WalkWish) => {
  const points: WayPoint[] = [];
  let at = 0;
  line.forEach(([x, z], i) => {
    if (i) at += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]) / pace;
    points.push({ x, y: ground(x, z), z, at });
  });
  return new WalkPlan({
    points,
    from: { yaw: from, through: on },
    to: { yaw: to, through: off },
    style: walkStyleOf(style),
    free: true,
  });
};
/** The second of a plan at which so many metres are behind them. */
function secondAt(plan: WalkPlan, metres: number): number {
  let [low, high] = [0, plan.seconds];
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (plan.metresAt(middle) < metres) low = middle;
    else high = middle;
  }
  return high;
}
/** Metres along a line to where it goes through the gate. */
function metresToGate(line: readonly Spot[]): number {
  let whole = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const long = Math.hypot(bx - ax, bz - az);
    if ((az - GATE.z) * (bz - GATE.z) <= 0 && Math.abs(ax - GATE.x) < 2 && az !== bz)
      return whole + (long * (GATE.z - az)) / (bz - az);
    whole += long;
  }
  return whole;
}
const yawTo = ([ax, az]: Spot, [bx, bz]: Spot) => Math.atan2(bx - ax, bz - az);

/** Who walks when: the second of the change at which they go through the gate. */
interface Slot {
  readonly gate: number;
  readonly pace: number;
  /** Metres to their own left of the common line: friends walk half beside each other. */
  readonly aside: number;
}
const COMING: readonly Slot[] = [
  { gate: -29.5, pace: 1.26, aside: 0.3 },
  { gate: -28.7, pace: 1.26, aside: -0.06 },
  { gate: -19.5, pace: 1.29, aside: 0.08 },
  { gate: -5.6, pace: 1.3, aside: 0 },
  { gate: -8.4, pace: 1.3, aside: 0.12 },
];
const GOING: readonly Slot[] = [
  { gate: -16.9, pace: 1.25, aside: 0.3 },
  { gate: -16.1, pace: 1.25, aside: -0.16 },
  { gate: -13.8, pace: 1.27, aside: 0 },
  { gate: 10.5, pace: 1.27, aside: 0.12 },
  { gate: 18, pace: 1.24, aside: 0.02 },
];
/** Those two old friends stop outside the gate, beside the path, and pass the time of day. */
export const TALK = {
  coming: 3,
  going: 2,
  seconds: 10.3,
  at: { coming: [29.2, 89.1] as Spot, going: [30.1, 89.75] as Spot },
} as const;

export type Part = 'coming' | 'going' | 'takes' | 'hands';
export interface Walker {
  /** Which of the three crews, and which of its people: a look. */
  readonly crew: number;
  readonly place: number;
  readonly part: Part;
  readonly key: string;
  /** Waits for the coach, in this bay of it. */
  readonly bay?: number;
}
/** Everybody of a change: five who come, five who go, and the two at the mill. */
export function peopleOf(change: number): Walker[] {
  const next = change;
  const last = (change + 2) % 3;
  const out: Walker[] = [];
  const add = (crew: number, place: number, part: Part, bay?: number) =>
    out.push({ crew, place, part, bay, key: `${change}-${part}-${place}` });
  add(last, 5, 'hands');
  for (let i = 0; i < GOING.length; i++)
    add(last, i, 'going', change === 0 && i < 2 ? i : undefined);
  add(next, 5, 'takes');
  for (let i = 0; i < COMING.length; i++) add(next, i, 'coming');
  return out;
}

/** The bell strikes as the clipboard changes hands. */
export const HANDS_OVER = {
  /** Seconds of the change at which the next operator has come up. */
  meets: -13,
  /** The clipboard leaves one hand for the other. */
  passes: 0,
  leaves: 13,
} as const;

export function journeyOf(who: Walker, ground: Ground): Journey {
  const style = `shift-${who.crew}-${who.place}`;
  const floor: Ground = (x, z) =>
    z < PAD_EDGE && z > 27 && x > -30 && x < 23
      ? PAD
      : z < 48 && z > -36 && x < 40
        ? 0
        : ground(x, z);

  if (who.part === 'takes') {
    const line = lineThrough([...TO_MILL, HANDOVER.coming]).points;
    const plan = planOf({
      line,
      pace: 1.3,
      style,
      ground: floor,
      to: yawTo(HANDOVER.coming, [HANDOVER.going[0], HANDOVER.going[1] - 0.45]),
      on: true,
    });
    const { coming: at, going: other, controls } = HANDOVER;
    const turn = planOf({
      line: [at, at],
      pace: 1,
      style,
      ground: floor,
      from: yawTo(at, [other[0], other[1] - 0.45]),
      to: yawTo(at, [controls.x, controls.z]),
    });
    return new Journey([
      { plan, start: HANDS_OVER.meets - plan.seconds, then: 'take' },
      { plan: turn, start: HANDS_OVER.leaves + 1.5, then: 'mind' },
    ]);
  }
  if (who.part === 'hands') {
    const at = HANDOVER.going;
    const there = yawTo(at, [HANDOVER.controls.x, HANDOVER.controls.z]);
    const meets = yawTo(at, [HANDOVER.coming[0], HANDOVER.coming[1] - 0.45]);
    const stand = (from: number, to: number) =>
      planOf({ line: [at, at], pace: 1, style, ground: floor, from, to });
    const back: Spot[] = [at, [4.9, 32.9], [3.2, 34.9], ...TO_MILL.slice(0, -2).reverse()];
    back[2] = [3.2, 34.95];
    back[3] = [-37.5, 34.95];
    back[4] = [-37.5, -18.7];
    return new Journey([
      { plan: stand(there, there), start: WINDOW.from, then: 'mind' },
      { plan: stand(there, meets), start: HANDS_OVER.meets - 3.4, then: 'give' },
      {
        plan: planOf({
          line: lineThrough(back).points,
          pace: 1.24,
          style,
          ground: floor,
          from: meets,
          off: true,
        }),
        start: HANDS_OVER.leaves,
        then: 'none',
      },
    ]);
  }

  const coming = who.part === 'coming';
  const { gate, pace, aside: own } = (coming ? COMING : GOING)[who.place];
  const talks = who.place === (coming ? TALK.coming : TALK.going);
  const { at: spots } = TALK;
  const through = (corners: readonly Spot[]) => aside(lineThrough(corners).points, own);
  const common = { pace, style, ground: floor };

  if (coming) {
    if (!talks) {
      const line = through([...FROM_STATION, ...YARD_IN, ...HALL_IN, ...roomTo(who.place)]);
      const plan = planOf({ ...common, line, on: true, off: true });
      return new Journey([
        { plan, start: gate - secondAt(plan, metresToGate(line)), then: 'none' },
      ]);
    }
    const on = through([
      spots.coming,
      [30.44, 86.9],
      ...YARD_IN.slice(1),
      ...HALL_IN,
      ...roomTo(who.place),
    ]);
    const face = yawTo(spots.coming, spots.going);
    const second = planOf({ ...common, line: on, from: face, off: true });
    const leaves = gate + TALK.seconds - secondAt(second, metresToGate(on));
    const up = planOf({
      ...common,
      line: through([...FROM_STATION.slice(0, -1), [32, 88.3], spots.coming]),
      on: true,
      to: face,
    });
    return new Journey([
      { plan: up, start: gate - 1 - up.seconds, then: 'talk' },
      { plan: second, start: leaves, then: 'none' },
    ]);
  }

  const inside = [...roomFrom(who.place), ...HALL_OUT, ...YARD_OUT];
  if (who.bay !== undefined) {
    const { at, look } = STOP_SPOTS[who.bay];
    const line = through([...inside, ...TO_COACH, at]);
    const plan = planOf({ ...common, line, on: true, to: yawTo(at, look) });
    return new Journey([{ plan, start: gate - secondAt(plan, metresToGate(line)), then: 'wait' }]);
  }
  if (!talks) {
    const line = through([...inside, ...TO_STATION]);
    const plan = planOf({ ...common, line, on: true, off: true });
    return new Journey([{ plan, start: gate - secondAt(plan, metresToGate(line)), then: 'none' }]);
  }
  const face = yawTo(spots.going, spots.coming);
  const out = through([...inside, [31.3, 88], spots.going]);
  const first = planOf({ ...common, line: out, on: true, to: face });
  const start = gate - secondAt(first, metresToGate(out));
  const home = planOf({
    ...common,
    line: through([spots.going, [31.9, 88.4], ...TO_STATION.slice(1)]),
    from: face,
    off: true,
  });
  return new Journey([
    { plan: first, start, then: 'talk' },
    // The one who is late for work goes first.
    { plan: home, start: COMING[TALK.coming].gate + TALK.seconds - 1.2, then: 'none' },
  ]);
}

/** From where one of the two waits, in at the coach's door, to their place in it. */
export function boarding(who: Walker, ground: Ground): WalkPlan {
  const bay = who.bay ?? 0;
  const { at, look } = STOP_SPOTS[bay];
  return planOf({
    line: lineThrough([
      at,
      [30.4, 137.35],
      [28.2, COACH_DOOR.z],
      [COACH_DOOR.x - COACH_BAYS[bay], COACH_DOOR.z],
    ]).points,
    pace: 1.2,
    style: `shift-${who.crew}-${who.place}`,
    ground: (x, z) => (x < 27.6 ? -0.018 : ground(x, z)),
    from: yawTo(at, look),
  });
}

/** Whoever is out at a change now, for the doors that open for them. Written by the bodies. */
export const crewNow = {
  count: 0,
  x: new Float32Array(16),
  z: new Float32Array(16),
};
