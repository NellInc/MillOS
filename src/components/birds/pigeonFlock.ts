/**
 * What a flock of the mill's pigeons is doing (art entry G2), and where that
 * puts each bird. The flock has one state and a count of seconds since it began;
 * every bird's pose is worked out from those two, so the birds rise together,
 * turn together and never drift apart. Plain numbers, no three.js.
 *
 *   home    they sit on the silos and over the dock door
 *   down    they go up, fly a round and come down to feed
 *   feed    they walk and peck, until something drives at them or walks among them
 *   away    they burst up together, wheel, and settle at home again
 */
import {
  AIR_FAR,
  AIR_STEP,
  chance,
  feedingPose,
  flyingPose,
  sittingPose,
  smoother,
  wander,
  wanderYaw,
  wrap,
  WINGBEAT,
  type BirdPose,
  type Point3,
} from './birdAir';
import { FEEDING_GROUND, feedingSpot, wayIn, type FlockPlan } from './pigeonPlan';

export type FlockMode = 'home' | 'down' | 'feed' | 'away';
export interface FlockState {
  mode: FlockMode;
  /** Seconds since the mode began. */
  since: number;
  /** Seconds they had been feeding when they went up. */
  fed: number;
  /** What put them up: where it was. */
  fromX: number;
  fromZ: number;
  /** Runs on for as long as the flock lives, for looking about and wingbeats. */
  clock: number;
}
export const createFlock = (): FlockState => ({
  mode: 'home',
  since: 0,
  fed: 0,
  fromX: 0,
  fromZ: 0,
  clock: 0,
});

/** What the yard is like at this moment. */
export interface FlockYard {
  /** Dry, and light enough to feed by. */
  readonly fair: boolean;
  /** Something is driving or walking at the birds. */
  readonly startled: boolean;
  /** Nothing is about to drive over the place, so they dare to come down. */
  readonly quiet: boolean;
  readonly fromX: number;
  readonly fromZ: number;
}

/** Radians a second round the oval; half a round is the far end. */
const TURN = 0.44;
export const HALF_ROUND = Math.PI / TURN;
const RISE = 4.6;
const SETTLE = 5.6;
/** The round is this far short of them when they go up, so that it takes them along. */
const MEETS = 2.2;
/** The last bird is down this long after the first. */
const STRAGGLE = 2.2;
/** Down: from the far end round one and a half times. Away: the same from the near end. */
export const DOWN_SECONDS = 3 * HALF_ROUND + MEETS;
export const AWAY_SECONDS = 3 * HALF_ROUND + MEETS;
/** The round is over for whoever sits over the dock door when it passes there. */
const NEAR_HOME = 2 * HALF_ROUND + MEETS;
/** On the way down, the last moment at which the whole flock can still turn away. */
const COMMIT = DOWN_SECONDS - SETTLE - 0.1;
/** Seconds at home before they go down, at least, and the longest they feed undisturbed. */
export const HOME_SECONDS = 16;
export const FEED_SECONDS = 110;

const DOWN_OVER = DOWN_SECONDS + STRAGGLE;
/** A bird that comes in to a rail faces the way it flew, then turns round on it. */
const TURNS = 1.1;
const AWAY_OVER = AWAY_SECONDS + STRAGGLE + TURNS;

/** Carries the flock on by `seconds`. */
export function stepFlock(flock: FlockState, seconds: number, yard: FlockYard): void {
  if (!(seconds > 0)) return;
  const was = flock.since;
  flock.since += seconds;
  flock.clock += seconds;
  const turnTo = (mode: FlockMode, since = 0) => {
    flock.fed = flock.mode === 'feed' ? flock.since : 0;
    flock.fromX = yard.fromX;
    flock.fromZ = yard.fromZ;
    flock.mode = mode;
    flock.since = since;
  };
  switch (flock.mode) {
    case 'home':
      if (flock.since > HOME_SECONDS && yard.fair && yard.quiet) turnTo('down');
      return;
    case 'down':
      // Something has driven in below: they stay on the round and go home instead.
      if (was < COMMIT && flock.since >= COMMIT && !yard.quiet)
        turnTo('away', flock.since - HALF_ROUND);
      else if (flock.since >= DOWN_OVER) turnTo('feed', flock.since - DOWN_OVER);
      return;
    case 'feed':
      if (yard.startled || !yard.fair || flock.since > FEED_SECONDS) {
        // Nothing drove at them: they go up from the middle of the flock outwards.
        turnTo('away');
      }
      return;
    case 'away':
      if (flock.since >= AWAY_OVER) turnTo('home', flock.since - AWAY_OVER);
  }
}

