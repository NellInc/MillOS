/**
 * TWO ROUNDS THROUGH THE VILLAGE (art entry C12): the courier's morning from door to
 * door, and the cyclist's afternoon round the ring of streets.
 *
 * The courier's cart starts out full at nine. At each stand she takes one thing out
 * of it, carries it to a doorstep and puts it down, so the cart is lighter each time.
 * Letters, parcels and flowers only: they are scenery and stand for no order, so
 * `loaded` and `delivered` stay false and no flour is ever on it.
 *
 * The cyclist rides the whole ring, stops at the bakery each time with a foot on the
 * ground, and lifts a hand to the gardener on the way back up the west street. A lap
 * is one hour of the day, as every round of the market is: whoever crosses the street
 * is met at the same place each time, and `villageRounds.switchedOn.test.ts` keeps them apart.
 *
 * Everything is a function of the hour, so pause, rewind and a jump agree. Data and
 * arithmetic only: no three.js, and nothing is laid out until C12 is on.
 */
import { SITE_LAYOUT } from '../constants/siteLayout';
import { COMMUNITY_ACTIVITY_HOURS } from '../constants/communityLayout';
import { artOn } from '../runtime/artSwitches';
import { WalkPlan, type Standing } from './footsteps';
import { STANDARD_GAME_SPEED } from './pace';
import { walkStyleOf } from './walkStyles';

/** Read once, as a page loads. */
export const ROUNDS_ON = artOn('C12');

const HOURS_PER_SECOND = STANDARD_GAME_SPEED / 3600;
const VILLAGE_X = SITE_LAYOUT.landmarks.village.position[0];
/** Where the west street leaves the village (`COMMUNITY_STREET_END_Z`). */
const STREET_END = 62;
type Spot = readonly [x: number, z: number];
const clamp = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number, from: number, to: number) => {
  const u = clamp((t - from) / (to - from));
  return u * u * (3 - 2 * u);
};

// ---------------------------------------------------------------------------
// The courier
// ---------------------------------------------------------------------------

/** What is on the cart. The first four go to a door; the others are for the next street. */
export const ROUND_ITEMS = ['parcel', 'papers', 'carton', 'flowers'] as const;
export type RoundItem = 0 | 1 | 2 | 3;

/** The cart keeps one line down the west street, its handles to the north. */
export const CART_X = -201.45;
/** From her to the cart's middle: pushing with bent arms, and drawing it behind her. */
export const CART_REACH = { push: 1.6, pull: 1.53 } as const;
/** She stands this far from the cart's middle to reach into it, on the house side. */
const RAIL = 0.76;
export const SLOT_AHEAD = RAIL;
/** Where on the cart each thing stands, along it from the middle, +ve away from the handles. */
export const SLOT_Z = [0.27, -0.13, 0.27, -0.41] as const;

interface Drop {
  readonly item: RoundItem;
  /** The cart's middle while she is at this door. */
  readonly cart: number;
  /** Where the thing is left, and how it lies. */
  readonly step: Spot;
  readonly turn: number;
  /** Where she stands to put it down, facing it. */
  readonly stand: Spot;
  /** The way there from the cart. */
  readonly way?: readonly Spot[];
}
/** West of the street, from the north end. Nothing stands in a doorway or on a way to one. */
export const DROPS: readonly Drop[] = [
  // The cottage by the street's end: through the garden gate, beside the front step.
  {
    item: 0,
    cart: 45.1,
    step: [-211.93, 44.2],
    turn: 0.12,
    stand: [-211.47, 44.26],
    way: [
      [-206.4, 45.05],
      [-209.3, 45.05],
    ],
  },
  // The general store, by the wall before the door.
  { item: 1, cart: 33.6, step: [-206.62, 33.0], turn: -0.2, stand: [-206.15, 33.02] },
  // Two doors side by side: the ironmonger's, and flowers for the tea rooms.
  { item: 2, cart: -0.7, step: [-207.27, -2.72], turn: 0.08, stand: [-206.8, -2.68] },
  { item: 3, cart: -0.7, step: [-207.24, -0.94], turn: 0, stand: [-206.77, -0.92] },
];

