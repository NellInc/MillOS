/**
 * How a forklift's body moves on its tyres (art entry D3): the nose dips as
 * the load comes onto the forks and when it brakes, sits back as it pulls
 * away, leans out of a turn, and the sacks on top settle once after a lift.
 * Also how each wheel turns, from what the drawn body really did.
 *
 * Everything is worked out from the drawn pose, so a truck on autopilot, one
 * with a player in the seat and one turning on its front wheels all move by
 * the same rules. Pure: no three, no stores, and nothing allocated per step.
 *
 * Working if `forkliftTurn.test.ts` finds a dip a player can see on lifting
 * and on braking, a load that never goes through the floor, and front wheels
 * that hardly roll while the back swings round.
 */
import { artOn } from '../../runtime/artSwitches';
import { FORKLIFT_FRONT_AXLE, forkliftFullLock, FORKLIFT_WHEELBASE } from './forkliftTurn';

/** Half the track, front and rear (forklift.glb's tyre centres). */
export const FORKLIFT_HALF_TRACK = { front: 0.3945, rear: 0.414 } as const;

/** The body on its tyres: how quickly it rocks, radians a second, and how soon it stops. */
const PITCH_SPRING = { rate: 7.4, damping: 0.3 } as const;
const ROLL_SPRING = { rate: 6.8, damping: 0.34 } as const;
/** Radians of dip per m/s² of braking, and the furthest it goes either way. */
const DIP_PER_BRAKING = 0.034;
const DIP_LIMIT = 0.062;
const SQUAT_LIMIT = -0.028;
/** The nose rides this low with a full pallet, and this much lower as the weight arrives. */
const LADEN_DIP = 0.012;
const LIFT_DIP = 0.072;
const LIFT_DIP_SECONDS = 0.42;
/**
 * A pallet of flour is 300 kg on a truck of two and a half tonnes. With art entry
 * endCars its tail comes up by some 2 cm where it came up by 7, and settles sooner.
 */
const CALM = { lift: 0.034, limit: 0.034, damping: 0.42 } as const;
const calm = () => artOn('endCars');
const dipLimit = () => (calm() ? CALM.limit : DIP_LIMIT);
const ROLL_PER_LATERAL = 0.021;
const ROLL_LIMIT = 0.05;
/** The pallet's far edge ahead of the front axle, and the tines' tips, metres. */
const REACH = { laden: 1.06, empty: 0.72 } as const;
/** Slowest the drawn back wheels follow a change of lock, radians a second. */
const STEER_RATE = 3.1;
const SUBSTEP = 1 / 120;

export interface ForkliftSway {
  /** Radians: nose down is positive. */
  pitch: number;
  pitchRate: number;
  /** Radians: leaning toward -x is positive. */
  roll: number;
  rollRate: number;
  /** Fresh weight still being taken up, 1 as a full pallet leaves the floor, then dying away. */
  strain: number;
  /** How far the top sacks have sunk into the stack, 0 to about 1.2. */
  settle: number;
  settleRate: number;
  weight: number;
  /** The front axle's speed and the turn's rate, smoothed. */
  speed: number;
  yawRate: number;
  /** The back wheels' lock as drawn, in the controller's sign. */
  steer: number;
  /** Metres each wheel has rolled: front +x, front -x, rear +x, rear -x. */
  rolled: [number, number, number, number];
  x: number;
  z: number;
  heading: number;
  placed: boolean;
}

export const createForkliftSway = (): ForkliftSway => ({
  pitch: 0,
  pitchRate: 0,
  roll: 0,
  rollRate: 0,
  strain: 0,
  settle: 0,
  settleRate: 0,
  weight: 0,
  speed: 0,
  yawRate: 0,
  steer: 0,
  rolled: [0, 0, 0, 0],
  x: 0,
  z: 0,
  heading: 0,
  placed: false,
});