/** Puts the flock where it belongs after a leap of the clock: nobody is in the air. */
export function settleFlock(flock: FlockState, feeding: boolean): void {
  flock.mode = feeding ? 'feed' : 'home';
  flock.since = feeding ? 5 : 0;
  flock.fed = 0;
}

export const inTheAir = (flock: FlockState): boolean =>
  flock.mode === 'down' || flock.mode === 'away';

const now = { x: 0, y: 0, z: 0 },
  soon = { x: 0, y: 0, z: 0 },
  later = { x: 0, y: 0, z: 0 };
const step = { x: 0, z: 0 };

/**
 * The flock's own way round at `turn` radians past the near end, with this
 * bird's place in the crowd. All hold their places while the flock turns, so
 * they all bank at once.
 */
function roundAt(plan: FlockPlan, i: number, turn: number, clock: number, out: Point3): Point3 {
  const { x, z, rx, rz, low, high, far } = plan.round;
  const s = chance(i, 41),
    q = chance(i, 42),
    v = chance(i, 43);
  const a = s * Math.PI * 2;
  const wide = 1.2 + 4.2 * Math.sqrt(q) + 0.7 * Math.sin(clock * 0.8 + s * 19);
  const near = Math.cos(turn);
  out.x = x - far * rx * near + Math.cos(a + 0.18 * Math.sin(clock * 0.5 + q * 9)) * wide;
  out.z =
    z + rz * Math.sin(turn) + Math.sin(a + 0.18 * Math.sin(clock * 0.5 + q * 9)) * wide * 0.72;
  out.y =
    (low + high) / 2 -
    ((high - low) / 2) * near +
    1.6 * Math.sin(turn * 2 + 1) +
    (v - 0.5) * 4 +
    0.6 * Math.sin(clock * 1.3 + v * 30);
  return out;
}

interface Bird {
  /** From the ground or a seat, and to one. */
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** The first and last metres go straight off and on: which way. */
  aOutX: number;
  aOutZ: number;
  bOutX: number;
  bOutZ: number;
  leaves: number;
  lands: number;
  from: number;
  to: number;
}
const bird: Bird = {
  ax: 0,
  ay: 0,
  az: 0,
  bx: 0,
  by: 0,
  bz: 0,
  aOutX: 0,
  aOutZ: 0,
  bOutX: 0,
  bOutZ: 0,
  leaves: 0,
  lands: 0,
  from: 0,
  to: 0,
};

function placeInFlight(
  plan: FlockPlan,
  i: number,
  since: number,
  phase: number,
  clock: number,
  out: Point3
): void {
  const gone = since - bird.leaves,
    left = bird.lands - since;
  if (gone <= 0) {
    out.x = bird.ax;
    out.y = bird.ay;
    out.z = bird.az;
    return;
  }
  if (left <= 0) {
    out.x = bird.bx;
    out.y = bird.by;
    out.z = bird.bz;
    return;
  }
  roundAt(plan, i, phase + (since - MEETS) * TURN, clock, out);
  if (gone < RISE) {
    const along = (gone * gone) / (gone + 0.24);
    const w = smoother(gone / RISE);
    const x = bird.ax + bird.aOutX * along * 1.2,
      y = bird.ay + along * 3.1,
      z = bird.az + bird.aOutZ * along * 1.2;
    out.x = x + (out.x - x) * w;
    out.y = y + (out.y - y) * w;
    out.z = z + (out.z - z) * w;
  }
  if (left < SETTLE) {
    const along = (left * left) / (left + 0.9);
    const w = smoother(left / SETTLE);
    const x = bird.bx + bird.bOutX * along * 1.5,
      y = bird.by + along * 1.25,
      z = bird.bz + bird.bOutZ * along * 1.5;
    out.x = x + (out.x - x) * w;
    out.y = y + (out.y - y) * w;
    out.z = z + (out.z - z) * w;
  }
}

/** Birds that go down to feed, counted off so that their places on the ground are packed evenly. */
export function flyersOf(plan: FlockPlan): number[] {
  let n = 0;
  return plan.seats.map((seat) => (seat.stays ? -1 : n++));
}