/** Seconds at the cart and at a door. */
export const TAKE = { seconds: 2.9, holds: 0.85, up: 2.2 } as const;
export const LAY = { seconds: 3.1, down: 1.35, lets: 1.6 } as const;
/** Hands off the cart, and on to it again. */
export const GRASP = 1.15;

export type CourierDoing =
  | 'haul'
  | 'let-go'
  | 'to-cart'
  | 'take'
  | 'carry'
  | 'lay'
  | 'back'
  | 'grasp';
interface Phase {
  readonly does: CourierDoing;
  /** Seconds after nine. */
  readonly from: number;
  readonly to: number;
  readonly plan: WalkPlan;
  readonly grip: 'push' | 'pull';
  /** Which drop it belongs to; the one to come while hauling. */
  readonly drop: number;
  readonly cart: number;
}
const START = COMMUNITY_ACTIVITY_HOURS.delivery.open;
const PACE = 1 / 1.25;

function layCourier(): readonly Phase[] {
  const style = walkStyleOf('village-courier');
  const phases: Phase[] = [];
  let now = 0;
  let plan!: WalkPlan;
  const walk = (
    does: CourierDoing,
    way: readonly Spot[],
    from: Standing,
    to: Standing,
    rest: Pick<Phase, 'grip' | 'drop' | 'cart'>
  ) => {
    let at = 0;
    const points = way.map(([x, z], i) => {
      if (i) at += Math.hypot(x - way[i - 1][0], z - way[i - 1][1]) * PACE;
      return { x, y: 0, z, at };
    });
    plan = new WalkPlan({ points, from, to, style, free: true });
    phases.push({ does, from: now, to: (now += plan.seconds), plan, ...rest });
  };
  const stay = (does: CourierDoing, seconds: number, rest: Pick<Phase, 'grip' | 'drop' | 'cart'>) =>
    phases.push({ does, from: now, to: (now += seconds), plan, ...rest });
  const SOUTH = Math.PI;
  const EAST = Math.PI / 2;
  const { push, pull } = CART_REACH;
  // She is at the street's end when she comes and when she goes, the cart ahead of her or behind.
  let cart = STREET_END - push;
  DROPS.forEach((drop, i) => {
    const rest = { grip: 'push', drop: i, cart: drop.cart } as const;
    // In front of the thing she wants: the cart's length runs the other way from the street's.
    const rail: Spot = [CART_X - RAIL, drop.cart - SLOT_Z[drop.item]];
    const behind: Spot = [CART_X, drop.cart + push];
    if (drop.cart !== cart) {
      walk(
        'haul',
        [[CART_X, cart + push], behind],
        { yaw: SOUTH, through: i === 0 },
        { yaw: SOUTH },
        rest
      );
      stay('let-go', GRASP, rest);
      walk(
        'to-cart',
        [behind, [CART_X - RAIL, behind[1] - 0.3], rail],
        { yaw: SOUTH },
        { yaw: EAST },
        rest
      );
    }
    cart = drop.cart;
    stay('take', TAKE.seconds, rest);
    const facing = Math.atan2(drop.step[0] - drop.stand[0], drop.step[1] - drop.stand[1]);
    const out = [rail, ...(drop.way ?? []), drop.stand];
    walk('carry', out, { yaw: EAST }, { yaw: facing }, rest);
    stay('lay', LAY.seconds, rest);
    const next = DROPS[i + 1];
    const nextRail: Spot = [CART_X - RAIL, cart - SLOT_Z[next?.item ?? drop.item]];
    const home = [...out].reverse().slice(0, -1);
    if (next?.cart === cart)
      walk('back', [...home, nextRail], { yaw: facing }, { yaw: EAST }, rest);
    else {
      const grip = next ? 'push' : 'pull';
      const stand: Spot = [CART_X, cart + CART_REACH[grip]];
      const round: Spot = [CART_X - RAIL, cart + CART_REACH[grip] + (next ? 0.1 : -0.5)];
      walk(
        'back',
        [...home, round, stand],
        { yaw: facing },
        { yaw: next ? SOUTH : 0 },
        { ...rest, grip }
      );
      stay('grasp', GRASP, { ...rest, grip });
    }
  });
  const last = DROPS.length - 1;
  walk(
    'haul',
    [
      [CART_X, cart + pull],
      [CART_X, STREET_END],
    ],
    { yaw: 0 },
    { yaw: 0, through: true },
    { grip: 'pull', drop: last + 1, cart }
  );
  return phases;
}
let phases: readonly Phase[] | undefined;
export const courierPhases = () => (phases ??= layCourier());
/** When she and the cart are out of the village again, an hour of the day. */
export const courierGone = () => START + courierPhases().at(-1)!.to * HOURS_PER_SECOND;

