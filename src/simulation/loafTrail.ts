/**
 * FOLLOW A LOAF (art entry C13): what happens in the square once the bakers'
 * order has really left the mill.
 *
 * One delivery is one story, told in seconds of standard pace from the moment
 * the flour comes through the passage: a carrier sets four sacks down by the
 * bakery's door, somebody from the bakery carries them in, two trays come out,
 * and four neighbours each go home with a loaf, one of them to the pub and one
 * to the tea rooms. Every place, person and thing is a function of that second,
 * and the second is a function of the order and the hour (D-122): a pause holds
 * it, and a replay shows it again.
 *
 * It only shows. It reads a fulfilled order (`hasCommunityBakerySupply`), makes
 * no flour, no bread and no money, and without that order nothing here begins.
 * No three.js: `components/loaf/` draws it.
 */
import {
  BAKER_STAND,
  BREAD_COUNTER,
  CUSTOMER_STAND,
  PUB_TABLE,
  SACK_PILE,
  TEA_TABLE,
  TRAYS,
} from '../constants/loafPlaces';
import type { CustomerOrder } from '../stores/operationsCampaignStore';
import { hasCommunityBakerySupply, STANDARD_HOURS_PER_REAL_SECOND } from './communityLife';
import { atDoorway, DOORS_OPEN, DOORWAYS, setGuest } from './doorways';
import { createWalkState, WalkPlan } from './footsteps';
import type { PoseSteps } from './routeWalking';
import { WALK_STYLES, walkStyleOf, type WalkStyle } from './walkStyles';

/* ------------------------------------------------------------- the delivery */

/** Hours from the mill's gate to the bakery's door. */
const TRAVEL = 0.2;
/** The bakery takes flour in between these hours of the day. */
const TAKES_IN = { from: 7.45, until: 16.2 } as const;
/** Nobody is served after this. */
const LAST_SALE = 17.85;
/** Hours before the next load may come: the last one's bread has been sold by then. */
const APART = 4;
/** The order's bread is gone a day after it left, as on the counter without C13; never before the day it came is out. */
const DAY_MINUTES = 1440;

function takenIn(hour: number) {
  const day = Math.floor(hour / 24);
  const time = hour - day * 24;
  if (time < TAKES_IN.from) return day * 24 + TAKES_IN.from;
  return time <= TAKES_IN.until ? hour : (day + 1) * 24 + TAKES_IN.from;
}

/** Asked about one order at a time, every frame. */
const one: CustomerOrder[] = [];

export interface Delivery {
  order: string | null;
  /** The world's hour, counted from day 0, at which the flour comes into the square. */
  arrival: number;
}

/**
 * The delivery the square is showing at `hour`: the newest that has come, or the
 * next to come. The campaign counts in its own minutes; they are laid on the
 * world's clock from now backwards.
 */
export function deliveryAt(
  orders: readonly CustomerOrder[],
  elapsedMinutes: number,
  hour: number,
  out: Delivery
): Delivery {
  out.order = null;
  out.arrival = Infinity;
  let last = -Infinity;
  let from = -Infinity;
  for (;;) {
    // The next to have been completed; seldom more than one or two in a day.
    let next: CustomerOrder | undefined;
    let left = Infinity;
    for (const order of orders) {
      const at = order.completedAtMinute;
      if (at === null || at <= last || at >= left) continue;
      if (elapsedMinutes < at) continue;
      if (elapsedMinutes - at >= DAY_MINUTES) {
        // A load that had to wait for the morning is still sold through that whole day.
        const came = takenIn(hour - (elapsedMinutes - at) / 60 + TRAVEL);
        if (Math.floor(hour / 24) > Math.floor(came / 24)) continue;
      }
      one[0] = order;
      if (!hasCommunityBakerySupply(one, at)) continue;
      next = order;
      left = at;
    }
    if (!next) return out;
    last = left;
    from = takenIn(Math.max(hour - (elapsedMinutes - left) / 60 + TRAVEL, from));
    if (out.order === null || from <= hour) {
      out.order = next.id;
      out.arrival = from;
    }
    from += APART;
  }
}

