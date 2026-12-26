/**
 * THE FEED TANKER'S ROUND (art entry D19): comes when there is a load to fetch,
 * stands under the bin while the mill makes it, and goes when it is full.
 *
 * WHAT IS COUNTED, AND BY WHOM. The mill sells flour in sacks; loose flour is
 * no way it ships, and nothing here says it is. What goes into this tanker is
 * the plant's own bran and shorts, the `byproductKg` of its ledger: read, never
 * written. At every moment
 *
 *     made = gone in earlier loads + on board + in the bin
 *
 * so a load is as many minutes long as the mills take over it, a stopped line
 * stops it, and no figure of the plant can change by it.
 *
 * Like the valley's cars it GIVES WAY TO EVERYTHING: it sets out only when the
 * lorry and the coach leave time enough (`feedRoad`), and stops for whoever is
 * in front of it. Fixed steps, chance from a trip's number, no clock, no store.
 * Time is seconds of the mill's standard pace.
 */
import { FEED_BAY, FEED_POST, FEED_TANKER, feedTankerRoads } from '../constants/feedTankerLayout';
import type { TruckPhase } from '../components/truckbay/useTruckPhysics';
import { sampleCommunityBus, STANDARD_HOURS_PER_REAL_SECOND } from './communityLife';
import { createRoadPose, sampleRoad, type RoadPath } from './vehicles/roadPath';
import type { BusRoadUse } from './vehicles/southRoadTraffic';
import { chance, type TrafficBody, type Walker } from './vehicles/valleyTraffic';

/** Kilos of bran and shorts in a full tanker: they are light, so its barrel is full by volume. */
export const FEED_LOAD_KG = 4000;
/** What the bin holds to its brim, for the gauge. */
export const FEED_BIN_KG = 4000;
/** What the gate lets down in a second while there is any. */
const POUR = 24;
/** It is sent for once this much waits in the bin. */
const SEND_FOR_KG = 450;

/** Off the premises · called, and waiting for a clear road · the three legs · the two visits to the ground. */
export type FeedStage =
  | 'away'
  | 'called'
  | 'in'
  | 'back'
  | 'arrive'
  | 'fill'
  | 'leave'
  | 'ready'
  | 'out';

export interface FeedRound {
  stage: FeedStage;
  /** Seconds in this stage. */
  t: number;
  s: number;
  v: number;
  /** Metres rolled, forward positive. */
  rolled: number;
  braking: boolean;
  /** Kilos on board, and kilos ever run out of the bin. */
  board: number;
  taken: number;
  /** The ledger when last looked at. */
  made: number;
  /** Whether bran is coming down this moment. */
  pouring: boolean;
  trips: number;
  awayFor: number;
  spare: number;
}

export interface FeedWorld {
  /** The plant's `byproductKg`. */
  readonly made: number;
  readonly road: FeedRoad;
  readonly bodies: readonly TrafficBody[];
  readonly walkers: readonly Walker[];
}

// ---------------------------------------------------------------------------
// The road
// ---------------------------------------------------------------------------

export interface FeedRoad {
  /** It may come down now, or pull out now, and be past everything in time. */
  in: boolean;
  out: boolean;
}
export const OPEN_ROAD: FeedRoad = { in: true, out: true };

/** Seconds it stands called before it comes, so that the valley's cars are off the way down. */
export const CALL_SECONDS = 12;
/** From setting off until it is off the valley road, and until it is backed in. */
const DOWN_SECONDS = 30;
/** How far behind it a lorry must come out of the tunnel, and how long before one it may still pull out. */
const AHEAD_SECONDS = 13;
const CROSS_SECONDS = 13;
/**
 * How long a lorry may have stood at the dock for the tanker still to pull out.
 * One that has its load at once stands 14 s and goes up the road at twice the
 * tanker's speed: after 3 s at the dock it would catch it up in the tunnel.
 */
const DOCKED_YOUNG = 2;