export interface CourierRound {
  does: CourierDoing;
  /** Seconds into what she does, and how long it takes. */
  second: number;
  seconds: number;
  plan: WalkPlan;
  /** Seconds into the plan: its end while she stands. */
  on: number;
  grip: 'push' | 'pull';
  drop: number;
  /** How many of `ROUND_ITEMS` are still on the cart. */
  aboard: number;
  /** What is in her hands, or on its way into them; -1 for nothing. */
  held: number;
  /** How many lie at their doors. */
  left: number;
  cartZ: number;
  /** Hours of the day at which this began, for somebody shown without motion. */
  begins: number;
  walking: boolean;
}

const WALKED: ReadonlySet<CourierDoing> = new Set(['haul', 'to-cart', 'carry', 'back']);
const found: CourierRound = {
  does: 'haul',
  second: 0,
  seconds: 0,
  plan: undefined as unknown as WalkPlan,
  on: 0,
  grip: 'push',
  drop: 0,
  aboard: ROUND_ITEMS.length,
  held: -1,
  left: 0,
  cartZ: STREET_END,
  begins: START,
  walking: false,
};
/** What the courier is at, at an hour of the day; null while she is out of the village. */
export function courierRound(h: number, out: CourierRound = found): CourierRound | null {
  const all = courierPhases();
  const second = (h - START) / HOURS_PER_SECOND;
  if (!(second >= 0) || second >= all[all.length - 1].to) return null;
  let low = 0;
  let high = all.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (all[middle].from <= second) low = middle;
    else high = middle - 1;
  }
  const { does, from, to, plan, grip, drop, cart } = all[low];
  out.does = does;
  out.second = second - from;
  out.seconds = to - from;
  out.plan = plan;
  out.walking = WALKED.has(does);
  out.on = out.walking ? out.second : Infinity;
  out.grip = grip;
  out.drop = drop;
  out.begins = START + from * HOURS_PER_SECOND;
  out.cartZ = cart;
  const taken = (does === 'take' && out.second >= TAKE.holds) || does === 'carry' || does === 'lay';
  const down = does === 'back' || does === 'grasp' || (does === 'lay' && out.second >= LAY.lets);
  out.held = taken && !down ? drop : -1;
  out.left = drop + (down ? 1 : 0);
  out.aboard = ROUND_ITEMS.length - drop - (taken || down ? 1 : 0);
  return out;
}

/** Things lie at their doors until the evening, when whoever lives there takes them in. */
export const TAKEN_IN = [19.2, 18.05, 18, 17.4] as const;
const lying = {} as CourierRound;
/** How many lie at their doors at an hour of the day: always the first so many of `ROUND_ITEMS`. */
export function atTheDoors(h: number): number {
  if (h < START) return 0;
  let left = courierRound(h, lying)?.left ?? DROPS.length;
  while (left > 0 && h >= TAKEN_IN[left - 1]) left -= 1;
  return left;
}

// ---------------------------------------------------------------------------
// The cyclist
// ---------------------------------------------------------------------------

/** Metres a second: about 9.5 km/h. */
export const RIDE_SPEED = 2.62;
/** Rounded corners, and how gently the ride stops and sets off, m/s². */
const TURN = 3.6;
const BRAKES = 1.05;
const SETS_OFF = 0.75;
/** One lap and its stop, in seconds: an hour of the day. */
const LAP_SECONDS = 1 / HOURS_PER_SECOND;

/**
 * The lane, in the village's frame: on the right of `VILLAGE_ROADS`, 0.9 m from its
 * middle, against the clock seen from above. So the bakery and the allotment are both
 * on the near side.
 */