/* --------------------------------------------------------------- the people */

type Spot = readonly [x: number, z: number, y?: number];

/** What somebody is doing. The hands (`components/loaf/loafHands.ts`) read it with the second. */
export type LoafDoing =
  | 'push'
  | 'set-down'
  | 'back'
  | 'wait'
  | 'walk'
  | 'lift'
  | 'bring'
  | 'put-by'
  | 'tray'
  | 'set-out'
  | 'buy'
  | 'home'
  | 'lay'
  | 'leave';

interface Act {
  readonly does: LoafDoing;
  /** Walks through these, and stands at the last... */
  readonly go?: readonly Spot[];
  /** ...facing this way; without it, as the way ended. */
  readonly face?: number;
  /** Or stays, this many seconds. */
  readonly stay?: number;
  /** Which sack, or which tray. */
  readonly item?: number;
  /** Slower than the rest of the way: something heavy. */
  readonly heavy?: boolean;
}
interface Beat {
  readonly does: LoafDoing;
  readonly item: number;
  readonly from: number;
  readonly until: number;
  readonly plan: WalkPlan;
  readonly walks: boolean;
}
export type LoafPersonId =
  | 'loaf-carrier'
  | 'loaf-hand'
  | 'loaf-garden'
  | 'loaf-gable'
  | 'loaf-pub'
  | 'loaf-tea';
export interface LoafPerson {
  readonly id: LoafPersonId;
  readonly from: number;
  readonly until: number;
  readonly beats: readonly Beat[];
  /** For somebody who buys: when they are at the counter, and which loaf is theirs. */
  readonly sale: number;
  readonly loaf: number;
}

const PACE = 1.25;
/** With 25 kg against the chest. */
const HEAVY = 0.92;
const LADEN = { step: 0.5, width: 0.115, sway: 0.03, tilt: 0.03, roll: 0.035, lean: -0.03 };
function script(
  id: LoafPersonId,
  start: Spot,
  begins: number,
  acts: readonly Act[],
  loaf = -1
): LoafPerson {
  const own = { 'loaf-carrier': WALK_STYLES.roll, 'loaf-hand': WALK_STYLES.hurry } as const;
  const style: WalkStyle = {
    ...(id in own ? own[id as keyof typeof own] : walkStyleOf(id)),
    lead: 1,
  };
  let at = start;
  let yaw: number | null = null;
  let t = begins;
  let plan: WalkPlan | undefined;
  let sale = NaN;
  const beats = acts.map(({ does, go, face, stay = 0, item = -1, heavy }): Beat => {
    const from = t;
    if (go) {
      let on = 0;
      let before = at;
      const points = [at, ...go].map((spot) => {
        on += Math.hypot(spot[0] - before[0], spot[1] - before[1]) / (heavy ? HEAVY : PACE);
        before = spot;
        return { x: spot[0], y: spot[2] ?? 0, z: spot[1], at: on };
      });
      plan = new WalkPlan({
        points,
        from: { yaw },
        to: { yaw: face ?? null },
        style: heavy ? { ...style, ...LADEN } : style,
        free: true,
      });
      at = go[go.length - 1];
      yaw = face ?? plan.sample(Infinity, createWalkState()).yaw;
      t += plan.seconds;
    } else t += stay;
    if (does === 'buy') sale = from;
    if (!plan) throw new Error(`${id} has nowhere to stand`);
    return { does, item, from, until: t, plan, walks: !!go };
  });
  return { id, from: begins, until: t, beats, sale, loaf };
}
/** The same person, so much later. */
const later = (person: LoafPerson, by: number): LoafPerson => ({
  ...person,
  from: person.from + by,
  until: person.until + by,
  sale: person.sale + by,
  beats: person.beats.map((beat) => ({ ...beat, from: beat.from + by, until: beat.until + by })),
});

