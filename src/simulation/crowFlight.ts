/**
 * The crow on the scarecrow's hat, and what it does about a combine.
 *
 * It sits until a machine or a walker comes close, goes up and round over the
 * field while they are there, and comes back down to the hat when they have
 * gone. Every place in the air follows from which part of the flight it is in
 * and how many seconds old that is, so a held game holds it on the wing.
 * Metres in the scarecrow's own frame, y up, seconds of the farm's clock.
 */
export type CrowMode = 'perch' | 'up' | 'round' | 'down';

export interface CrowState {
  mode: CrowMode;
  age: number;
  /** Bearing on the round it joined at, and where it left it. */
  from: number;
  leave: number;
  /** How high it was on the round as it left it. */
  height: number;
  /** Seconds since anything was close. */
  quiet: number;
}
export const createCrow = (): CrowState => ({
  mode: 'perch',
  age: 0,
  from: 0,
  leave: 0,
  height: ROUND.y,
  quiet: 99,
});

export const CROW_PERCH = { x: 0.2, y: 3.018, z: 0 } as const;
export const CROW_UP = 3.1;
export const CROW_DOWN = 4.2;
const ROUND = { x: 0.6, y: 8.6, z: -0.4, radius: 7.6, speed: 6.4 } as const;
const SPIN = ROUND.speed / ROUND.radius;
const roundHeight = (age: number) => ROUND.y + 0.5 * Math.sin(age * 0.6);
/** It has seen enough of you at the first distance, and feels safe again past the second. */
export const CROW_NEAR = 5.2;
export const CROW_CLEAR = 8.5;

/** `gap` is metres to the nearest machine or walker; `bearing` the way to it, as `atan2(x, z)`. */
export function stepCrow(crow: CrowState, seconds: number, gap: number, bearing: number): void {
  if (!(seconds > 0)) return;
  crow.age += seconds;
  crow.quiet = gap < CROW_CLEAR ? 0 : crow.quiet + seconds;
  if (crow.mode === 'perch') {
    if (gap < CROW_NEAR) {
      crow.mode = 'up';
      crow.age = 0;
      // Off the far side of the hat, and on to the round a little further along.
      crow.from = bearing + Math.PI - 0.7;
    }
  } else if (crow.mode === 'up') {
    if (crow.age >= CROW_UP) {
      crow.mode = 'round';
      crow.age -= CROW_UP;
    }
  } else if (crow.mode === 'round') {
    if (crow.quiet > 3 && crow.age > 5) {
      crow.leave = crow.from + crow.age * SPIN;
      crow.height = roundHeight(crow.age);
      crow.mode = 'down';
      crow.age = 0;
    }
  } else if (crow.age >= CROW_DOWN) {
    // Somebody close again by now sends it straight up from the hat.
    crow.mode = 'perch';
    crow.age -= CROW_DOWN;
  }
}

/** Straight to what the moment asks, for a first look or a jump in time. */
export function settleCrow(crow: CrowState, gap: number, seed: number): void {
  const near = gap < CROW_NEAR;
  crow.mode = near ? 'round' : 'perch';
  crow.age = near ? 2 + ((Math.abs(Math.sin(seed * 12.9898)) * 43758.5453) % 9) : 0;
  crow.from = 0;
  crow.leave = 0;
  crow.quiet = near ? 0 : 99;
}

export interface CrowPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up, and rolled into the turn. */
  climb: number;
  bank: number;
  /** 0 folded on the perch, 1 stretched out on the air. */
  open: number;
  /** Wings up (+) and down (-), in radians at the shoulder. */
  flap: number;
}
export const createCrowPose = (): CrowPose => ({
  x: CROW_PERCH.x,
  y: CROW_PERCH.y,
  z: CROW_PERCH.z,
  yaw: 0,
  climb: 0,
  bank: 0,
  open: 0,
  flap: 0,
});

