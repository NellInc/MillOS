/**
 * A DAY AT THE MARKET (art entry C10): who sells, who buys, and when.
 *
 * Everybody's round is the same hour long, two minutes at standard pace, so a
 * customer is always at the counter when the seller is free and nobody meets
 * anybody in a gap. The hour is the timetable: `arrive` is the second of it at
 * which somebody reaches a place, and how long they stay is what is left once
 * the walk to the next place is taken off.
 *
 * Data and arithmetic only. The roster takes `marketRoster` while C10 is on.
 */
import { COMMUNITY_ANCHORS } from '../constants/communityLayout';
import { MARKET_STALLS, VILLAGE_X, stallOf, type StallId } from '../constants/marketLayout';
import { artOn } from '../runtime/artSwitches';
import type { CommunityPerson, CommunityStop } from './communityLife';
import { STANDARD_GAME_SPEED } from './pace';

/** Seconds of standard pace in the round everybody shares: one game hour. */
export const MARKET_ROUND = 3600 / STANDARD_GAME_SPEED;
const SECONDS_PER_METRE = 1 / 1.25;
type Spot = readonly [x: number, z: number];
type Place3 = readonly [x: number, y: number, z: number];

interface Place {
  readonly at: Spot;
  readonly yaw: number;
  /** Second of the round at which they reach it; less than nought is late in the round before. */
  readonly arrive: number;
  readonly task: string;
  /** Where the walk to the next place turns. */
  readonly way?: readonly Spot[];
  readonly seated?: boolean;
}

const WEST = -Math.PI / 2;
const EAST = Math.PI / 2;
const metres = (path: readonly Spot[]) =>
  path.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - path[i][0], z - path[i][1]), 0);
const world = ([x, z]: Spot): [number, number, number] => [VILLAGE_X + x, 0, z];

function round(
  id: string,
  role: 'Stallholder' | 'Resident',
  door: Spot,
  approach: readonly Spot[],
  /** The hour of their first round, and how many they make. */
  [first, rounds]: readonly [number, number],
  places: readonly Place[]
): CommunityPerson {
  const stops = places.flatMap((place, i): CommunityStop[] => {
    const last = i === places.length - 1;
    const next = places[last ? 0 : i + 1];
    const way = [place.at, ...(place.way ?? []), next.at];
    const stay =
      next.arrive +
      (last ? MARKET_ROUND : 0) -
      place.arrive -
      (places.length > 1 ? metres(way) * SECONDS_PER_METRE : 0);
    if (!(stay > 4)) throw new Error(`${id} has no time at stop ${i}`);
    return [
      {
        position: world(place.at),
        rotation: place.yaw,
        hours: stay / MARKET_ROUND,
        task: place.task,
        activity: place.seated ? 'break' : 'idle',
        seated: !!place.seated,
      },
      ...(place.way ?? []).map(
        (at): CommunityStop => ({
          position: world(at),
          rotation: 0,
          hours: 0,
          task: 'Walking through the market',
          activity: 'walking',
          seated: false,
        })
      ),
    ];
  });
  const out = (metres([door, ...approach, places[0].at]) * SECONDS_PER_METRE) / MARKET_ROUND;
  const open = first + places[0].arrive / MARKET_ROUND - out;
  return {
    id,
    role,
    district: 'village',
    phase: 0,
    stops,
    day: {
      open,
      // The last round ends with the first stop over again, then home.
      close: open + 2 * out + rounds + stops[0].hours + 1e-6,
      door: world(door),
      approach: approach.map(world),
    },
  };
}

const doorOf = ({ position }: { position: readonly number[] }): Spot => [
  position[0] - VILLAGE_X,
  position[2],
];
const SHOP = doorOf(COMMUNITY_ANCHORS.shopDoor);
const BAKERY = doorOf(COMMUNITY_ANCHORS.bakeryDoor);
const FROM_SHOP: readonly Spot[] = [
  [-16.6, 30.4],
  [-14.2, 26.5],
  [-12.2, 14.6],
];
const FROM_BAKERY: readonly Spot[] = [
  [16.3, 2.2],
  [13, 1.2],
];

const SERVING = 'Serving at the market stall';
const SETTING_OUT = 'Setting out the market stall';
const seller = (id: StallId) => stallOf(id).seller;
const buyer = (id: StallId) => stallOf(id).customer;

/** Where the two pairs stop to talk. */
const BY_THE_CART: readonly [Spot, Spot] = [
  [3.95, 0.62],
  [3.05, 0.2],
];
const BY_THE_WELL: readonly [Spot, Spot] = [
  [-2.72, -0.08],
  [-3.56, 0.42],
];
const facing = (from: Spot, to: Spot) => Math.atan2(to[0] - from[0], to[1] - from[1]);
const TALKING = 'Talking with a neighbour';

/** Between the greengrocer's counter and the west pair's corner, clear of the crates. */
const PAST_THE_GREENS: readonly Spot[] = [
  [-4.75, 10.5],
  [-4.8, 9],
  [-5.55, 8.4],
  [-5.55, 4.6],
];