/** Seconds at the counter, and of it when the loaf changes hands (`loafHands.ts` keeps to them). */
export const SALE = { seconds: 19, wraps: 4, wrapped: 8.4, given: 11.6, tucked: 14 } as const;
/** Seconds to put a loaf down on a table; it is down at `down`. */
export const LAY = { seconds: 3, down: 1.5 } as const;
/** Of lifting a sack, putting it by, and setting a tray on the counter. */
export const LIFT = { seconds: 3.4, takes: 1.2 } as const;
export const PUT_BY = { seconds: 1.8, down: 0.9 } as const;
export const SET_OUT = { seconds: 2.4, down: 1.3 } as const;
/** Setting the sacks down: the truck stands up, then slides out from under them. */
export const SET_DOWN = { seconds: 3.4, stood: 1.3, clear: 3 } as const;
/** From the last sack to the first tray, and between one customer and the next. */
const OVEN = 46;
const NEXT = 42;

/** How far ahead of the carrier the truck's axle is: on the way, and stood up at the wall. */
export const TRUCK_REACH = { push: 0.98, stood: 0.7, clear: 0.4 } as const;
/** From the axle to the middle of the sacks. */
export const TRUCK_LOAD = 0.27;

function tell() {
  const door = DOORWAYS.baker;
  /** The baker's doorway, seen from outside: `u` to the right along the wall, `w` out of it. */
  const at = (u: number, w: number): Spot => {
    const [x, , z] = atDoorway(door, u, 0, w);
    return [x, z];
  };
  const wall = door.yaw + Math.PI;
  const inVillage = (x: number, z: number, y = 0): Spot => [x - 190, z, y];

  const [pileU, pileW] = PILE;
  const carrier = script('loaf-carrier', inVillage(27.5, -2.5), 0, [
    {
      does: 'push',
      go: [
        inVillage(16.1, -2.5),
        inVillage(15.9, 3.2),
        at(pileU, pileW + TRUCK_LOAD + TRUCK_REACH.stood),
      ],
      face: wall,
    },
    { does: 'set-down', stay: SET_DOWN.seconds },
    { does: 'back', go: [inVillage(15.75, 2.6), inVillage(16.1, -2.5), inVillage(27.5, -2.5)] },
  ]);
  const [, setDown, away] = carrier.beats;

  // From the back of the shop: round the corner of its back passage where C15 has opened one.
  const back: Spot[] = DOORS_OPEN ? [at(0, -2.95), at(0.95, -2.95)] : [at(0, -2.2)];
  const out = [...back].reverse().slice(1);
  const home = back[back.length - 1];
  const sill = at(0, 0);
  const pick = at(pileU, pileW + 0.6);
  const beside = at(-0.2, 0.66);
  const helper = script('loaf-hand', home, setDown.from - 6, [
    { does: 'walk', go: [...out, sill, beside], face: door.yaw + 1.05 },
    // Until the carrier has turned away.
    { does: 'wait', stay: 1 },
    ...Array.from({ length: SACK_PILE.count }, (_, i): Act[] => {
      const item = SACK_PILE.count - 1 - i;
      return [
        { does: 'walk', go: i ? [...out, sill, at(0.35, 0.72), pick] : [pick], face: wall },
        { does: 'lift', stay: LIFT.seconds, item },
        { does: 'bring', go: [at(0.32, 0.8), sill, ...back], item, heavy: true },
        { does: 'put-by', stay: PUT_BY.seconds, item },
      ];
    }).flat(),
  ]);
  // The one wait there is gives the carrier room, however the two walks came out.
  const [walksOut, waits] = helper.beats;
  const clear = away.from + 1.6 - waits.until;
  if (clear < 0) throw new Error('The carrier is still at the wall');
  const beats = helper.beats.map((beat, i) =>
    i === 0
      ? walksOut
      : { ...beat, from: beat.from + (i > 1 ? clear : 0), until: beat.until + clear }
  );
  const sacksIn = helper.until + clear;

  const setStand: Spot = [BREAD_COUNTER.x, BREAD_COUNTER.z - BREAD_COUNTER.halfZ - 0.3];
  const toCounter: Spot[] = [at(0, 0.3), at(0.62, 1.1), inVillage(16.35, 4.95), setStand];
  const trays = script('loaf-hand', home, sacksIn + OVEN, [
    ...TRAYS.flatMap((_, item): Act[] => [
      { does: 'tray', go: [...out, sill, ...toCounter], face: 0, item },
      { does: 'set-out', stay: SET_OUT.seconds, item },
      { does: 'walk', go: [...toCounter.slice(0, -1).reverse(), sill, ...back] },
      ...(item === 0 ? [{ does: 'wait', stay: 1.5 } as const] : []),
    ]),
  ]);
  const setOuts = trays.beats.filter(({ does }) => does === 'set-out');
  const breadOut = setOuts[1].from + SET_OUT.down;

  // In along the outer side of the square, and away along the inner: nobody meets anybody.
  const counter: Spot = [...CUSTOMER_STAND];
  const east = Math.PI / 2;
  const comes = (...way: Spot[]): Act => ({ does: 'walk', go: [...way, counter], face: east });
  const buys: Act = { does: 'buy', stay: SALE.seconds };
  const lays: Act = { does: 'lay', stay: LAY.seconds };
  const IN = [inVillage(9.4, -9.5), inVillage(12.9, -4.2), inVillage(13, 4.2)];
  const OUT = [inVillage(14.35, 4.6), inVillage(14.4, -4), inVillage(9.8, -8.5)];
  const [rx, ry, rz] = DOORWAYS['rose-gable'].doorstep!;
  const gable: Spot = [rx, rz, ry];
  const pubDoor = inVillage(-19.5, -15);
  const [tx, , tz] = DOORWAYS.tearooms.foot;
  const teaDoor: Spot = [tx + 0.2, tz];
  const customers = [
    script(
      'loaf-garden',
      inVillage(27.5, -2.9),
      0,
      [
        comes(inVillage(16.4, -2.9), inVillage(14.1, 0), inVillage(13.8, 4.6)),
        buys,
        {
          does: 'home',
          go: [OUT[0], inVillage(15, -0.4), inVillage(16.4, -2.2), inVillage(27.5, -2.2)],
        },
      ],
      0
    ),
    script(
      'loaf-gable',
      gable,
      0,
      [
        comes(
          inVillage(20.3, -35),
          inVillage(14.3, -34.8),
          inVillage(14.3, -27),
          inVillage(13, -13),
          IN[1],
          IN[2]
        ),
        buys,
        {
          does: 'home',
          go: [
            OUT[0],
            OUT[1],
            inVillage(14.2, -13.5),
            inVillage(15.5, -27),
            inVillage(15.8, -34.4),
            inVillage(20.6, -34.8),
            gable,
          ],
        },
      ],
      1
    ),
    script(
      'loaf-pub',
      pubDoor,
      0,
      [
        comes(inVillage(-15.6, -14.8), inVillage(-14.9, -10.6), ...IN),
        buys,
        {
          does: 'home',
          go: [
            ...OUT,
            inVillage(-13.9, -9.6),
            inVillage(-15.1, -12.2),
            [PUB_TABLE.x + 0.66, PUB_TABLE.z],
          ],
          face: -east,
        },
        lays,
        { does: 'leave', go: [inVillage(-16, -14.7), inVillage(-17.8, -15), pubDoor] },
      ],
      2
    ),
    script(
      'loaf-tea',
      teaDoor,
      0,
      [
        comes(inVillage(-15.9, -0.5), inVillage(-14.2, -5.5), inVillage(-12.6, -9.2), ...IN),
        buys,
        {
          does: 'home',
          go: [
            ...OUT,
            inVillage(-12.4, -8),
            inVillage(-13.6, -4.6),
            inVillage(-14.9, 0.3),
            [TEA_TABLE.x + 0.62, TEA_TABLE.z],
          ],
          face: -east,
        },
        lays,
        { does: 'leave', go: [inVillage(-15.6, 0.6), teaDoor] },
      ],
      3
    ),
  ].map((person, i) => later(person, breadOut + 7 + i * NEXT - person.sale));

  const lifts = beats.filter(({ does }) => does === 'lift').map(({ from }) => from);
  const putBys = beats.filter(({ does }) => does === 'put-by').map(({ from }) => from);
  const doors = [
    { opens: beats[0].from + 0.5, shuts: beats[beats.length - 2].until - 1.8 },
    { opens: trays.beats[0].from + 0.5, shuts: trays.until - 1.8 },
  ];
  return {
    people: [
      carrier,
      { ...helper, beats: [...beats, ...trays.beats], until: trays.until },
      ...customers,
    ] as readonly LoafPerson[],
    customers,
    /** The sacks are down by the door, and in the shop. */
    delivered: setDown.from + SET_DOWN.stood,
    sacksIn,
    setDown: setDown.from,
    /** By sack, the lowest first. */
    lifts: lifts.reverse(),
    putBys: putBys.reverse(),
    /** Each tray is on the counter from here; the baker moves the first one along. */
    trays: setOuts.map(({ from }) => from + SET_OUT.down),
    slides: setOuts[0].until + 1.2,
    breadOut,
    doors,
    /** When a loaf has been laid on the pub's table, and on the tea rooms'. */
    laid: customers.map(({ beats: all }) => {
      const lay = all.find(({ does }) => does === 'lay');
      return lay ? lay.from + LAY.down : Infinity;
    }),
    /** Moments worth standing still at, for somebody who has asked for less motion. */
    stills: [
      setDown.from + 0.2,
      ...lifts.map((from) => from + LIFT.seconds),
      ...setOuts.map(({ until }) => until),
      ...customers.flatMap(({ sale }) => [sale + 0.5, sale + SALE.given - 0.3, sale + SALE.tucked]),
    ].sort((a, b) => a - b),
    until: Math.max(...customers.map(({ until }) => until)),
  };
}
/** The pile's middle in the doorway's own frame. */
export const PILE = (() => {
  const { foot, yaw } = DOORWAYS.baker;
  const [x, z] = [SACK_PILE.x - foot[0], SACK_PILE.z - foot[2]];
  return [x * Math.cos(yaw) - z * Math.sin(yaw), x * Math.sin(yaw) + z * Math.cos(yaw)] as const;
})();