const LANE: readonly Spot[] = [
  [11.5, 55.9],
  [11.5, 17],
  [13.45, 9.4],
  [13.45, 3.9],
  [13.1, 0.5],
  [13.1, -56.9],
  [-13.15, -56.9],
  [-12.9, -25],
  // Out past whoever stands looking round by the pub.
  [-11.55, -17],
  [-11.55, -7],
  [-12.7, 1.5],
  [-12.7, 13],
  // And past whoever stands talking at the kerb by the general store.
  [-11.3, 23],
  [-11.3, 37],
  [-12.2, 44],
  [-12.2, 55.9],
];
const COME_IN: readonly Spot[] = [
  [-10.4, STREET_END],
  [-10.4, 55.9],
];
const LAPS = COMMUNITY_ACTIVITY_HOURS.cycling.close - COMMUNITY_ACTIVITY_HOURS.cycling.open;
/** Where the wheels stop, beside the counter in front of the bakery. */
export const BAKERY_STOP: Spot = [VILLAGE_X + 13.45, 6.5];
/** Abreast of the allotment's gate, and of the beds behind it. */
const ALLOTMENT_Z = 9;

interface Piece {
  readonly from: number;
  readonly length: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Radians a metre, to the left. */
  readonly bend: number;
}
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** A line through the points with its corners rounded, as straights and arcs. */
function layRide(points: readonly Spot[]): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  let [x, z] = points[0];
  const add = (length: number, yaw: number, bend: number) => {
    if (length <= 1e-6) return;
    pieces.push({ from, length, x: VILLAGE_X + x, z, yaw, bend });
    from += length;
    if (bend) {
      x += (Math.cos(yaw) - Math.cos(yaw + bend * length)) / bend;
      z += (Math.sin(yaw + bend * length) - Math.sin(yaw)) / bend;
    } else {
      x += Math.sin(yaw) * length;
      z += Math.cos(yaw) * length;
    }
  };
  for (let i = 1; i < points.length; i++) {
    const [px, pz] = points[i];
    const yaw = Math.atan2(px - x, pz - z);
    const long = Math.hypot(px - x, pz - z);
    const next = points[i + 1];
    if (!next) {
      add(long, yaw, 0);
      break;
    }
    const by = turnTo(yaw, Math.atan2(next[0] - px, next[1] - pz));
    // A gentle bend is taken wide, a street corner as tight as a town bicycle likes.
    const room = Math.min(long, Math.hypot(next[0] - px, next[1] - pz) * 0.5);
    const radius = Math.min(
      Math.abs(by) < 0.6 ? 14 : TURN,
      (room * 0.98) / Math.tan(Math.abs(by) / 2)
    );
    const cut = radius * Math.tan(Math.abs(by) / 2);
    add(long - cut, yaw, 0);
    add(Math.abs(by) * radius, yaw, Math.sign(by) / radius);
  }
  return pieces;
}

interface Ride {
  readonly pieces: readonly Piece[];
  readonly length: number;
  /** Metres at which each stop is, the second it is reached and the second it is left. */
  readonly stops: readonly { at: number; arrives: number; leaves: number }[];
  /** Metres at which each lap passes the gardener. */
  readonly gates: readonly number[];
  readonly seconds: number;
}
function layRound(): Ride {
  const points = [
    ...COME_IN,
    ...Array.from({ length: LAPS }, () => LANE).flat(),
    [-12.2, STREET_END] as const,
  ];
  // The last lap goes straight on at its last corner, out by the street's end.
  points.splice(points.length - 2, 1);
  const pieces = layRide(points);
  const last = pieces[pieces.length - 1];
  const length = last.from + last.length;
  const seconds = LAPS * LAP_SECONDS;
  /** Metres where a straight piece going one way passes a z. */
  const passes = (z: number, south: boolean) =>
    pieces.flatMap((piece) => {
      const along = (z - piece.z) / Math.cos(piece.yaw);
      const goes = Math.cos(piece.yaw) < 0 === south;
      return !piece.bend && goes && along >= 0 && along < piece.length ? [piece.from + along] : [];
    });
  const ats = passes(BAKERY_STOP[1], true);
  const lost = RIDE_SPEED / (2 * BRAKES) + RIDE_SPEED / (2 * SETS_OFF);
  const lap = ats[1] - ats[0];
  const usual = LAP_SECONDS - lap / RIDE_SPEED - lost;
  // The way in and the way out come off the last stop, so that the day ends at the street's end.
  const final = seconds - length / RIDE_SPEED - LAPS * lost - (LAPS - 1) * usual;
  let spent = 0;
  const stops = ats.map((at, i) => {
    const stay = i === ats.length - 1 ? final : usual;
    const arrives = at / RIDE_SPEED + spent + RIDE_SPEED / (2 * BRAKES);
    spent += lost + stay;
    return { at, arrives, leaves: arrives + stay };
  });
  return { pieces, length, stops, gates: passes(ALLOTMENT_Z, false), seconds };
}
let ride: Ride | undefined;
export const cyclistRide = () => (ride ??= layRound());

