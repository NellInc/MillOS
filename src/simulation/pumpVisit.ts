/**
 * WHOEVER STOPS FOR PETROL (art entry D7), second by second: engine off, door
 * open, out, fill up, in to pay, back, and away. Pure numbers for one hand on
 * the clock; the car always stands on `PUMP_STAND`, so places are in world
 * metres. The nozzle is never out of its holster while they are away from it.
 */
import { PUMP_STAND } from '../constants/valleyTrafficLayout';

type Spot = readonly [x: number, z: number];

/** Where the petrol goes in, and where the pump's hose leaves it. */
export const FILLER = { x: PUMP_STAND.x + 0.2, y: 0.8, z: PUMP_STAND.z + 0.74 } as const;
export const PUMP_NOZZLE = { x: -81.66, y: 1.02, z: 138.72 } as const;
export const PUMP_SWIVEL = { x: -81.66, y: 1.5, z: 138.8 } as const;
/** Just clear of the open door, by the back wheel. */
const OUT: Spot = [PUMP_STAND.x - 0.62, PUMP_STAND.z + 1.26];
/** The hose passes on their right, so they stand west of it and never in it. */
const FILLING: Spot = [PUMP_STAND.x - 0.1, PUMP_STAND.z + 1.08];
const AT_PUMP: Spot = [PUMP_NOZZLE.x + 0.22, PUMP_NOZZLE.z - 0.38];
/** Between the pump's own nozzle and the car, past the bonnet, round the shop's corner and in at its open door. */
const TO_SHOP: readonly Spot[] = [
  AT_PUMP,
  [-84.9, 138.36],
  [-89.6, 138.02],
  [-91.9, 140.4],
  [-91.9, 145.1],
  [-93.2, 146.5],
  [-96.1, 146.5],
  [-97, 145.7],
  [-97, 143.2],
];
const PACE = 1.28;

export interface PumpVisit {
  /** 0 shut, 1 open. */
  door: number;
  /** Behind the wheel, as part of the car. */
  driving: boolean;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  /** 1 on the car's seat, 0 on their feet; evenly in between. */
  sitting: number;
  /** The nozzle: 0 in its cradle, 1 in the car. */
  carried: number;
  /** 1 while the right hand is on it. */
  hand: number;
  /** The flap on the car's wing. */
  flap: boolean;
  /** At the counter with something to do. */
  busy: boolean;
}
export const createPumpVisit = (): PumpVisit => ({
  door: 0,
  driving: true,
  x: 0,
  z: 0,
  yaw: 0,
  speed: 0,
  sitting: 0,
  carried: 0,
  hand: 0,
  flap: false,
  busy: false,
});