let told: ReturnType<typeof tell> | undefined;
/** The whole story, worked out the first time an order ships. */
export const loafStory = () => (told ??= tell());

export interface LoafPose {
  present: boolean;
  walking: boolean;
  does: LoafDoing;
  item: number;
  /** Into what they are doing, and how long it takes. */
  second: number;
  seconds: number;
  readonly steps: PoseSteps;
}
export const createLoafPose = (): LoafPose => ({
  present: false,
  walking: false,
  does: 'wait',
  item: -1,
  second: 0,
  seconds: 1,
  steps: { ...createWalkState(), style: { ...WALK_STYLES.stroll, lead: 1 }, grip: 1 },
});

/** Somebody at a second of the story. `present` is false before they come and after they have gone. */
export function sampleLoafPerson(
  { beats, from, until }: LoafPerson,
  second: number,
  out: LoafPose
): LoafPose {
  out.present = second >= from && second < until;
  if (!out.present) return out;
  let i = 0;
  while (i < beats.length - 1 && second >= beats[i + 1].from) i += 1;
  const beat = beats[i];
  // Between two errands the bakery's hand is at the oven.
  if (second >= beat.until) out.present = false;
  out.does = beat.does;
  out.item = beat.item;
  out.second = second - beat.from;
  out.seconds = beat.until - beat.from;
  out.walking = beat.walks;
  out.steps.style = beat.plan.options.style;
  beat.plan.sample(beat.walks ? out.second : Infinity, out.steps);
  return out;
}

