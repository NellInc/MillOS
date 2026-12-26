/**
 * THE TRUCK WASH'S ROUND (art entry D8), as a pure function of its own clock.
 *
 * The mill's lorry rests at the gate end. Now and then it backs south through
 * the idle wash, waits for green, and comes forward through the turning
 * brushes to its rest again. `washRound(seconds, out)` gives everything that
 * moves at a moment, so a held or pinned clock always draws one picture.
 *
 * Scenery only: no store reads it, no route or register knows of it, and
 * nothing the plant makes or ships depends on it. The component stops the clock
 * for a pause, a safety hold, and anybody standing in the lorry's way.
 */
import { TRUCK_WASH } from '../../constants/truckWashLayout';
import { LORRY, LORRY_PROFILE } from './millLorryBody';

const { restZ, startZ, preRinseZ, sideBrushZ, topBrushZ, rinseZ } = TRUCK_WASH;

/** Metres a second, and the time taken to reach it from rest. */
const REVERSE = { speed: 1.0, ease: 2.4 } as const;
const FORWARD = { speed: 0.42, ease: 1.8 } as const;

/** Where each part of the round starts, in seconds. */
const way = restZ - startZ;
const legSeconds = (leg: { speed: number; ease: number }) => way / leg.speed + leg.ease;
/** Bays, wash and yard get a good while of quiet between two washes. */
const REST_SECONDS = 190;
const WARN_SECONDS = 3;
const GREEN_WAIT_SECONDS = 7;
export const WASH_TIMES = (() => {
  const warn = REST_SECONDS;
  const reverse = warn + WARN_SECONDS;
  const wait = reverse + legSeconds(REVERSE);
  const forward = wait + GREEN_WAIT_SECONDS;
  const done = forward + legSeconds(FORWARD);
  /** The driver holds at the way out while the water runs off. */
  return { warn, reverse, wait, forward, done, round: done + 6 };
})();
/** A page opens part of the way through a rest, so the first wash is not long coming. */
export const WASH_FIRST_SECONDS = REST_SECONDS - 45;

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/** Metres covered `t` seconds into a leg: eased off the mark and to a stop. */
function covered(t: number, { speed, ease }: { speed: number; ease: number }): number {
  const total = way / speed + ease;
  const c = Math.max(0, Math.min(total, t));
  if (c < ease) return (speed * c * c) / (2 * ease);
  if (c > total - ease) return way - (speed * (total - c) ** 2) / (2 * ease);
  return speed * (c - ease / 2);
}

export const SIDE_BRUSH = { radius: 0.5, length: 2.95, baseY: 0.32, idleX: 1.95 } as const;
export const TOP_BRUSH = { radius: 0.5, length: 2.72, idleY: 3.82 } as const;
/** How far into the bristles a panel sits. */
const BITE = 0.1;
/** Bristles hang in when still and stand out when turning. */
export const BRISTLE_REST = 0.8;

const profileTop = (z: number): number => {
  const first = LORRY_PROFILE[0];
  if (z <= first[0]) return z < first[0] ? 0 : first[1];
  for (let i = 1; i < LORRY_PROFILE.length; i += 1) {
    const [bz, by] = LORRY_PROFILE[i];
    if (z <= bz) {
      const [az, ay] = LORRY_PROFILE[i - 1];
      return ay + ((by - ay) * (z - az)) / (bz - az);
    }
  }
  return 0;
};

/**
 * Lowest the top brush's shaft can be with the lorry `z` metres along under it:
 * its round of bristles, less the bite, rolled over the lorry's outline.
 */
export function topBrushHeight(lorryZ: number): number {
  const reach = TOP_BRUSH.radius - BITE;
  let height = 0;
  for (let i = -8; i <= 8; i += 1) {
    const dz = (i / 8) * reach;
    const top = profileTop(topBrushZ + dz - lorryZ);
    if (top > 0) height = Math.max(height, top + Math.sqrt(Math.max(0, reach * reach - dz * dz)));
  }
  return height;
}

/** Metres it may rise or fall for each metre the lorry moves: a lift, not a leap. */
const CLIMB = 1.6;
const PATH_STEP = 0.02;
let path: Float32Array | null = null;
/**
 * The same, lifting early for the box ahead of it and staying up over the box
 * once there, along the whole lane. Two sweeps cap the slope; read between steps.
 */