export interface FlockCast {
  readonly plan: FlockPlan;
  readonly spots: readonly ({ x: number; z: number; yaw: number } | null)[];
}
export function castFlock(plan: FlockPlan): FlockCast {
  const flyers = flyersOf(plan);
  const count = flyers.filter((n) => n >= 0).length;
  return { plan, spots: flyers.map((n) => (n < 0 ? null : feedingSpot(plan, n, count))) };
}

/** The pose of bird `i`. */
export function pigeonPose(
  cast: FlockCast,
  i: number,
  flock: FlockState,
  asleep: boolean,
  out: BirdPose
): BirdPose {
  const { plan } = cast;
  const seat = plan.seats[i],
    spot = cast.spots[i];
  const { mode, since, clock } = flock;
  if (!spot || mode === 'home')
    return sittingPose(out, i, clock, seat.x, seat.y, seat.z, seat.yaw, asleep);
  if (mode === 'feed') return feedingPose(out, i, since, spot.x, FEEDING_GROUND, spot.z, spot.yaw);

  const seed = chance(i, 44);
  let phase: number;
  if (mode === 'down') {
    // Those on the silos lead; whoever sits over the door joins as they pass.
    phase = Math.PI;
    bird.leaves = seat.near ? HALF_ROUND - 0.6 + seed * 1.1 : 0.1 + seed * 1.5;
    bird.lands = DOWN_SECONDS + chance(i, 45) * (STRAGGLE - 0.05);
    bird.ax = seat.x;
    bird.ay = seat.y;
    bird.az = seat.z;
    bird.aOutX = seat.offX;
    bird.aOutZ = seat.offZ;
    bird.from = seat.yaw;
    bird.bx = spot.x;
    bird.by = FEEDING_GROUND;
    bird.bz = spot.z;
    // They come in over the open yard, from the side the round is on.
    const way = wayIn(plan);
    bird.bOutX = way.x;
    bird.bOutZ = way.z;
    bird.to = spot.yaw;
  } else {
    phase = 0;
    wander(i, flock.fed, step);
    bird.ax = spot.x + step.x;
    bird.ay = FEEDING_GROUND;
    bird.az = spot.z + step.z;
    bird.from = wanderYaw(i, flock.fed, spot.yaw);
    const dx = bird.ax - flock.fromX,
      dz = bird.az - flock.fromZ;
    const away = Math.hypot(dx, dz) || 1;
    // The nearest go first, and the fright runs through the flock.
    bird.leaves = 0.03 + Math.min(0.5, Math.max(0, away - 5) * 0.045) + seed * 0.22;
    bird.aOutX = dx / away;
    bird.aOutZ = dz / away;
    bird.lands = (seat.near ? NEAR_HOME : AWAY_SECONDS) + chance(i, 46) * (STRAGGLE - 0.05);
    bird.bx = seat.x;
    bird.by = seat.y;
    bird.bz = seat.z;
    bird.bOutX = seat.offX;
    bird.bOutZ = seat.offZ;
    bird.to = Math.atan2(-seat.offX, -seat.offZ);
  }
  const gone = since - bird.leaves,
    left = bird.lands - since;
  if (gone <= 0) {
    if (mode === 'down') return sittingPose(out, i, clock, seat.x, seat.y, seat.z, seat.yaw, false);
    feedingPose(out, i, flock.fed, spot.x, FEEDING_GROUND, spot.z, spot.yaw);
    // Head up, looking at what is coming.
    out.peck *= 1 - smoother(since / 0.12);
    return out;
  }
  if (left <= 0) {
    if (mode === 'down') {
      feedingPose(out, i, 0, spot.x, FEEDING_GROUND, spot.z, spot.yaw);
      return out;
    }
    sittingPose(out, i, clock, seat.x, seat.y, seat.z, seat.yaw, false);
    out.yaw += wrap(bird.to - seat.yaw) * (1 - smoother(-left / TURNS));
    return out;
  }
  placeInFlight(plan, i, since, phase, clock, now);
  placeInFlight(plan, i, since + AIR_STEP, phase, clock + AIR_STEP, soon);
  placeInFlight(plan, i, since + AIR_FAR, phase, clock + AIR_FAR, later);
  return flyingPose(
    out,
    now,
    soon,
    later,
    WINGBEAT.pigeon,
    seed,
    clock,
    gone,
    left,
    bird.from,
    bird.to,
    Math.atan2(bird.aOutX, bird.aOutZ),
    Math.atan2(-bird.bOutX, -bird.bOutZ)
  );
}