const ease = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};
/** How far the bakery's door stands open for them, 0 to 1: propped for a whole errand. */
export function loafDoor(second: number): number {
  if (!(second >= 0) || second > loafStory().until) return 0;
  let most = 0;
  for (const { opens, shuts } of loafStory().doors)
    most = Math.max(most, ease((second - opens) / 0.95) * (1 - ease((second - shuts) / 1.7)));
  return most;
}

/* ------------------------------------------------------------------ and now */

/** What the square is showing. `CommunityLife` steps it before it places anybody. */
export const LOAF_NOW = {
  order: null as string | null,
  arrival: Infinity,
  /** Seconds into the story; below nought while there is none, or none yet. */
  second: -1,
};
const found: Delivery = { order: null, arrival: Infinity };
/** A tick of the plant moves the campaign's minutes and the hour one after the other. */
const SAME = 0.02;

export function stepLoafTrail(
  orders: readonly CustomerOrder[],
  elapsedMinutes: number,
  worldHour: number,
  shownHour: number,
  still: boolean
) {
  deliveryAt(orders, elapsedMinutes, worldHour, found);
  if (found.order !== LOAF_NOW.order || Math.abs(found.arrival - LOAF_NOW.arrival) > SAME) {
    LOAF_NOW.order = found.order;
    LOAF_NOW.arrival = found.arrival;
  }
  const second =
    LOAF_NOW.order === null ? -1 : (shownHour - LOAF_NOW.arrival) / STANDARD_HOURS_PER_REAL_SECOND;
  LOAF_NOW.second = second < 0 ? -1 : still ? stillAt(second) : second;
}
/** The last moment worth standing still at. */
function stillAt(second: number) {
  const { stills, until } = loafStory();
  if (second >= until) return second;
  let at = 0;
  for (const moment of stills) if (moment <= second) at = moment;
  return at;
}