export interface ForkliftSwayInput {
  /** The drawn vehicle origin and heading this frame. */
  x: number;
  z: number;
  heading: number;
  /** The lock the driver has on, or NaN to work it out from how the body turned. */
  steer: number;
  /** The share of a pallet's weight on the forks, 0 to 1. */
  weight: number;
  /** Fork height above whatever the load stood on, metres. */
  clearance: number;
  /** How far the tines are into a standing pallet, 0 to 1: no rocking in the pockets. */
  inserted: number;
  deltaSeconds: number;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Nose-down limit that keeps the tines, or the pallet, off the floor. */
export function forkliftDipLimit(weight: number, clearance: number, inserted: number): number {
  const spare = 0.028 * (1 - inserted) + 0.004 + Math.max(0, clearance);
  return Math.min(dipLimit(), spare / (REACH.empty + (REACH.laden - REACH.empty) * weight));
}

/**
 * The nose goes down before the pallet comes up: while the weight arrives the
 * forks climb in the mast by as much as the nose sinks, and the pallet stands
 * where it was. Metres to add to the drawn forks, and the room that gives.
 * `sink` is how far the front tyres have gone down with it (`forkliftSink`).
 */
export const forkliftForkRise = (
  pitch: number,
  weight: number,
  clearance: number,
  sink = 0
): number => Math.max(0, pitch * REACH.laden * weight + sink - Math.max(0, clearance));
/**
 * The front tyres squash as the weight comes onto them, so the body goes down
 * at the front as well as up at the back: the tail rises about half as far
 * as it did turning about the axle alone.
 */
export const forkliftSink = (pitch: number, weight: number): number =>
  Math.max(0, pitch) * 0.7 * weight;
export const forkliftLiftRoom = (weight: number): number => dipLimit() * REACH.laden * weight;

/** Steps the body and wheels from last frame's drawn pose to this one's. */
export function stepForkliftSway(sway: ForkliftSway, input: ForkliftSwayInput): void {
  const dt = input.deltaSeconds;
  if (!(dt > 0) || !Number.isFinite(input.x + input.z + input.heading)) return;
  const sin = Math.sin(input.heading);
  const cos = Math.cos(input.heading);
  const turned = sway.placed
    ? Math.atan2(Math.sin(input.heading - sway.heading), Math.cos(input.heading - sway.heading))
    : 0;
  const lastSin = Math.sin(sway.heading);
  const lastCos = Math.cos(sway.heading);
  const axleX = input.x + sin * FORKLIFT_FRONT_AXLE;
  const axleZ = input.z + cos * FORKLIFT_FRONT_AXLE;
  const stepX = axleX - (sway.x + lastSin * FORKLIFT_FRONT_AXLE);
  const stepZ = axleZ - (sway.z + lastCos * FORKLIFT_FRONT_AXLE);
  const jumped = !sway.placed || Math.hypot(stepX, stepZ) > 2;
  const rolledOn = jumped ? 0 : stepX * sin + stepZ * cos;
  const swung = jumped ? 0 : turned;
  sway.x = input.x;
  sway.z = input.z;
  sway.heading = input.heading;
  sway.placed = true;

  // Speed and turn, smoothed a little: the drawn pose steps once a frame.
  const follow = 1 - Math.exp(-dt * 16);
  const speedBefore = sway.speed;
  const yawBefore = sway.yawRate;
  sway.speed += (rolledOn / dt - sway.speed) * follow;
  sway.yawRate += (swung / dt - sway.yawRate) * follow;
  if (jumped) {
    sway.speed = 0;
    sway.yawRate = 0;
  }
  const braking = jumped ? 0 : -(sway.speed - speedBefore) / dt;
  const winding = jumped ? 0 : (sway.yawRate - yawBefore) / dt;

  const weight = clamp(input.weight, 0, 1);
  const fresh = weight - sway.weight;
  sway.weight = weight;
  // A load that arrives in one frame (a restored moment) brings no jolt.
  if (Math.abs(fresh) < 0.6) sway.strain = clamp(sway.strain + fresh * 1.15, -0.6, 1.2);

  const limit = forkliftDipLimit(weight, input.clearance, input.inserted);
  // Leaning out of a bend, and against the back's swing as it starts and stops.
  const sideways = sway.speed * sway.yawRate - winding * 0.55;
  const rollTarget = clamp(sideways * ROLL_PER_LATERAL, -ROLL_LIMIT, ROLL_LIMIT);
  const liftDip = calm() ? CALM.lift : LIFT_DIP;
  const damping = calm() ? CALM.damping : PITCH_SPRING.damping;
  let left = Math.min(dt, 0.5);
  while (left > 1e-9) {
    const step = Math.min(SUBSTEP, left);
    left -= step;
    sway.strain *= Math.exp(-step / LIFT_DIP_SECONDS);
    const pitchTarget = clamp(
      LADEN_DIP * weight + liftDip * sway.strain + clamp(braking * DIP_PER_BRAKING, -0.04, 0.06),
      SQUAT_LIMIT,
      limit
    );
    const stiff = PITCH_SPRING.rate * PITCH_SPRING.rate;
    sway.pitchRate +=
      ((pitchTarget - sway.pitch) * stiff - 2 * damping * PITCH_SPRING.rate * sway.pitchRate) *
      step;
    sway.pitch += sway.pitchRate * step;
    if (sway.pitch > limit) {
      sway.pitch = limit;
      sway.pitchRate = Math.min(0, sway.pitchRate);
    }
    sway.rollRate +=
      ((rollTarget - sway.roll) * ROLL_SPRING.rate * ROLL_SPRING.rate -
        2 * ROLL_SPRING.damping * ROLL_SPRING.rate * sway.rollRate) *
      step;
    sway.roll += sway.rollRate * step;
    // The sacks follow the weight down and come to rest once, without bouncing on.
    sway.settleRate +=
      ((Math.max(0, sway.strain) - sway.settle) * 110 - 13 * sway.settleRate) * step;
    sway.settle += sway.settleRate * step;
  }

  const wanted = Number.isFinite(input.steer) ? input.steer : forkliftRollingLock(sway);
  sway.steer += clamp(wanted - sway.steer, -STEER_RATE * dt, STEER_RATE * dt);

  // Each front wheel rolls by its own path; each back one along its own lock.
  const lock = -sway.steer;
  const lockSin = Math.sin(lock);
  const lockCos = Math.cos(lock);
  const swept = -FORKLIFT_WHEELBASE * swung;
  const { front, rear } = FORKLIFT_HALF_TRACK;
  sway.rolled[0] += rolledOn - front * swung;
  sway.rolled[1] += rolledOn + front * swung;
  sway.rolled[2] += (rolledOn - rear * swung) * lockCos + swept * lockSin;
  sway.rolled[3] += (rolledOn + rear * swung) * lockCos + swept * lockSin;
}

/** The lock the back wheels need for the way the body is moving (controller's sign). */
export function forkliftRollingLock(sway: { speed: number; yawRate: number }): number {
  const across = FORKLIFT_WHEELBASE * sway.yawRate;
  if (Math.abs(across) < 0.04) return 0;
  const lock = Math.atan2(Math.abs(across), Math.abs(sway.speed) + 0.03);
  return clamp(
    Math.sign(across) * (sway.speed < -0.02 ? -1 : 1) * lock,
    -forkliftFullLock(),
    forkliftFullLock()
  );
}
