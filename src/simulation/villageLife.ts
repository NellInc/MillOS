/**
 * PEOPLE ABOUT (endLife): neighbours who are out in the village and at the station by day,
 * besides those with a routine of their own (`communityLife.ts`, `marketDay.ts`).
 *
 * They are only drawn. Nobody here is on a roster: no figure, lorry or save can read them.
 * Everybody is an adult, nobody has a name, and nothing is said of them. Whoever walks does
 * it on the plans the residents have (`footsteps.ts`), as a function of the hour, over and
 * over in a whole or half hour, so where two ways cross they stay apart for ever.
 *
 * Working if `villageLife.switchedOn.test.ts` finds nobody in a wall, in somebody else's way or within
 * reach of the bicycle, at any second of the day.
 */
import { VILLAGE_X } from '../constants/marketLayout';
import { artOn } from '../runtime/artSwitches';
import {
  createCommunityPose,
  sampleCommunityPerson,
  WALK_HOURS_PER_METRE,
  type CommunityPerson,
  type CommunityPose,
  type CommunityStop,
} from './communityLife';

/** What somebody does who stands: `oneHand.ts` and the fair have the hands for it. */
export type Doing = 'tells' | 'listens' | 'points' | 'folded' | 'clasped' | 'waves' | 'hips';
type Spot = readonly [x: number, z: number];

export interface Neighbour {
  readonly id: string;
  /** Which of the hand-drawn looks (`rareDays/guests.ts`), and a bag, if they carry one. */
  readonly look: number;
  readonly bag?: { readonly cut: 'satchel' | 'rucksack'; readonly dye: string };
  readonly cap?: string;
  /** Other cloth than that look has: a shirt, and the jacket of whoever is on duty. */
  readonly shirt?: string;
  readonly jacket?: string;
  /** World metres, by the soles of the boots, and the way they face. A walker starts here. */
  readonly at: Spot;
  readonly y?: number;
  readonly yaw: number;
  readonly seated?: boolean;
  readonly doing?: Doing;
  /** What somebody who sits has in their hands, or where these lie: in the lap, if not said. */
  readonly reads?: 'newspaper' | 'book';
  readonly sits?: 'lap' | 'knees' | 'folded';
  /** Which side their neighbour is on, for a word now and then. */
  readonly beside?: -1 | 0 | 1;
  /** The hours of the day they are out. */
  readonly hours: readonly [from: number, until: number];
  readonly walk?: CommunityPerson;
}

const WEST = -Math.PI / 2;
const EAST = Math.PI / 2;
const NORTH = Math.PI;
const SOUTH = 0;
const v = (x: number, z: number): Spot => [VILLAGE_X + x, z];
const towards = (from: Spot, to: Spot) => Math.atan2(to[0] - from[0], to[1] - from[1]);

/** Somebody's way: where they stop, for how long (seconds), and what lies between. */
interface Halt {
  readonly at: Spot;
  readonly yaw: number;
  /** Seconds here; the first halt takes what is left of the round instead. */
  readonly stays?: number;
  readonly way?: readonly Spot[];
}
/** One round of `hours`, over and over: 120 standard seconds to the hour. */
function round(id: string, hours: number, halts: readonly Halt[], y = 0): CommunityPerson {
  const stops: CommunityStop[] = [];
  let walked = 0;
  let stood = 0;
  halts.forEach(({ at, yaw, stays = 0, way: said }, i) => {
    // Home again by the way they came.
    const way = said ?? (halts.length === 2 ? [...(halts[1 - i].way ?? [])].reverse() : []);
    const next = halts[(i + 1) % halts.length].at;
    const path = [at, ...way, next];
    for (let k = 1; k < path.length; k++)
      walked += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
    stood += stays / 120;
    const stop = ([x, z]: Spot, rotation: number, dwell: number, walks: boolean) =>
      stops.push({
        position: [x, y, z],
        rotation,
        hours: dwell,
        task: 'Out and about',
        activity: walks ? 'walking' : 'idle',
        seated: false,
      });
    stop(at, yaw, stays / 120, false);
    way.forEach((spot) => stop(spot, 0, 0, true));
  });
  const left = hours - walked * WALK_HOURS_PER_METRE - stood;
  if (!(left > 5 / 120)) throw new Error(`${id}: ${(left * 120).toFixed(0)} s left at the start`);
  stops[0].hours += left;
  return { id, role: 'Resident', district: 'village', phase: 0, stops };
}
function walker(
  id: string,
  look: number,
  hours: Neighbour['hours'],
  every: number,
  halts: readonly Halt[],
  more: Partial<Neighbour> = {}
): Neighbour {
  const { at, yaw } = halts[0];
  return { id, look, at, yaw, hours, walk: round(id, every, halts, more.y), ...more };
}
/** Two who stand and talk, facing each other. */
function talkers(
  id: string,
  looks: readonly [number, number],
  a: Spot,
  b: Spot,
  hours: Neighbour['hours'],
  more: Partial<Neighbour> = {}
): Neighbour[] {
  return [
    { id: `${id}-a`, look: looks[0], at: a, yaw: towards(a, b), doing: 'tells', hours, ...more },
    { id: `${id}-b`, look: looks[1], at: b, yaw: towards(b, a), doing: 'listens', hours, ...more },
  ];
}