export const MARKET_PEOPLE: readonly CommunityPerson[] = [
  round(
    'market-greengrocer',
    'Stallholder',
    SHOP,
    [...FROM_SHOP, [-11, 11.4]],
    [8, 9],
    [
      { at: seller('greens'), yaw: EAST, arrive: 22, task: SERVING },
      { at: [seller('greens')[0], 9.25], yaw: EAST, arrive: 94, task: SETTING_OUT },
    ]
  ),
  round(
    'market-breadseller',
    'Stallholder',
    SHOP,
    [...FROM_SHOP, [-11.2, 11.6], [-11, 3.6]],
    [8, 8],
    [
      { at: seller('bread'), yaw: EAST, arrive: 92, task: SERVING },
      { at: [seller('bread')[0], 1.45], yaw: EAST, arrive: 188, task: SETTING_OUT },
    ]
  ),
  round(
    'market-harvest',
    'Stallholder',
    BAKERY,
    [...FROM_BAKERY, [11.2, 3.3], [10.3, 5.9], [6.95, 5.7], [6.95, 3.9]],
    [8, 8],
    [
      { at: seller('harvest'), yaw: EAST, arrive: 100, task: SERVING },
      { at: [seller('harvest')[0], 2.95], yaw: EAST, arrive: 194, task: SETTING_OUT },
    ]
  ),
  round(
    'market-shopper-west',
    'Resident',
    SHOP,
    [...FROM_SHOP, [-10.6, 12.6], [-10.4, 6], [-5.9, 5], [-4.9, 3.85]],
    [9, 7],
    [
      {
        at: buyer('bread'),
        yaw: WEST,
        arrive: -23,
        task: 'Buying bread at the market',
        way: [
          [-4.9, 3.85],
          [-5.55, 4.6],
          [-5.55, 8.4],
          [-4.8, 9],
          [-4.75, 10.5],
        ],
      },
      {
        at: buyer('greens'),
        yaw: WEST,
        arrive: 22,
        task: 'Buying vegetables at the market',
        way: [...PAST_THE_GREENS, [-4.4, 2]],
      },
      {
        at: BY_THE_WELL[0],
        yaw: facing(...BY_THE_WELL),
        arrive: 60,
        task: TALKING,
        way: [
          [-4.4, 1.6],
          [-4.9, 3.85],
        ],
      },
    ]
  ),
  round(
    'market-shopper-east',
    'Resident',
    BAKERY,
    [...FROM_BAKERY, [10.4, 1.6]],
    [9, 7],
    [
      {
        at: buyer('harvest'),
        yaw: WEST,
        arrive: -18,
        task: 'Buying from the harvest stall',
        way: [
          [10.1, 0.5],
          [8.7, -3],
          [4.5, -2.6],
          [-3.7, -1.5],
          [-4.7, 0.9],
          [-4.9, 3.85],
        ],
      },
      {
        at: buyer('bread'),
        yaw: WEST,
        arrive: 38,
        task: 'Buying bread at the market',
        way: [
          [-4.9, 3.85],
          [-4.6, 1.6],
        ],
      },
      {
        at: BY_THE_WELL[1],
        yaw: facing(BY_THE_WELL[1], BY_THE_WELL[0]),
        arrive: 72,
        task: TALKING,
        way: [
          [-3.4, -1.9],
          [4.5, -3.2],
          [8.9, -3.2],
          [10.2, 0.4],
        ],
      },
    ]
  ),
  round(
    'market-shopper-tall',
    'Resident',
    BAKERY,
    [...FROM_BAKERY, [9.4, -2.9], [5, -2.95]],
    [10, 6],
    [
      {
        at: BY_THE_CART[0],
        yaw: facing(...BY_THE_CART),
        arrive: -34,
        task: TALKING,
        way: [
          [4.9, -2.85],
          [8.8, -2.95],
          [10.1, 0.5],
        ],
      },
      {
        at: buyer('harvest'),
        yaw: WEST,
        arrive: 36,
        task: 'Buying from the harvest stall',
        way: [
          [10.1, 0.5],
          [8.8, -2.95],
          [4.9, -2.85],
        ],
      },
    ]
  ),
  round(
    'market-shopper-elder',
    'Resident',
    BAKERY,
    [...FROM_BAKERY, [9.4, -4.6], [3.2, -3.4]],
    [10, 6],
    [
      {
        at: BY_THE_CART[1],
        yaw: facing(BY_THE_CART[1], BY_THE_CART[0]),
        arrive: -16,
        task: TALKING,
        way: [
          [2.2, -1.1],
          [-1.5, -0.6],
          [-1.7, 2.6],
        ],
      },
      {
        at: [-2.3, 4.25],
        yaw: facing([-2.3, 4.25], [0, 6]),
        arrive: 38,
        task: 'Looking at the fountain',
        way: [
          [-3.95, 4.4],
          [-3.8, 8.3],
          [-3.95, 10],
          [-4.7, 10.98],
        ],
      },
      {
        at: buyer('greens'),
        yaw: WEST,
        arrive: 62,
        task: 'Buying vegetables at the market',
        way: [...PAST_THE_GREENS, [-4, 4], [-1.8, 3], [-1.6, -0.6], [2.2, -1.1]],
      },
    ]
  ),
  round(
    'market-shopper-bench',
    'Resident',
    BAKERY,
    [...FROM_BAKERY, [11.3, 3.5], [10.4, 5.9], [6.5, 5.5], [5.5, 3.6], [3.9, 3.8], [3.7, 5.7]],
    [11, 4],
    [
      {
        at: [4.53, 5.72],
        yaw: WEST,
        arrive: -28,
        task: 'A rest on the bench',
        seated: true,
        way: [
          [3.8, 4.4],
          [4.1, 3.8],
          [5.5, 3.6],
          [6.5, 5.4],
        ],
      },
      {
        at: [7.65, 5.75],
        yaw: 2.6,
        arrive: 70,
        task: 'Choosing flowers',
        way: [
          [6.5, 5.4],
          [5.5, 3.6],
          [4.1, 3.8],
          [3.8, 4.4],
        ],
      },
    ]
  ),
];