export interface FeedRoadNow {
  lorryPhase: TruckPhase | undefined;
  /** Seconds since that phase was seen to begin; 0 if it was under way already. */
  lorryAge: number;
  lorryZ: number;
  /** Seconds until the next lorry may come out of the tunnel. */
  lorryIn: number;
  coach: BusRoadUse;
  /** The timetable's hour. */
  hour: number;
  /** Whether that age is known from the start. */
  lorrySeen: boolean;
  /** The mill's own lorry is away from its rest, in the lane both ways cross (art entry D8). */
  washBusy: boolean;
}

export function feedRoad(now: FeedRoadNow, out: FeedRoad): FeedRoad {
  const { lorryPhase: phase, coach } = now;
  const goneUp = phase === 'leaving' && now.lorryZ > 175;
  out.in = phase ? goneUp : now.lorryIn > CALL_SECONDS + AHEAD_SECONDS;
  out.out = phase
    ? goneUp || (phase === 'docked' && now.lorrySeen && now.lorryAge < DOCKED_YOUNG)
    : now.lorryIn > CROSS_SECONDS;
  if (coach === 'southbound' || coach === 'turning') out.in = false;
  if (coach === 'turning' || coach === 'northbound') out.out = false;
  // What the timetable has next: down behind it is well enough, across its bows is not.
  for (let t = 0; t <= CALL_SECONDS + DOWN_SECONDS && (out.in || out.out); t += 2) {
    const { road } = sampleCommunityBus(now.hour + t * STANDARD_HOURS_PER_REAL_SECOND);
    if (road === 'turning' && coach !== 'none') {
      out.in = false;
      if (t < 27) out.out = false;
    }
    if (road === 'southbound' && coach === 'none' && t < CALL_SECONDS + 8) out.in = false;
  }
  if (now.washBusy) out.in = out.out = false;
  return out;
}

/** Metres along the way out at which its tail is well past the truck wash's lane. */
const PAST_WASH = 45;
/**
 * Whether the mill's own lorry must stay at its rest: from the call until the
 * tanker is by, moving or not. With `washBusy` neither ever waits for the other
 * in the lane.
 */
export const holdsWash = ({ stage, s }: FeedRound): boolean =>
  stage === 'called' || stage === 'in' || (stage === 'out' && s < PAST_WASH);

/**
 * What the valley's own cars should know of it, folded into their outlook:
 * nobody sets out down in front of it, and nobody turns up the road before it.
 */
export function tellOutlook(
  round: FeedRound,
  outlook: { down: number; upJunction: number; upTunnel: number }
): void {
  const { stage, t, s } = round;
  if (stage === 'called') outlook.down = Math.min(outlook.down, Math.max(0, CALL_SECONDS - t));
  if (stage === 'in' && s < 140) outlook.down = 0;
  if (stage === 'out') {
    const left = feedTankerRoads().out.length - s;
    // The junction is 113 m from the tunnel.
    outlook.upJunction = Math.min(outlook.upJunction, Math.max(0, (left - 113) / 5.2));
    outlook.upTunnel = Math.min(outlook.upTunnel, Math.max(0, left / 7));
  }
}

// ---------------------------------------------------------------------------
// On the ground: the driver, the door and the sleeve
// ---------------------------------------------------------------------------

/** What happens when, in seconds from standing still under the bin. */
const A = {
  door: 1.4,
  down: 2.6,
  ground: 6.4,
  shut: 7.4,
  walk: 8.2,
  post: 14.6,
  sleeve: 15.8,
  pour: 19.4,
} as const;
/** And from the last of the load. */
const L = {
  sleeve: 1.6,
  walk: 6.2,
  door: 12.4,
  up: 13.8,
  seat: 17.6,
  shut: 18.4,
  off: 20.4,
} as const;
export const ARRIVE_SECONDS = A.pour;
export const LEAVE_SECONDS = L.off;