/** Metres ridden at a second of the afternoon: at one pace, but for the stops. */
export function riddenAt(second: number): number {
  const { stops, length, seconds } = cyclistRide();
  if (second <= 0) return 0;
  if (second >= seconds) return length;
  let i = stops.length - 1;
  while (i >= 0 && second < stops[i].leaves) i -= 1;
  let metres: number;
  if (i < 0) metres = second * RIDE_SPEED;
  else {
    const since = second - stops[i].leaves;
    const ramp = RIDE_SPEED / SETS_OFF;
    metres =
      stops[i].at +
      (since < ramp ? (SETS_OFF * since * since) / 2 : RIDE_SPEED * (since - ramp / 2));
  }
  const next = stops[i + 1];
  if (next) {
    const until = Math.max(0, next.arrives - second);
    if (until < RIDE_SPEED / BRAKES) metres = next.at - (BRAKES * until * until) / 2;
  }
  return metres;
}

/** For somebody shown without motion: the hour they last stood at the bakery, or set out. */
export function lastStop(h: number): number {
  const { open } = COMMUNITY_ACTIVITY_HOURS.cycling;
  let still: number = open;
  for (const { arrives } of cyclistRide().stops) {
    const stood = open + (arrives + HELLO.to) * HOURS_PER_SECOND;
    if (stood <= h) still = stood;
  }
  return still;
}

function pieceAt(pieces: readonly Piece[], metres: number): Piece {
  let low = 0;
  let high = pieces.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (pieces[middle].from <= metres) low = middle;
    else high = middle - 1;
  }
  return pieces[low];
}
function headingAt(pieces: readonly Piece[], metres: number): number {
  const { from, length, yaw, bend } = pieceAt(pieces, metres);
  return yaw + bend * Math.max(0, Math.min(length, metres - from));
}

/** A turn of the pedals, m; and the wheels run free over the last of the way to a stop. */
const GEAR = 2.9;
const COASTS = 8.5;
const EASES = 1.6;
/** The left pedal up and forward, ready to push off; the right foot is on the ground. */
const READY = 0.85;
function pedalsAt(metres: number): number {
  const { stops, length } = cyclistRide();
  let i = stops.length - 1;
  while (i >= 0 && metres < stops[i].at) i -= 1;
  const from = i < 0 ? 0 : stops[i].at;
  const next = stops[i + 1];
  const driven = (next ? next.at - COASTS : length) - from;
  const on = metres - from;
  const eased = Math.max(0, Math.min(EASES, on - driven));
  const turned = Math.min(on, driven) + eased - (eased * eased) / (2 * EASES);
  const whole = driven + (next ? EASES / 2 : 0);
  // Whole turns from one stop to the next, so that the same foot is always ready.
  const turns = next ? Math.round(whole / GEAR) : whole / GEAR;
  return READY + (turned / whole) * turns * Math.PI * 2;
}

export interface CyclistRound {
  x: number;
  z: number;
  rotation: number;
  visible: boolean;
  pedalPhase: number;
  /** Radians the bicycle and its rider lean, to the left. */
  lean: number;
  /** 0 riding, 1 stood over the bicycle with the right foot on the ground. */
  down: number;
  /** Seconds since the wheels stopped at the bakery, or -1. */
  stopped: number;
  /** The hand lifted to the gardener, 0 to 1, and seconds into the wave. */
  wave: number;
  waved: number;
  /** Which way the head goes, radians to the left. */
  look: number;
}

/** Stood at the kerb the bicycle leans to the foot that is down, radians. */
export const PROPPED = 0.085;
/** Hello over the counter: seconds after the wheels stop. */
const HELLO = { from: 1, to: 3.9 } as const;
/** Metres before the gate at which the hand goes up, and past it when it is back. */
const WAVES = { from: 8.2, to: 0.4 } as const;