const BENCH_TURNED = artOn('endStreet');
const POND: Spot = v(20, 25);
/** By the pond's wall, looking over it. */
function byPond(id: string, look: number, turn: number, more: Partial<Neighbour>): Neighbour {
  const at: Spot = [POND[0] + 5.75 * Math.sin(turn), POND[1] + 5.75 * Math.cos(turn)];
  return { id, look, at, yaw: towards(at, POND), hours: [9, 18.5], ...more };
}

export const VILLAGE_NEIGHBOURS: readonly Neighbour[] = [
  // --- The quay and the pond ------------------------------------------------------
  ...talkers('about-quay', [9, 2], v(30.4, 15.4), v(31.25, 14.9), [8.5, 19.2]),
  byPond('about-pond-one', 4, 2.62, { doing: 'points', beside: 1 }),
  byPond('about-pond-two', 11, 2.42, {
    shirt: '#e6ddc8',
    doing: 'clasped',
    beside: -1,
    hours: [9.5, 18],
  }),
  byPond('about-pond-three', 7, -2.25, { doing: 'folded', hours: [10, 17.2] }),
  {
    id: 'about-map',
    look: 12,
    at: v(35.0, 17.8),
    yaw: EAST,
    doing: 'hips',
    hours: [10, 16.5],
    bag: { cut: 'rucksack', dye: '#4c6a58' },
  },
  // On the bench there, watching the boats.
  ...([19.55, 20.45] as const).map((z, i) => ({
    id: `about-boats-${i ? 'b' : 'a'}`,
    look: i ? 5 : 0,
    shirt: i ? '#e9e2cf' : '#d98f8a',
    at: v(33.05, z),
    y: 0.03,
    yaw: EAST,
    seated: true,
    sits: i ? ('knees' as const) : ('lap' as const),
    hours: [10, 18.8] as const,
  })),
  ...talkers('about-gate', [12, 7], v(22.4, 13.1), v(23.3, 13.4), [9.4, 18.2], {
    shirt: '#f0ead8',
  }),
  // --- The square and the shops ---------------------------------------------------
  ...talkers('about-fronts', [10, 1], v(9.1, -5.9), v(8.3, -5.3), [9, 18.4], { shirt: '#e8dcc0' }),
  ...talkers('about-north', [2, 11], v(1.6, -9.9), v(2.4, -9.4), [10.2, 17], { shirt: '#dfe3e0' }),
  // Behind the shops, over the beds.
  {
    id: 'about-beds',
    look: 6,
    shirt: '#f2dfae',
    at: v(26.4, -2.2),
    yaw: WEST,
    doing: 'hips',
    hours: [9.2, 17.6],
  },
  {
    id: 'about-butcher',
    look: 8,
    at: v(15.75, -7.7),
    yaw: EAST,
    doing: 'clasped',
    hours: [9, 17.4],
    bag: { cut: 'satchel', dye: '#8a5a3a' },
  },
  {
    id: 'about-harvest-next',
    look: 10,
    // A step behind whoever is served, and beside them as the street sees it.
    at: v(9.9, 2.6),
    yaw: towards([9.9, 2.6], [8.84, 1.96]),
    doing: 'clasped',
    hours: [10, 16.5],
  },
  {
    id: 'about-harvest-last',
    look: 5,
    // Clear of the flour by the counter and of the flowers.
    at: v(9.42, 4.0),
    yaw: towards([9.42, 4.0], [8.84, 1.96]),
    doing: 'folded',
    hours: [10.4, 16],
  },
  {
    id: 'about-hardware',
    look: 1,
    at: v(-15.9, -4.2),
    yaw: WEST,
    doing: 'clasped',
    hours: [9.5, 17.2],
  },
  {
    id: 'about-provisions',
    look: 6,
    at: v(-16.1, 27.7),
    yaw: WEST,
    doing: 'folded',
    hours: [8.4, 17.8],
  },
  ...talkers('about-kerb', [13, 0], v(-16.45, 23.5), v(-15.8, 24.25), [9, 18.6]),
  // --- Seats ----------------------------------------------------------------------
  {
    id: 'about-hall-seat',
    look: 7,
    at: v(-0.5, 31.5),
    y: 0.04,
    yaw: NORTH,
    seated: true,
    reads: 'newspaper',
    hours: [10, 18],
  },
  {
    id: 'about-inn-one',
    look: 3,
    at: v(-18.1, -16.9),
    yaw: EAST,
    seated: true,
    hours: [11.5, 22.6],
  },
  {
    id: 'about-inn-two',
    look: 6,
    at: v(-18.7, -19.6),
    y: 0.08,
    yaw: EAST,
    seated: true,
    sits: 'folded',
    hours: [11.8, 21.6],
  },
  {
    id: 'about-inn-three',
    look: 13,
    at: v(-18.7, -18.85),
    y: 0.08,
    yaw: EAST,
    seated: true,
    hours: [11.8, 21.6],
  },
  // --- The church -----------------------------------------------------------------
  {
    id: 'about-grave',
    look: 0,
    at: v(8.8, -43.6),
    yaw: WEST,
    doing: 'clasped',
    hours: [10.5, 16.8],
  },
  walker('about-church-a', 9, [9, 18.4], 0.5, [
    { at: v(-0.42, -31.4), yaw: 2.8 },
    { at: v(-0.42, -13), yaw: 0.3, stays: 10 },
  ]),
  walker('about-church-b', 4, [9, 18.4], 0.5, [
    { at: v(0.42, -31.4), yaw: -2.8 },
    { at: v(0.42, -13), yaw: -0.3, stays: 10 },
  ]),
  // --- The streets ----------------------------------------------------------------
  walker(
    'about-street-shopper',
    6,
    [8, 19],
    0.5,
    [
      { at: v(14.4, -23.5), yaw: WEST, way: [v(14.4, -12)] },
      { at: v(15.6, -9.4), yaw: EAST, stays: 9 },
    ],
    { shirt: '#a9c0cf', bag: { cut: 'satchel', dye: '#3f4f6b' } }
  ),
  // To and fro before the shops.
  walker(
    'about-lane',
    0,
    [8.3, 18.8],
    0.5,
    [
      { at: v(14.3, 8.6), yaw: WEST },
      { at: v(14.3, -7), yaw: WEST, stays: 8 },
    ],
    { shirt: '#f1ddb0', bag: { cut: 'satchel', dye: '#7a4b34' } }
  ),
  // Side by side, as wide as the pavement is.
  walker('about-street-two-a', 11, [8.6, 20.4], 0.75, [
    { at: v(14.6, -41.5), yaw: WEST },
    { at: v(14.6, -52.6), yaw: WEST, stays: 6 },
    { at: v(14.6, -27), yaw: WEST, stays: 6 },
  ]),
  walker('about-street-two-b', 10, [8.6, 20.4], 0.75, [
    { at: v(13.88, -41.5), yaw: 1.2 },
    { at: v(13.88, -52.6), yaw: WEST, stays: 6 },
    { at: v(13.88, -27), yaw: WEST, stays: 6 },
  ]),
  // What is on at the church, inside its gate.
  {
    id: 'about-notices',
    look: 9,
    at: v(-4.6, -30.55),
    yaw: NORTH,
    doing: 'clasped',
    hours: [9.8, 17],
  },
  // On the bench outside the churchyard wall, six metres up the street from the lychgate
  // (`churchyardMoves.ts`): it looks at the windows, and with endStreet at the street.
  {
    id: 'about-church-seat',
    look: 8,
    at: v(BENCH_TURNED ? 10.1 : 10.65, -46.02),
    y: BENCH_TURNED ? 0 : 0.03,
    yaw: BENCH_TURNED ? EAST : WEST,
    seated: true,
    reads: 'book',
    hours: [9.4, 17.8],
  },
  walker(
    'about-west',
    5,
    // After the courier has been to the doors here.
    [10.9, 21],
    1,
    [
      { at: v(-13.95, 20.5), yaw: EAST },
      { at: v(-14.5, -10.6), yaw: EAST, stays: 10 },
    ],
    { bag: { cut: 'rucksack', dye: '#7b4a2f' } }
  ),

  // Along the houses at the south end, once the courier has gone by.
  walker('about-south', 12, [10.9, 19.6], 1, [
    { at: v(-14.5, 58), yaw: EAST },
    { at: v(-14.5, 35.6), yaw: EAST, stays: 8 },
  ]),
  ...talkers('about-lawn', [3, 4], v(-3.2, 39.6), v(-2.4, 40.3), [10.6, 17.9], {
    shirt: '#ede6d3',
  }),
  // --- The towpath ----------------------------------------------------------------
  walker('about-towpath', 3, [7, 20.5], 1.5, [
    { at: v(34.6, 8), yaw: EAST },
    { at: v(34.6, -57), yaw: EAST, stays: 9 },
  ]),
  walker(
    'about-water',
    13,
    [8.4, 19],
    1,
    [
      { at: v(35.6, 5.5), yaw: EAST },
      { at: v(35.6, -30), yaw: EAST, stays: 12 },
    ],
    { shirt: '#ece7da' }
  ),
  walker('about-passage', 12, [8, 19.5], 1, [
    { at: v(33.6, 11.7), yaw: EAST, way: [v(14.4, 11.7)] },
    { at: v(14.4, 18.4), yaw: EAST, stays: 7 },
  ]),
];