type Spot = readonly [x: number, z: number];
/** At the foot of the steps, beside the front wheel; and the stand, with the post before it. */
const FOOT: Spot = [FEED_BAY.x + 1.78, FEED_BAY.axleZ + 6.5];
const STAND: Spot = [FEED_POST.x + 0.56, FEED_POST.z];
const WAY: readonly Spot[] = [
  FOOT,
  [FEED_BAY.x + 2.6, FEED_BAY.axleZ + 6.9],
  [FEED_POST.x - 0.4, FEED_POST.z + 0.95],
  [FEED_POST.x + 0.5, FEED_POST.z + 0.75],
  STAND,
];
const legs = WAY.map((p, i) => (i ? Math.hypot(p[0] - WAY[i - 1][0], p[1] - WAY[i - 1][1]) : 0));
const WALK = legs.reduce((a, b) => a + b, 0);
/** Facing the cab to climb, and facing the tanker from the stand. */
const WEST = -Math.PI / 2;
/** How high the cab's floor is. */
export const CAB_FLOOR = 1.2;

export interface FeedDriver {
  /** At the wheel, as part of the cab. */
  driving: boolean;
  /** The door: 0 shut, 1 open. */
  door: number;
  x: number;
  z: number;
  yaw: number;
  /** Height of the feet over the ground: up in the cab, on the steps, down. */
  y: number;
  /** Metres a second over the ground. */
  speed: number;
  /** 1 while a hand is out to the buttons. */
  press: number;
}
export const createFeedDriver = (): FeedDriver => ({
  driving: true,
  door: 0,
  x: 0,
  z: 0,
  yaw: 0,
  y: 0,
  speed: 0,
  press: 0,
});

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};
const towards = (from: number, to: number, t: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * ease(t);

/** `u` 0 at the steps, 1 at the stand; walked there, or back. */
function walk(out: FeedDriver, u: number, back: boolean) {
  const metres = clamp01(u) * WALK;
  let i = 1;
  let left = metres;
  while (i < WAY.length - 1 && left > legs[i]) left -= legs[i++];
  const [ax, az] = WAY[i - 1];
  const [bx, bz] = WAY[i];
  const t = clamp01(left / legs[i]);
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  const flip = back ? Math.PI : 0;
  const heading = (k: number) =>
    Math.atan2(WAY[k][0] - WAY[k - 1][0], WAY[k][1] - WAY[k - 1][1]) + flip;
  out.yaw = heading(i);
  // Round each corner over its last and first half metre.
  const near = Math.min(0.45, legs[i] / 2);
  if (legs[i] - left < near && i < WAY.length - 1)
    out.yaw = towards(heading(i), heading(i + 1), 0.5 * (1 - (legs[i] - left) / near));
  else if (left < near && i > 1)
    out.yaw = towards(heading(i), heading(i - 1), 0.5 * (1 - left / near));
}

/** Down the steps backwards, `u` 0 in the doorway and 1 on the ground; the same way up again. */
function climb(out: FeedDriver, u: number) {
  const out1 = ease(u / 0.24);
  out.x = FOOT[0] - 0.92 + 0.62 * out1 + 0.3 * ease((u - 0.7) / 0.3);
  out.z = FOOT[1];
  // A foot at a time: floor, two steps, ground.
  // In the doorway he stoops under the roof: the sill hides that his feet are low.
  const rungs = [CAB_FLOOR - 0.2, 0.85, 0.47, 0];
  const k = clamp01((u - 0.2) / 0.8) * 3;
  const i = Math.min(2, Math.floor(k));
  out.y = rungs[i] + (rungs[i + 1] - rungs[i]) * ease((k - i) * 1.35);
  out.yaw = WEST;
}

export function sampleFeedDriver(round: FeedRound, out: FeedDriver): FeedDriver {
  const { stage, t } = round;
  out.speed = 0;
  out.y = 0;
  out.press = 0;
  out.door = 0;
  out.driving = false;
  [out.x, out.z] = STAND;
  out.yaw = WEST;
  if (stage === 'arrive') {
    out.door = ease((t - A.door) / 1.1) * (1 - ease((t - A.shut) / 0.9));
    if (t < A.down) out.driving = true;
    else if (t < A.ground) climb(out, (t - A.down) / (A.ground - A.down));
    else if (t < A.walk) {
      [out.x, out.z] = FOOT;
      out.yaw = towards(
        WEST,
        Math.atan2(WAY[1][0] - FOOT[0], WAY[1][1] - FOOT[1]),
        (t - A.shut) / 0.8
      );
    } else if (t < A.post) {
      walk(out, (t - A.walk) / (A.post - A.walk), false);
      out.speed = WALK / (A.post - A.walk);
    } else {
      out.yaw = towards(Math.PI, WEST, (t - A.post) / 0.7);
      out.press = ease((t - A.post - 0.5) / 0.6) * (1 - ease((t - A.sleeve - 1.4) / 0.7));
    }
  } else if (stage === 'leave') {
    out.door = ease((t - L.door) / 1.1) * (1 - ease((t - L.shut) / 0.9));
    if (t < L.walk) {
      out.press = ease((t - 0.7) / 0.6) * (1 - ease((t - L.sleeve - 1.2) / 0.7));
      out.yaw = towards(WEST, 0, (t - L.walk + 0.7) / 0.7);
    } else if (t < L.door) {
      walk(out, 1 - (t - L.walk) / (L.door - L.walk), true);
      out.speed = WALK / (L.door - L.walk);
    } else if (t < L.up) {
      [out.x, out.z] = FOOT;
      out.yaw = towards(
        Math.atan2(FOOT[0] - WAY[1][0], FOOT[1] - WAY[1][1]),
        WEST,
        (t - L.door) / 0.8
      );
    } else if (t < L.seat) climb(out, 1 - (t - L.up) / (L.seat - L.up));
    else out.driving = true;
  } else if (stage !== 'fill') out.driving = true;
  return out;
}

/** The sleeve: 0 drawn up, 1 on the lid. */
export function sleeveDown({ stage, t }: FeedRound): number {
  if (stage === 'fill') return 1;
  if (stage === 'arrive') return ease((t - A.sleeve) / (A.pour - A.sleeve - 0.4));
  if (stage === 'leave') return 1 - ease((t - L.sleeve) / 3.2);
  return 0;
}

export const inBin = ({ made, taken }: FeedRound): number => Math.max(0, made - taken);
/** Green for the driver while the bay is his to come into. */
export const bayOpen = ({ stage }: FeedRound): boolean =>
  stage === 'away' ||
  stage === 'called' ||
  stage === 'in' ||
  stage === 'back' ||
  stage === 'ready' ||
  stage === 'out';

// ---------------------------------------------------------------------------
// The round
// ---------------------------------------------------------------------------

/**
 * As it stands at a moment nobody has watched it come to: under the bin, with
 * so much of its load as the plant has made since the last full one left.
 */
export function feedRoundAt(made: number): FeedRound {
  const all = Number.isFinite(made) ? Math.max(0, made) : 0;
  const trips = Math.floor(all / FEED_LOAD_KG);
  return {
    stage: 'fill',
    t: 0,
    s: feedTankerRoads().back.length,
    v: 0,
    rolled: 0,
    braking: false,
    board: all - trips * FEED_LOAD_KG,
    taken: all,
    made: all,
    pouring: false,
    trips,
    awayFor: 0,
    spare: 0,
  };
}

const STEP = 1 / 30;
const BRAKE = 1.7;
const HARDEST = 5;
const QUEUE_GAP = 2.4;
const WALKER_GAP = 2;

/** The leg it is driving, or null while it stands or is away. */
export function legOf(stage: FeedStage): RoadPath | null {
  const roads = feedTankerRoads();
  return stage === 'in'
    ? roads.in
    : stage === 'back'
      ? roads.back
      : stage === 'out'
        ? roads.out
        : null;
}

const point = createRoadPose();
/** Metres clear ahead of the leading bumper along `road`, or Infinity. */
export function clearTo(
  road: RoadPath,
  s: number,
  lead: number,
  half: number,
  reach: number,
  body: { x: number; z: number; yaw: number; halfLength: number; halfWidth: number }
): number {
  sampleRoad(road, s, point);
  const size = Math.max(body.halfLength, body.halfWidth) + half;
  if (Math.hypot(body.x - point.x, body.z - point.z) > reach + lead + size) return Infinity;
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  for (let d = lead * 0.7; d <= lead + reach; d += 0.6) {
    sampleRoad(road, s + d, point);
    const dx = body.x - point.x;
    const dz = body.z - point.z;
    // Met side on, it is the tanker's own width that must pass its ends.
    const past = Math.max(0.3, half * Math.abs(Math.sin(point.yaw - body.yaw)));
    if (
      Math.abs(dx * sin + dz * cos) < body.halfLength + past &&
      Math.abs(dx * cos - dz * sin) < body.halfWidth + half
    )
      return Math.max(0, d - 0.3 - lead);
  }
  return Infinity;
}

const foot = { x: 0, z: 0, yaw: 0, halfLength: 0.3, halfWidth: 0.35 };
function openSpeed(round: FeedRound, road: RoadPath, back: boolean, world: FeedWorld): number {
  const { s, v } = round;
  const lead = back ? FEED_TANKER.back : FEED_TANKER.front;
  const reach = (v * v) / (2 * BRAKE) + v * 0.9 + 7;
  let fastest = Infinity;
  for (const body of world.bodies) {
    const clear = clearTo(road, s, lead, FEED_TANKER.half + 0.45, reach, body);
    if (clear === Infinity) continue;
    sampleRoad(road, s + lead, point);
    const away = Math.max(0, body.speed * Math.cos(body.yaw - point.yaw));
    fastest = Math.min(
      fastest,
      Math.sqrt(away * away + 2 * BRAKE * Math.max(0, clear - QUEUE_GAP))
    );
  }
  for (const { x, z, vx, vz } of world.walkers)
    for (const later of [0, 1.4]) {
      foot.x = x + vx * later;
      foot.z = z + vz * later;
      const clear = clearTo(road, s, lead, FEED_TANKER.half + 0.6, reach, foot);
      if (clear < Infinity)
        fastest = Math.min(fastest, Math.sqrt(2 * BRAKE * Math.max(0, clear - WALKER_GAP)));
    }
  return fastest;
}

function enter(round: FeedRound, stage: FeedStage) {
  round.stage = stage;
  round.t = 0;
  if (stage !== 'arrive' && stage !== 'fill') round.s = 0;
  round.v = 0;
}

function drive(round: FeedRound, road: RoadPath, back: boolean, world: FeedWorld) {
  const left = road.length - round.s;
  sampleRoad(road, round.s, point);
  const leaving = round.stage === 'out';
  let wanted = leaving
    ? point.limit
    : Math.min(point.limit, Math.sqrt(2 * 1.1 * Math.max(0, left)));
  if (!leaving) wanted = left > 0.02 ? Math.max(wanted, Math.min(0.1, left / STEP)) : 0;
  wanted = Math.min(wanted, openSpeed(round, road, back, world));
  // A second to change gear before it moves off.
  if (round.t < 1.2 && round.stage !== 'in') wanted = 0;
  const change = Math.max(-HARDEST, Math.min(back ? 0.5 : 0.95, (wanted - round.v) / STEP));
  round.braking = change < -0.4 || (round.v < 0.05 && wanted < 0.05);
  round.v = Math.max(0, round.v + change * STEP);
  const moved = Math.min(round.v * STEP, Math.max(0, left));
  round.s += moved;
  round.rolled += back ? -moved : moved;
  return road.length - round.s < 0.025;
}

function step(round: FeedRound, world: FeedWorld) {
  round.t += STEP;
  round.pouring = false;
  switch (round.stage) {
    case 'away':
      if (round.t > round.awayFor && inBin(round) >= SEND_FOR_KG && world.road.in)
        enter(round, 'called');
      break;
    case 'called':
      // Whoever was let in before it goes first.
      if (!world.road.in && round.t < CALL_SECONDS) enter(round, 'away');
      else if (round.t >= CALL_SECONDS) {
        enter(round, 'in');
        round.v = 8;
      }
      break;
    case 'in':
      if (drive(round, feedTankerRoads().in, false, world)) enter(round, 'back');
      break;
    case 'back':
      if (drive(round, feedTankerRoads().back, true, world)) enter(round, 'arrive');
      break;
    case 'arrive':
      round.braking = round.t < 1;
      if (round.t >= ARRIVE_SECONDS) enter(round, 'fill');
      break;
    case 'fill': {
      const run = Math.min(POUR * STEP, inBin(round), FEED_LOAD_KG - round.board);
      if (run > 0) {
        round.board += run;
        round.taken += run;
        round.pouring = true;
      }
      // What is left over is less than a grain, not a load to wait for.
      if (FEED_LOAD_KG - round.board < 1e-6) enter(round, 'leave');
      break;
    }
    case 'leave':
      if (round.t >= LEAVE_SECONDS) enter(round, 'ready');
      break;
    case 'ready':
      if (world.road.out) enter(round, 'out');
      break;
    case 'out':
      if (drive(round, feedTankerRoads().out, false, world)) {
        round.trips += 1;
        enter(round, 'away');
        round.board = 0;
        round.awayFor = 40 + 50 * chance(619, round.trips);
      }
      break;
  }
}

/** Moves it on by `seconds`, in fixed steps. The ledger going back is another day: it is placed afresh. */
export function stepFeedRound(round: FeedRound, seconds: number, world: FeedWorld): void {
  if (world.made < round.made - 0.5) Object.assign(round, feedRoundAt(world.made));
  round.made = Math.max(round.made, world.made);
  round.spare += Math.max(0, seconds);
  while (round.spare >= STEP) {
    round.spare -= STEP;
    step(round, world);
  }
}

export interface FeedPose {
  /** The middle of the rear bogie on the ground, and which way the cab points. */
  x: number;
  z: number;
  yaw: number;
  /** Metres a second, minus when reversing. */
  speed: number;
  steer: number;
  rolled: number;
  braking: boolean;
  reversing: boolean;
  signal: -1 | 0 | 1;
  visible: boolean;
  /** Standing with the engine off. */
  parked: boolean;
}
export const createFeedPose = (): FeedPose => ({
  x: 0,
  z: 0,
  yaw: 0,
  speed: 0,
  steer: 0,
  rolled: 0,
  braking: false,
  reversing: false,
  signal: 0,
  visible: false,
  parked: false,
});

const here = createRoadPose();
export function feedPose(round: FeedRound, out: FeedPose): FeedPose {
  const { stage } = round;
  const back = stage === 'back';
  const road = legOf(stage);
  out.visible = stage !== 'away' && stage !== 'called';
  out.parked = stage === 'arrive' || stage === 'fill' || stage === 'leave';
  out.reversing = back;
  out.braking = round.braking && !(out.parked && round.t > 1);
  out.signal = 0;
  out.rolled = round.rolled;
  if (!road) {
    out.x = FEED_BAY.x;
    out.z = FEED_BAY.axleZ;
    out.yaw = out.steer = out.speed = 0;
    return out;
  }
  const on = Math.min(road.length - round.s, round.v * round.spare);
  const { x, z, yaw, bend } = sampleRoad(road, round.s + on, here);
  out.x = x;
  out.z = z;
  out.yaw = back ? yaw + Math.PI : yaw;
  out.speed = back ? -round.v : round.v;
  out.steer = Math.atan(FEED_TANKER.wheelbase * bend) * (back ? -1 : 1);
  out.rolled = round.rolled + (back ? -on : on);
  // Hazard-free: it signals into the yard, out of the bay and out of the gate.
  if (!back)
    for (let d = 0; d < 24 && round.s + d < road.length; d += 1.5) {
      const next = sampleRoad(road, round.s + d, here);
      if (Math.abs(next.bend) < 0.05 || next.z > 118) continue;
      out.signal = next.bend > 0 ? 1 : -1;
      break;
    }
  return out;
}
