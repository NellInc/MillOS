import { layTrail, type Trail } from './millCatTrail';
import { MILL_CAT_WAYS, type CatWay } from './millCatWays';

/**
 * The mill cat's day, by the plant clock. It wakes at the gatehouse, is on the
 * bakery's doorstep for the first loaves, holds court on the well through the
 * morning, sleeps the afternoon in the west yard within reach of the tea bench,
 * and goes back to the gate for the evening. It never goes into the hall: flour
 * is food, and nobody sleeps on it.
 *
 * Everything here is a plain function of the hour, so the cat is where its day
 * says however the clock got there, and nothing about it is saved.
 */
export interface CatPlace {
  x: number;
  y: number;
  z: number;
  /** The way it faces: 0 along +Z, a quarter turn along +X. */
  heading: number;
}
export type CatMood = 'stand' | 'sit' | 'wash' | 'loaf' | 'stretch' | 'curl';
export type CatSpot = 'gatehouse' | 'bench' | 'bakery' | 'well' | 'yard';

/** Real seconds at the standard pace in one hour of the plant's day. */
export const SECONDS_PER_HOUR = 120;

/** Seconds to pass from one mood to the next. */
export const settleSeconds = (from: CatMood, to: CatMood) => {
  if (from === to) return 0;
  if (from === 'curl' || to === 'curl') return 3.2;
  return from === 'wash' || to === 'wash' ? 0.9 : 1.7;
};
/** Turning about on the spot: a few small steps. */
const TURN_SECONDS = 0.62;
const TURN_STEP = 0.62;
export const angleBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const turnSteps = (from: CatPlace, to: CatPlace) =>
  Math.max(1, Math.ceil(Math.abs(angleBetween(from.heading, to.heading)) / TURN_STEP));
/** A jump: gathered, sprung, stretched out in the air, and folded up again where it lands. */
export const LEAP = { gather: 0.75, aim: 0.6, push: 0.15, land: 0.65 } as const;
export const flightSeconds = (from: CatPlace, to: CatPlace) => (to.y > from.y ? 0.4 : 0.36);

export interface CatStay {
  kind: 'stay';
  at: CatSpot;
  place: CatPlace;
  /** What it takes up, and when. Before the first it is standing. */
  moods: readonly (readonly [hour: number, mood: CatMood])[];
}
export type CatAct = (
  | CatStay
  | { kind: 'turn'; from: CatPlace; to: CatPlace }
  | { kind: 'leap'; from: CatPlace; to: CatPlace }
  | { kind: 'trail'; trail: Trail }
) & { start: number; end: number };

const SPOTS: Record<CatSpot, CatPlace> = {
  /** By the visitors' door, where the light falls. */
  gatehouse: { x: -26.1, y: 0.16, z: 119.5, heading: 0.35 },
  /** The far end of the visitors' bench: two people can still sit down. */
  bench: { x: -29.45, y: 0.471, z: 120.05, heading: 1.35 },
  /** By the wall between the baker's door and the next one: in nobody's way. */
  bakery: { x: -172.87, y: 0.13, z: 2.4, heading: -1.6 },
  /** The seat the sitting cat always had (D-004). */
  well: { x: -200, y: 0.777, z: -4.3, heading: 2.5 },
  yard: { x: -42.5, y: 0.14, z: -16.8, heading: 0.55 },
};
export const CAT_SPOTS: Readonly<Record<CatSpot, Readonly<CatPlace>>> = SPOTS;