const ease = (value: number, from: number, to: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Where it is `age` seconds into this part of its flight. */
function place(crow: CrowState, age: number, out: { x: number; y: number; z: number }) {
  const { mode } = crow;
  if (mode === 'perch') {
    out.x = CROW_PERCH.x;
    out.y = CROW_PERCH.y;
    out.z = CROW_PERCH.z;
    return;
  }
  if (mode === 'round') {
    const at = crow.from + age * SPIN;
    out.x = ROUND.x + Math.sin(at) * ROUND.radius;
    out.z = ROUND.z + Math.cos(at) * ROUND.radius;
    out.y = roundHeight(age);
    return;
  }
  const up = mode === 'up';
  const at = up ? crow.from : crow.leave;
  const T = up ? CROW_UP : CROW_DOWN;
  const t = Math.max(0, Math.min(1, age / T));
  const sin = Math.sin(at),
    cos = Math.cos(at);
  const cx = ROUND.x + sin * ROUND.radius,
    cz = ROUND.z + cos * ROUND.radius;
  // Both ends meet the round at its own speed, and the hat at a hop.
  const ax = cos * ROUND.speed,
    az = -sin * ROUND.speed;
  const h1 = t * t * (3 - 2 * t),
    h0 = 1 - h1,
    d0 = t * (1 - t) * (1 - t) * T,
    d1 = -t * t * (1 - t) * T;
  if (up) {
    out.x = h0 * CROW_PERCH.x + h1 * cx + d0 * sin * 2.4 + d1 * ax;
    out.z = h0 * CROW_PERCH.z + h1 * cz + d0 * cos * 2.4 + d1 * az;
    out.y = h0 * CROW_PERCH.y + h1 * ROUND.y + d0 * 2.6 + d1 * 0.3;
  } else {
    // Swoops a little under the hat and rises on to it with its wings held up.
    out.x = h1 * CROW_PERCH.x + h0 * cx + d0 * ax - d1 * sin * 1.6;
    out.z = h1 * CROW_PERCH.z + h0 * cz + d0 * az - d1 * cos * 1.6;
    out.y = h1 * CROW_PERCH.y + h0 * crow.height - d0 * 0.4 + d1 * 0.9;
  }
}

const before = { x: 0, y: 0, z: 0 },
  after = { x: 0, y: 0, z: 0 };

/** `rest` is the yaw it sits at. */
export function sampleCrow(crow: CrowState, rest: number, out: CrowPose): CrowPose {
  place(crow, crow.age, out);
  out.yaw = rest;
  out.climb = out.bank = out.open = out.flap = 0;
  if (crow.mode === 'perch') return out;
  const step = 0.05;
  place(crow, crow.age - step, before);
  place(crow, crow.age + step, after);
  const vx = after.x - before.x,
    vy = after.y - before.y,
    vz = after.z - before.z,
    level = Math.hypot(vx, vz);
  const heading = level > 1e-6 ? Math.atan2(vx, vz) : rest;
  const { age, mode } = crow;
  // Leaves and lands facing the way it sits.
  const flies =
    mode === 'up' ? ease(age, 0, 0.45) : mode === 'down' ? 1 - ease(age, 3.5, CROW_DOWN) : 1;
  out.yaw = rest + wrap(heading - rest) * flies;
  out.climb = Math.atan2(vy, Math.max(level, 0.02)) * 0.7 * flies;
  out.open =
    mode === 'up' ? ease(age, 0, 0.22) : mode === 'down' ? 1 - ease(age, 3.95, CROW_DOWN) : 1;
  out.bank =
    mode === 'round'
      ? 0.42
      : mode === 'up'
        ? 0.42 * ease(age, 1.4, CROW_UP)
        : 0.42 * (1 - ease(age, 0, 1.6));
  // Rows hard going up, rows and rests on the round, holds its wings out coming down.
  let depth = 1,
    rate = 4.6;
  if (mode === 'round') {
    depth = 0.16 + 0.84 * ease(Math.sin(age * 1.15), -0.35, 0.15);
    rate = 3.6;
  } else if (mode === 'down') {
    depth = 0.12 + 0.88 * ease(age, 2.9, 3.4);
    rate = 5;
  }
  out.flap = (Math.sin(age * rate * Math.PI * 2) * 0.72 + 0.12) * depth * out.open;
  return out;
}