function topBrushPath(lorryZ: number): number {
  if (!path) {
    const count = Math.ceil((restZ - startZ) / PATH_STEP) + 1;
    path = Float32Array.from({ length: count }, (_, i) => {
      const z = startZ + i * PATH_STEP;
      return topBrushHeight(z < 0 ? z : 0);
    });
    const drop = CLIMB * PATH_STEP;
    for (let i = 1; i < count; i += 1) path[i] = Math.max(path[i], path[i - 1] - drop);
    for (let i = count - 2; i >= 0; i -= 1) path[i] = Math.max(path[i], path[i + 1] - drop);
  }
  const at = Math.max(0, Math.min(path.length - 1.001, (lorryZ - startZ) / PATH_STEP));
  const i = Math.floor(at);
  return path[i] + (path[i + 1] - path[i]) * (at - i);
}

export interface WashRound {
  /** Lorry's middle along the lane, and its speed (+ is towards the gate). */
  lorryZ: number;
  speed: number;
  /** Angle its wheels have turned. */
  roll: number;
  /** 0 to 1: road lamps, reversing lamps, and the green (else red) at the way in. */
  driving: number;
  reversing: number;
  green: number;
  /** 0 to 1: how fast the brushes turn, and their angle. */
  spin: number;
  brushAngle: number;
  /** Shafts: the side brushes' distance from the middle, the top brush's height. */
  sideX: number;
  topY: number;
  /** Water through each arch, and over the brushes, 0 to 1. */
  preRinse: number;
  wash: number;
  rinse: number;
  /** Road dirt still on the lorry, 1 before the wash. */
  dirt: number;
  /** Water lying on the pad, and running off the lorry. */
  floor: number;
  drip: number;
}

export const createWashRound = (): WashRound => ({
  lorryZ: restZ,
  speed: 0,
  roll: 0,
  driving: 0,
  reversing: 0,
  green: 0,
  spin: 0,
  brushAngle: 0,
  sideX: SIDE_BRUSH.idleX,
  topY: TOP_BRUSH.idleY,
  preRinse: 0,
  wash: 0,
  rinse: 0,
  dirt: 1,
  floor: 0,
  drip: 0,
});

export const lorryAtRest = ({ lorryZ }: WashRound): boolean => lorryZ > restZ - 0.01;

/** 0 to 1 while any of the lorry is within `margin` of a place in the lane. */
const under = (lorryZ: number, z: number, margin: number, ease: number) => {
  const beyond = Math.abs(z - lorryZ) - LORRY.halfLength;
  return smooth((margin + ease - beyond) / ease);
};

const SPIN_SECONDS = 4;
/** The integral of `smooth` from 0: how far a run-up of one second has turned. */
const runUp = (t: number) => {
  const c = Math.max(0, t);
  return c < 1 ? c ** 3 - c ** 4 / 2 : c - 0.5;
};
const SPIN_START = WASH_TIMES.forward - SPIN_SECONDS;
const SPIN_STOP = WASH_TIMES.done - FORWARD.ease;
/** Whole turns in a round, about 1.1 a second: slow enough to be soft, and to be followed. */
const BRUSH_TURNS = Math.round(1.1 * (SPIN_STOP - SPIN_START));
const DRY_SECONDS = 70;