/** Whether a customer comes at all: not when the shop would have shut first. */
export const isServed = (sale: number, arrival: number) =>
  (((arrival % 24) + 24) % 24) + (sale + SALE.seconds) * STANDARD_HOURS_PER_REAL_SECOND < LAST_SALE;

/** Flour by the door, and bread on the counter. False without a delivery. */
export const flourHasCome = () => LOAF_NOW.second >= 0 && LOAF_NOW.second >= loafStory().delivered;
export const breadIsOut = () => LOAF_NOW.second >= 0 && LOAF_NOW.second >= loafStory().breadOut;

/** The baker's part: serving somebody, moving a tray along, or neither. */
export interface BakerPart {
  does: 'serve' | 'slide' | null;
  second: number;
}
export function bakerPart(second: number, arrival: number, out: BakerPart): BakerPart {
  out.does = null;
  if (second < 0) return out;
  const { customers, slides } = loafStory();
  if (second >= slides && second < slides + SLIDE_SECONDS) {
    out.does = 'slide';
    out.second = second - slides;
  }
  for (const { sale } of customers)
    if (second >= sale && second < sale + SALE.seconds && isServed(sale, arrival)) {
      out.does = 'serve';
      out.second = second - sale;
    }
  return out;
}
export const SLIDE_SECONDS = 3.2;
/** Where the first tray's middle is: set down at the counter's end, then moved along it. */
export function firstTrayZ(second: number) {
  const along = ease((second - loafStory().slides - 0.9) / 1.5);
  return TRAYS[1].z + (TRAYS[0].z - TRAYS[1].z) * along;
}
export { BAKER_STAND };

/** The bakery's door opens for the bakery's own people too, with C15's doors on. */
export const openTheBakery = () => setGuest('baker', () => loafDoor(LOAF_NOW.second));