const ease = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
const turnTo = (from: number, to: number, t: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * ease(t);

const lengths = TO_SHOP.map((spot, i) =>
  i ? Math.hypot(spot[0] - TO_SHOP[i - 1][0], spot[1] - TO_SHOP[i - 1][1]) : 0
);
const SHOP_WALK = lengths.reduce((a, b) => a + b, 0);

/** The facing at the wheel: the bonnet points west. */
const AHEAD = -Math.PI / 2;
/** Facing the filler, and facing the pump. */
const TO_CAR = Math.PI;
const TO_PUMP = 0;
/** A quarter turned to the filler. */
const TO_FILLER = Math.PI - 0.45;

const T = (() => {
  const doorOpens = 1.3;
  const standsUp = 2.5;
  const steps = standsUp + 2.1;
  const doorShuts = steps + 1.2;
  const toPump = doorShuts + 1.4;
  const takes = toPump + 1.1;
  const fills = takes + 2.2;
  const filled = fills + 17;
  const hangsUp = filled + 1.8;
  const off = hangsUp + 1.2;
  const inShop = off + SHOP_WALK / PACE;
  const paid = inShop + 6;
  const back = paid + SHOP_WALK / PACE;
  const opensAgain = back + 1.2;
  const sits = opensAgain + 1.3;
  const shutsAgain = sits + 2.1;
  const away = shutsAgain + 2.4;
  return {
    doorOpens,
    standsUp,
    steps,
    doorShuts,
    toPump,
    takes,
    fills,
    filled,
    hangsUp,
    off,
    inShop,
    paid,
    back,
    opensAgain,
    sits,
    shutsAgain,
    away,
  };
})();
/** From stopping to driving off, in seconds of the standard pace. */
export const PUMP_VISIT_SECONDS = T.away;
export const PUMP_VISIT_TIMES = T;

/** A step or two between two spots, at a walk, looking where they end up. */
function shift(out: PumpVisit, a: Spot, b: Spot, t: number, from: number, to: number) {
  const u = ease(t);
  out.x = a[0] + (b[0] - a[0]) * u;
  out.z = a[1] + (b[1] - a[1]) * u;
  out.yaw = turnTo(from, to, t);
}

/** Along the way to the shop, or back from it. */
function walk(out: PumpVisit, metres: number, back: boolean) {
  let left = back ? SHOP_WALK - metres : metres;
  let i = 1;
  while (i < TO_SHOP.length - 1 && left > lengths[i]) left -= lengths[i++];
  const [ax, az] = TO_SHOP[i - 1];
  const [bx, bz] = TO_SHOP[i];
  const t = Math.min(1, Math.max(0, left / lengths[i]));
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  const sign = back ? -1 : 1;
  const yaw = Math.atan2((bx - ax) * sign, (bz - az) * sign);
  // Turn over the last and first half metre round each corner.
  const near = 0.45;
  const forward = back ? i - 1 : i + 1;
  const behind = back ? i + 1 : i - 1;
  const ahead = back ? left : lengths[i] - left;
  const since = lengths[i] - ahead;
  const facing = (j: number, k: number) =>
    Math.atan2(TO_SHOP[k][0] - TO_SHOP[j][0], TO_SHOP[k][1] - TO_SHOP[j][1]);
  out.yaw = yaw;
  if (ahead < near) {
    const next = back
      ? forward > 0
        ? facing(forward, forward - 1)
        : TO_CAR
      : forward < TO_SHOP.length
        ? facing(i, forward)
        : yaw;
    out.yaw = turnTo(yaw, next, 0.5 * (1 - ahead / near));
  } else if (since < near) {
    const last = back
      ? behind < TO_SHOP.length
        ? facing(behind, i)
        : yaw
      : behind > 0
        ? facing(behind - 1, behind)
        : TO_PUMP;
    out.yaw = turnTo(yaw, last, 0.5 * (1 - since / near));
  }
  out.speed = PACE;
}

export function samplePumpVisit(seconds: number, out: PumpVisit): PumpVisit {
  const t = seconds;
  out.speed = 0;
  out.sitting = 0;
  out.busy = false;
  out.driving = t < T.doorOpens - 0.1 || t > T.shutsAgain + 1.05;
  // It goes across in the hand that takes it: with the walk, there and back.
  out.carried =
    ease((t - T.takes - 1.1) / (T.fills - T.takes - 1.1)) * (1 - ease((t - T.filled) / 1.1));
  out.hand = ease((t - T.takes - 0.1) / 0.8) * (1 - ease((t - T.filled - 1.2) / 0.6));
  out.flap = t > T.toPump - 0.6 && t < T.filled + 0.5;
  const opening = ease((t - T.doorOpens) / 1.1) * (1 - ease((t - T.doorShuts) / 0.9));
  const again = ease((t - T.opensAgain) / 1.1) * (1 - ease((t - T.shutsAgain) / 0.95));
  out.door = Math.max(opening, again);

  if (t < T.standsUp || t >= T.shutsAgain) {
    [out.x, out.z] = OUT;
    out.yaw = AHEAD;
    out.sitting = 1;
  } else if (t < T.steps) {
    [out.x, out.z] = OUT;
    out.yaw = AHEAD;
    out.sitting = 1 - Math.min(1, (t - T.standsUp) / 2);
  } else if (t < T.toPump) {
    // Round the end of the door, which shuts behind them.
    const u = (t - T.steps) / (T.toPump - T.steps);
    shift(out, OUT, FILLING, u * 1.6, AHEAD, TO_FILLER);
    out.speed = u < 0.62 ? 0.7 : 0;
  } else if (t < T.takes) {
    const u = (t - T.toPump) / (T.takes - T.toPump);
    shift(out, FILLING, AT_PUMP, u, TO_FILLER, TO_PUMP);
    out.speed = 0.75;
  } else if (t < T.takes + 1.1) {
    [out.x, out.z] = AT_PUMP;
    out.yaw = TO_PUMP;
  } else if (t < T.fills) {
    const u = (t - T.takes - 1.1) / (T.fills - T.takes - 1.1);
    shift(out, AT_PUMP, FILLING, u, TO_PUMP, TO_FILLER);
    out.speed = 0.75;
  } else if (t < T.filled) {
    [out.x, out.z] = FILLING;
    out.yaw = TO_FILLER;
  } else if (t < T.hangsUp) {
    const u = (t - T.filled) / 1.1;
    shift(out, FILLING, AT_PUMP, u, TO_FILLER, TO_PUMP);
    out.speed = u < 1 ? 0.75 : 0;
  } else if (t < T.off) {
    [out.x, out.z] = AT_PUMP;
    out.yaw = turnTo(TO_PUMP, AHEAD, (t - T.hangsUp - 0.4) / 0.8);
  } else if (t < T.inShop) walk(out, (t - T.off) * PACE, false);
  else if (t < T.paid) {
    // At the counter, a step inside, facing the till.
    [out.x, out.z] = TO_SHOP[TO_SHOP.length - 1];
    out.yaw = turnTo(TO_CAR, t < T.paid - 1 ? TO_CAR + 0.7 : 0, (t - T.inShop) / 0.7);
    if (t > T.paid - 1) out.yaw = turnTo(TO_CAR + 0.7, TO_PUMP, t - T.paid + 1);
    out.busy = t > T.inShop + 1.2 && t < T.paid - 1.4;
  } else if (t < T.back) walk(out, (t - T.paid) * PACE, true);
  else if (t < T.sits) {
    const u = (t - T.back) / 1.3;
    shift(out, AT_PUMP, OUT, u, Math.PI / 2, AHEAD);
    out.speed = u < 1 ? 0.7 : 0;
  } else {
    [out.x, out.z] = OUT;
    out.yaw = AHEAD;
    out.sitting = Math.min(1, (t - T.sits) / 2);
  }
  return out;
}