/** The one who sells from a wheelchair comes out of the town hall, by its ramp. */
function cheeseSeller(door: Place3, approach: readonly Place3[]): CommunityPerson {
  const spot = ([x, , z]: Place3): Spot => [x - VILLAGE_X, z];
  const person = round(
    'market-cheesemonger',
    'Stallholder',
    spot(door),
    [
      ...approach.map(spot),
      [10.4, 7.8],
      [10.2, 6.1],
      [5.6, 6.2],
      [5.55, 8.45],
      [4.4, 9.1],
      [4.4, 10.45],
    ],
    [8, 8],
    [{ at: seller('cheese'), yaw: EAST, arrive: 0, task: SERVING }]
  );
  const day = person.day!;
  return {
    ...person,
    // The square is flat; the landing and the ramp are not, so their heights come along.
    day: { ...day, door: [...door], approach: day.approach.map((at, i) => approach[i] ?? at) },
    mobility: 'wheelchair',
  };
}

/** What the valley's roster ends with: nobody until C10 is on. */
export const marketRoster = (
  hallDoor: Place3,
  hallRamp: readonly Place3[]
): readonly CommunityPerson[] =>
  artOn('C10') ? [cheeseSeller(hallDoor, hallRamp), ...MARKET_PEOPLE] : [];

/** Seconds a seller takes to draw the sheet off the goods, and over them again. */
export const COVERING = 6;
/**
 * How far the sheet is over a seller's goods at an hour: 0 while they trade, 1 from
 * when they leave until they are back.
 */
export function sheetOver(seller: CommunityPerson, hour: number): number {
  const { open, close } = seller.day!;
  const out = approachHours(seller);
  const span = close - open - 2 * out;
  const since = (((hour - open - out) % 24) + 24) % 24;
  if (since >= span) return 1;
  const ease = (hours: number) => {
    const s = Math.max(0, Math.min(1, (hours * MARKET_ROUND) / COVERING));
    return 1 - s * s * (3 - 2 * s);
  };
  return Math.max(ease(since), ease(span - since));
}

/** Who buys at which counter, and the second of the round they reach it. */
export interface Sale {
  readonly stall: StallId;
  readonly buyer: string;
  readonly from: number;
  readonly until: number;
}
export const MARKET_SALES: readonly Sale[] = MARKET_PEOPLE.flatMap((person) => {
  let at = 0;
  return person.stops.flatMap((stop, i) => {
    if (i === 0) at = ((person.day!.open + approachHours(person)) % 1) * MARKET_ROUND;
    const from = at;
    const next = person.stops[(i + 1) % person.stops.length];
    at +=
      stop.hours * MARKET_ROUND +
      Math.hypot(next.position[0] - stop.position[0], next.position[2] - stop.position[2]) *
        SECONDS_PER_METRE;
    const stall =
      person.role === 'Resident' &&
      MARKET_STALLS.find(
        ({ customer: [x, z] }) => world([x, z])[0] === stop.position[0] && z === stop.position[2]
      );
    return stall
      ? [
          {
            stall: stall.id,
            buyer: person.id,
            from: from % MARKET_ROUND,
            until: (from % MARKET_ROUND) + stop.hours * MARKET_ROUND,
          },
        ]
      : [];
  });
});

function approachHours({ day, stops }: CommunityPerson): number {
  const path = [day!.door, ...day!.approach, stops[0].position].map(([x, , z]): Spot => [x, z]);
  return (metres(path) * SECONDS_PER_METRE) / MARKET_ROUND;
}

/** Seconds into a sale at an hour of the day, or -1 when that counter has no such customer. */
export function saleSecond({ from, until }: Sale, hour: number): number {
  const now = (((hour % 1) + 1) % 1) * MARKET_ROUND;
  const into = (now - from + MARKET_ROUND) % MARKET_ROUND;
  return into < until - from ? into : -1;
}