type Stage = {
  at: CatSpot;
  /** Which way it lies down there, if not the way the place faces. */
  heading?: number;
  /** The hour it sets off again, counted on from the day it began in. */
  leave: number;
  moods: readonly (readonly [number, CatMood])[];
  /** How it goes on from there. */
  then: readonly ({ leap: CatPlace; from?: Partial<CatPlace> } | { way: CatWay })[];
};
/** The day runs from one leaving of the bench to the next, so night has no seam at midnight. */
const DAWN = 4.9;
const facing = (from: CatPlace, to: CatPlace) => Math.atan2(to.x - from.x, to.z - from.z);
const spring = (from: Omit<CatPlace, 'heading'>, to: Omit<CatPlace, 'heading'>) => {
  const heading = Math.atan2(to.x - from.x, to.z - from.z);
  return { from: { ...from, heading }, leap: { ...to, heading } };
};
const DAY: readonly Stage[] = [
  {
    at: 'bakery',
    leave: 8.75,
    moods: [
      [0, 'sit'],
      [7.2, 'wash'],
      [7.45, 'sit'],
      [7.9, 'loaf'],
      [8.55, 'sit'],
    ],
    then: [{ way: MILL_CAT_WAYS.bakeryToWell }, { leap: { ...SPOTS.well, heading: 2.5 } }],
  },
  {
    at: 'well',
    leave: 11.05,
    moods: [
      [0, 'sit'],
      [10.5, 'wash'],
      [10.85, 'sit'],
    ],
    then: [],
  },
  {
    // Lying down it is longer than the kerb is wide, so it lies along it.
    at: 'well',
    heading: 1.75,
    leave: 11.7,
    moods: [[0, 'loaf']],
    then: [],
  },
  {
    at: 'well',
    leave: 12.8,
    moods: [
      [0, 'sit'],
      [12.25, 'wash'],
      [12.5, 'sit'],
    ],
    then: [
      spring({ x: -200.05, y: 0.777, z: -4.2 }, { x: -200.05, y: 0.14, z: -3.3 }),
      { way: MILL_CAT_WAYS.wellToYard },
    ],
  },
  {
    at: 'yard',
    leave: 15,
    moods: [
      [0, 'sit'],
      [14.35, 'wash'],
      [14.6, 'loaf'],
    ],
    then: [],
  },
  {
    // It turns about before it lies down, and curls up with its face to whoever comes by.
    at: 'yard',
    heading: 2.83,
    leave: 17.35,
    moods: [
      [0, 'curl'],
      [17.05, 'stretch'],
      [17.09, 'sit'],
      [17.12, 'wash'],
    ],
    then: [{ way: MILL_CAT_WAYS.yardToGatehouse }],
  },
  {
    at: 'gatehouse',
    leave: 20.6,
    moods: [
      [0, 'sit'],
      [19, 'wash'],
      [19.35, 'sit'],
      [19.8, 'loaf'],
    ],
    then: [
      { way: MILL_CAT_WAYS.doorToBench },
      spring({ x: -29.35, y: 0.1, z: 120.78 }, { x: -29.35, y: 0.471, z: 120.05 }),
    ],
  },
  {
    at: 'bench',
    leave: 21.7,
    moods: [[0, 'loaf']],
    then: [],
  },
  {
    at: 'bench',
    heading: -2.59,
    leave: 28.6,
    moods: [[0, 'curl']],
    then: [],
  },
  {
    at: 'bench',
    leave: 24 + DAWN,
    moods: [
      [0, 'stretch'],
      [28.66, 'sit'],
      [28.7, 'wash'],
    ],
    then: [
      spring({ x: -29.35, y: 0.471, z: 120.05 }, { x: -29.35, y: 0.1, z: 120.85 }),
      { way: MILL_CAT_WAYS.gatehouseToBakery },
    ],
  },
];

const endOf = (trail: Trail): CatPlace => {
  const { line, floor } = trail;
  const n = line.length;
  return {
    x: line[n - 2],
    y: floor[floor.length - 1][1],
    z: line[n - 1],
    heading: Math.atan2(line[n - 2] - line[n - 6], line[n - 1] - line[n - 5]),
  };
};
const startOf = (trail: Trail): CatPlace => ({
  x: trail.line[0],
  y: trail.floor[0][1],
  z: trail.line[1],
  heading: Math.atan2(trail.line[4] - trail.line[0], trail.line[5] - trail.line[1]),
});