/** Riverside station's own platforms: their height above the world's ground. */
const PLATFORM = 1.375;
const p1 = (
  id: string,
  look: number,
  at: Spot,
  yaw: number,
  more: Partial<Neighbour>
): Neighbour => ({
  id,
  look,
  at,
  y: PLATFORM,
  yaw,
  hours: [6.6, 21],
  ...more,
});
export const STATION_NEIGHBOURS: readonly Neighbour[] = [
  p1('wait-bench-one', 8, [149.78, 53.35], EAST, {
    seated: true,
    reads: 'book',
    hours: [6.8, 22.6],
  }),
  p1('wait-bench-two', 5, [149.78, 64.6], EAST, {
    seated: true,
    reads: 'newspaper',
    hours: [7, 19],
  }),
  p1('wait-bench-three', 2, [149.78, 65.45], EAST, {
    seated: true,
    sits: 'folded',
    hours: [7, 19],
  }),
  p1('wait-porter', 13, [150.2, 58.57], SOUTH, {
    doing: 'clasped',
    cap: '#27392f',
    jacket: '#3b5546',
  }),
  p1('wait-edge-one', 4, [152.15, 57.2], EAST, {
    doing: 'folded',
    beside: -1,
    bag: { cut: 'rucksack', dye: '#a8482e' },
  }),
  p1('wait-edge-two', 9, [152.15, 58.05], EAST, { doing: 'clasped', beside: 1 }),
  p1('wait-times', 0, [150.4, 51.8], WEST, { doing: 'clasped', hours: [8, 18.5] }),
  p1('wait-guard', 1, [152.2, 69.2], NORTH, {
    doing: 'hips',
    cap: '#1f2f4d',
    jacket: '#263a5e',
    shirt: '#e4e2d8',
    hours: [6, 22.5],
  }),
  walker(
    'wait-walker',
    11,
    [6.5, 22],
    0.5,
    [
      { at: [151.4, 66.6], yaw: EAST },
      { at: [151.4, 78], yaw: EAST, stays: 7 },
    ],
    { y: PLATFORM, bag: { cut: 'satchel', dye: '#5b3d2c' } }
  ),
];

export const outAt = ({ hours: [from, until] }: Neighbour, hour: number): boolean => {
  const h = ((hour % 24) + 24) % 24;
  return h >= from && h < until;
};

/** Where a walker is at this hour, counted from the first day. */
export const strollOf = (
  person: CommunityPerson,
  hour: number,
  out: CommunityPose = createCommunityPose()
): CommunityPose => sampleCommunityPerson(person, hour, out);