/** Where everything is `seconds` into the round. Fills and returns `out`. */
export function washRound(seconds: number, out: WashRound): WashRound {
  const T = WASH_TIMES;
  const t = ((seconds % T.round) + T.round) % T.round;
  const back = covered(t - T.reverse, REVERSE);
  const on = covered(t - T.forward, FORWARD);
  out.lorryZ = restZ - back + on;
  const sampled = 0.05;
  out.speed =
    (covered(t + sampled - T.forward, FORWARD) -
      covered(t - sampled - T.forward, FORWARD) -
      covered(t + sampled - T.reverse, REVERSE) +
      covered(t - sampled - T.reverse, REVERSE)) /
    (2 * sampled);
  out.roll = (out.lorryZ - restZ) / LORRY.wheelRadius;
  out.driving = smooth((t - T.warn) / 0.4) * smooth((T.round - 1 - t) / 0.4);
  out.reversing = smooth((t - T.warn) / 0.3) * smooth((T.wait + 0.3 - t) / 0.3);

  // The brushes run up while the lorry waits, and down once its tail is clear.
  const passed = out.lorryZ - LORRY.halfLength;
  const washing = t > T.wait && t < T.round;
  out.spin =
    smooth((t - SPIN_START) / SPIN_SECONDS) * smooth((SPIN_STOP + SPIN_SECONDS - t) / SPIN_SECONDS);
  out.green =
    t > T.forward - 1.5 && passed < TRUCK_WASH.halfLength ? smooth((t - T.forward + 1.5) / 0.3) : 0;
  // The angle is the integral of the spin, and whole turns, so it never jumps.
  out.brushAngle =
    (Math.PI *
      2 *
      BRUSH_TURNS *
      SPIN_SECONDS *
      (runUp((t - SPIN_START) / SPIN_SECONDS) - runUp((t - SPIN_STOP) / SPIN_SECONDS))) /
    (SPIN_STOP - SPIN_START);

  // Side brushes close on the lorry once its nose has reached them, cab then box.
  const nose = sideBrushZ - out.lorryZ;
  const onCab = smooth((LORRY.halfLength + 0.15 - nose) / 0.7);
  const onBox = smooth((1.62 + 0.45 - nose) / 0.5);
  const tail = smooth((nose + LORRY.halfLength + 0.35) / 0.7);
  const reach = SIDE_BRUSH.radius - BITE;
  const contact = 1.05 + reach + (LORRY.halfWidth - 1.05) * onBox;
  const closed = washing ? onCab * tail * out.spin : 0;
  out.sideX = SIDE_BRUSH.idleX + (contact - SIDE_BRUSH.idleX) * closed;

  // The top brush comes down on the cab, climbs the box, and lifts off behind.
  const roll = washing ? topBrushPath(out.lorryZ) : 0;
  const near = washing ? under(out.lorryZ, topBrushZ, 0.1, 0.9) * out.spin : 0;
  const low = Math.max(roll, 2.86);
  out.topY = TOP_BRUSH.idleY + (Math.min(low, TOP_BRUSH.idleY) - TOP_BRUSH.idleY) * near;

  const wet = washing ? out.spin : 0;
  out.preRinse = wet * under(out.lorryZ, preRinseZ, 0.25, 0.4);
  out.wash = wet * under(out.lorryZ, (sideBrushZ + topBrushZ) / 2, 0.6, 0.6);
  out.rinse = wet * under(out.lorryZ, rinseZ, 0.25, 0.4);

  // The brushes take the dirt off as the lorry goes by; the road puts it back.
  const washed = smooth(
    (out.lorryZ - (sideBrushZ - LORRY.halfLength)) / (2 * LORRY.halfLength + 2)
  );
  if (t >= T.forward) out.dirt = 1 - 0.94 * washed;
  else out.dirt = 0.06 + 0.94 * smooth(t / T.warn);
  const wetting = washing ? smooth((t - T.forward - 4) / 12) : 0;
  const drying = t >= T.forward ? 1 : 1 - smooth(t / DRY_SECONDS);
  out.floor = t >= T.forward ? Math.max(wetting, 0) : t < T.warn ? drying : 0;
  out.drip =
    t >= T.forward
      ? smooth((out.lorryZ - rinseZ + LORRY.halfLength) / 2)
      : t < T.warn
        ? 1 - smooth(t / 24)
        : 0;
  return out;
}

/** Metres beside and ahead of the lorry that must be clear of anyone. */
const KEEP = { side: 1.0, ahead: 4.5, brush: 3.2 } as const;

/**
 * Whether somebody at a world point must be waited for. Anyone inside the
 * wash holds the whole round, moving or not; otherwise only the way ahead does.
 */
export function inLorryWay(round: WashRound, x: number, z: number): boolean {
  const across = Math.abs(x - TRUCK_WASH.x);
  const along = z - TRUCK_WASH.z;
  if (across > LORRY.halfWidth + KEEP.side) return false;
  if (round.spin > 0 && Math.abs(along) < TRUCK_WASH.halfLength + KEEP.brush * 0.25) return true;
  if (round.speed === 0 && round.driving === 0) return false;
  const ahead = along - round.lorryZ;
  const forwards = round.speed > 0 || round.green > 0;
  return forwards
    ? ahead > -LORRY.halfLength && ahead < LORRY.halfLength + KEEP.ahead
    : ahead < LORRY.halfLength && ahead > -LORRY.halfLength - KEEP.ahead;
}