function planDay(): CatAct[] {
  const acts: CatAct[] = [];
  const last = DAY[DAY.length - 1];
  let hour = DAWN;
  let here: CatPlace = SPOTS[last.at];
  const push = (act: CatAct) => {
    acts.push(act);
    hour = act.end;
  };
  /** Turn, and shuffle over, until it stands where the next thing begins. */
  const face = (to: CatPlace) => {
    const away = Math.hypot(to.x - here.x, to.z - here.z);
    if (away < 0.004 && Math.abs(angleBetween(here.heading, to.heading)) < 0.03) return;
    const seconds = turnSteps(here, to) * TURN_SECONDS;
    push({ kind: 'turn', from: here, to, start: hour, end: hour + seconds / SECONDS_PER_HOUR });
    here = to;
  };
  const go = (then: Stage['then']) => {
    for (const next of then) {
      if ('way' in next) {
        const trail = layTrail(next.way.points, next.way.floor);
        face(startOf(trail));
        push({ kind: 'trail', trail, start: hour, end: hour + trail.seconds / SECONDS_PER_HOUR });
        here = endOf(trail);
        continue;
      }
      const heading = facing(here, next.leap);
      face({ ...here, heading, ...next.from });
      const to = { ...next.leap, heading: here.heading };
      const seconds = LEAP.gather + LEAP.aim + LEAP.push + flightSeconds(here, to) + LEAP.land;
      push({ kind: 'leap', from: here, to, start: hour, end: hour + seconds / SECONDS_PER_HOUR });
      here = to;
    }
  };
  go(last.then);
  for (const stage of DAY) {
    const spot = SPOTS[stage.at];
    const place = { ...spot, heading: stage.heading ?? spot.heading };
    face(place);
    const start = hour;
    const moods = stage.moods.map(([at, mood]) => [Math.max(at, start), mood] as const);
    const before = moods[moods.length - 1][1];
    // On its feet again by the time it leaves.
    const up = stage.leave - (settleSeconds(before, 'stand') + 0.4) / SECONDS_PER_HOUR;
    push({
      kind: 'stay',
      at: stage.at,
      place,
      moods: [...moods, [up, 'stand']],
      start,
      end: stage.leave,
    });
    here = place;
    if (stage !== last) go(stage.then);
  }
  return acts;
}

let day: readonly CatAct[] | null = null;
/** The whole round, worked out the first time it is wanted. */
export const millCatDay = (): readonly CatAct[] => (day ??= planDay());

/** An hour of any day, as this round counts it: from dawn to the next dawn. */
export const roundHour = (worldHour: number) => {
  const h = (((worldHour - DAWN) % 24) + 24) % 24;
  return DAWN + (Number.isFinite(h) ? h : 7);
};
export function actAt(worldHour: number): CatAct {
  const hour = roundHour(worldHour);
  const acts = millCatDay();
  let lo = 0;
  let hi = acts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (acts[mid].start <= hour) lo = mid;
    else hi = mid - 1;
  }
  return acts[lo];
}
/**
 * The nearest hour at which the cat is settled somewhere: what is shown when
 * motion is reduced, so it is seen in its places and never on the way.
 */
export function stillHour(worldHour: number): number {
  const hour = roundHour(worldHour);
  const act = actAt(worldHour);
  const acts = millCatDay();
  const stay =
    act.kind === 'stay'
      ? act
      : (acts
          .slice(0, acts.indexOf(act))
          .reverse()
          .find((a) => a.kind === 'stay') ?? acts[acts.length - 1]);
  if (stay.kind !== 'stay') return hour;
  const at = act === stay ? hour : stay.moods[stay.moods.length - 1][0] - 0.001;
  // Washing is all movement and a stretch is on the way to something: it sits.
  const now = stay.moods.reduce((found, m) => (m[0] <= at ? m : found), stay.moods[0]);
  if (now[1] === 'loaf' || now[1] === 'curl') return at;
  const sitting = stay.moods.find((m) => ['sit', 'loaf', 'curl'].includes(m[1]));
  return sitting ? sitting[0] + 0.03 : at;
}