export function cyclistRound(h: number): CyclistRound {
  const { open, close } = COMMUNITY_ACTIVITY_HOURS.cycling;
  const { pieces, stops, gates } = cyclistRide();
  const second = Math.max(0, Math.min(close - open, h - open)) / HOURS_PER_SECOND;
  const metres = riddenAt(second);
  const piece = pieceAt(pieces, metres);
  const on = metres - piece.from;
  const rotation = piece.yaw + piece.bend * on;
  const [x, z] = piece.bend
    ? [
        piece.x + (Math.cos(piece.yaw) - Math.cos(rotation)) / piece.bend,
        piece.z + (Math.sin(rotation) - Math.sin(piece.yaw)) / piece.bend,
      ]
    : [piece.x + Math.sin(piece.yaw) * on, piece.z + Math.cos(piece.yaw) * on];
  // The bend a little before and after, so that the lean comes and goes.
  const swept = turnTo(headingAt(pieces, metres - 1.3), headingAt(pieces, metres + 1.3)) / 2.6;
  let down = 0;
  let stopped = -1;
  let aside = 0;
  let wave = 0;
  let waved = 0;
  for (const { arrives, leaves } of stops) {
    if (second < arrives - 1 || second > leaves + 1.2) continue;
    down =
      smooth(second, arrives - 0.55, arrives + 0.2) *
      (1 - smooth(second, leaves - 0.15, leaves + 0.75));
    if (second < arrives || second >= leaves) continue;
    stopped = second - arrives;
    // To the counter, and up the street again before setting off.
    aside = 0.95 * smooth(stopped, 0.1, 0.9) * (1 - smooth(leaves - second, 1.7, 0.7));
    if (stopped < HELLO.from || stopped > HELLO.to) continue;
    waved = stopped - HELLO.from;
    wave = smooth(stopped, HELLO.from, 1.6) * (1 - smooth(stopped, 3.2, HELLO.to));
  }
  for (const gate of gates) {
    const past = metres - gate + WAVES.from;
    if (past < 0 || past > WAVES.from + WAVES.to) continue;
    waved = past / RIDE_SPEED;
    wave = smooth(waved, 0, 0.6) * (1 - smooth(waved, 2.55, (WAVES.from + WAVES.to) / RIDE_SPEED));
    aside = 0.62 * wave;
  }
  const ahead = turnTo(rotation, headingAt(pieces, metres + 3.2));
  return {
    x,
    z,
    rotation,
    visible: h >= open && h < close,
    pedalPhase: pedalsAt(metres),
    lean: Math.atan((RIDE_SPEED * RIDE_SPEED * swept) / 9.81) * 0.8 * (1 - down) - PROPPED * down,
    down,
    stopped,
    wave,
    waved,
    look: Math.max(-0.5, Math.min(0.5, ahead * 0.7)) - aside,
  };
}

/** Where the gardener stands at the plot's gate, and how far the bicycle passes. */
const GATE: Spot = [-206, ALLOTMENT_Z];
/**
 * The gardener answers: 0 to 1, seconds into it, and which way the head turns to follow, a
 * moment after the rider's hand goes up.
 */
export function gardenerWave(h: number, out: { wave: number; waved: number; look: number }) {
  const ridden = cyclistRound(h - 0.75 * HOURS_PER_SECOND);
  const passes = ridden.visible && ridden.stopped < 0;
  out.wave = passes ? ridden.wave : 0;
  out.waved = ridden.waved;
  out.look = Math.max(-0.9, Math.min(0.9, Math.atan2(GATE[1] - ridden.z, ridden.x - GATE[0])));
  return out;
}

/** The part of the village a place on the round is in, for the day's record. */
export function partOfVillage({ x, z }: { x: number; z: number }): string {
  const east = x > VILLAGE_X;
  if (z > 52) return 'north street';
  if (z < -53) return 'south street';
  if (Math.abs(z - 4) < 12) return east ? 'market square, by the bakery' : 'allotment';
  if (z > 16) return east ? 'school' : 'general store';
  return east ? 'churchyard, east' : 'churchyard, west';
}
