/**
 * How a bird of a flock holds itself (art entry G2), worked out from where it
 * is now and where it will be a moment later. Nothing here remembers anything:
 * the same clock always gives the same picture. Plain numbers, no three.js.
 */

export interface BirdPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up, and leaning to the left, are positive. Radians. */
  pitch: number;
  roll: number;
  /** The wing at the shoulder, radians, and how far its tip bends up from there, -1 to 1. */
  wing: number;
  tip: number;
  /** 1 on its feet with the wings shut, 0 in the air. */
  stand: number;
  flare: number;
  peck: number;
  stride: number;
  thrust: number;
  turn: number;
}
export const createBirdPose = (): BirdPose => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  wing: 0,
  tip: 0,
  stand: 1,
  flare: 0,
  peck: 0,
  stride: 0,
  thrust: 0,
  turn: 0,
});

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** A repeatable 0 to 1 from two whole numbers. */
export const chance = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** From 0 to 1 with no jolt at either end. */
export const smoother = (t: number): number => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
export const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** How one kind of bird flies. */
export interface Wingbeat {
  /** Beats a second in steady flight, and how much of it is spent gliding. */
  readonly beats: number;
  readonly glide: number;
  /** Radians the wing swings either side of level in steady flight. */
  readonly swing: number;
  /** How hard it leans into a turn. */
  readonly lean: number;
}
export const WINGBEAT = {
  pigeon: { beats: 5.4, glide: 0.2, swing: 0.72, lean: 1 },
  rook: { beats: 3.3, glide: 0.26, swing: 0.62, lean: 0.8 },
  gull: { beats: 2.7, glide: 0.45, swing: 0.5, lean: 0.95 },
} as const satisfies Record<string, Wingbeat>;

/** Seconds between the three places a pose is read from. */
export const AIR_STEP = 0.09;
/** The last of the three is this much later than the first. */
export const AIR_FAR = 0.6;
/** A bird on its feet is drawn from the ground up, one in the air from its middle. */
const MIDDLE = 0.15;
const G = 9.81;

/**
 * Writes the pose of a bird in the air. `now`, `soon` and `later` are its place
 * at t, t + AIR_STEP and t + AIR_FAR; `gone` and `left` the seconds since it
 * took off and until it is down; `from` and `to` the ways it faces on its feet;
 * `off` and `on` roughly the way it flies as it leaves and as it comes in.
 */
export function flyingPose(
  out: BirdPose,
  now: Point3,
  soon: Point3,
  later: Point3,
  kind: Wingbeat,
  seed: number,
  t: number,
  gone: number,
  left: number,
  from: number,
  to: number,
  off = from,
  on = to
): BirdPose {
  // Climbing nearly straight up it faces where it will be going, not its last drift.
  const rough = Math.hypot(soon.x - now.x, soon.z - now.z) / AIR_STEP;
  const firm = smoother((rough - 1.5) / 5);
  const bias = ((1 - firm) * AIR_STEP) / AIR_FAR;
  const dx = (soon.x - now.x) * firm + (later.x - now.x) * bias,
    dz = (soon.z - now.z) * firm + (later.z - now.z) * bias;
  const level = Math.hypot(dx, dz);
  const heading = level > 1e-4 ? Math.atan2(dx, dz) : from;
  const bend = wrap(Math.atan2(later.x - soon.x, later.z - soon.z) - heading) / (AIR_FAR / 2);
  const speed = level / AIR_STEP;
  const up = smoother(gone / 0.28),
    down = smoother(left / 0.34);
  const flying = Math.min(up, down);
  out.stand = 1 - flying;
  out.x = now.x;
  out.y = now.y + MIDDLE * flying;
  out.z = now.z;
  // It turns to where it is going in the first beats, and to how it will stand in the last.
  const leaving = gone < left;
  const rest = leaving ? from : to;
  // By way of `off` or `on`, so that it never changes its mind half way round.
  const by = leaving ? off : on;
  out.yaw =
    rest + (wrap(by - rest) + wrap(heading - by)) * smoother(leaving ? gone / 0.8 : left / 0.8);
  const climb = Math.atan2(soon.y - now.y, Math.max(level, 0.05));
  const flare = smoother(1 - left / 1.1);
  out.flare = flare * flying;
  out.pitch = (between(climb * 0.72, -0.42, 0.85) + flare * 0.7) * flying;
  // Banked as much as the turn needs at this speed.
  const bank = Math.atan((speed * bend) / G) * kind.lean;
  out.roll = between(bank, -1.05, 1.05) * smoother(gone / 1.1) * smoother(left / 0.9) * flying;
  // Hard beats to get away, to climb and to stop; steady ones between, with short glides.
  const effort = clamp01(
    Math.max(1 - smoother(gone / 2), 1 - smoother(left / 1.5), (climb - 0.15) * 1.6)
  );
  const beats =
    kind.beats * t + 0.45 * kind.beats * (1 - Math.exp(-Math.max(gone, 0) / 1.1)) + seed * 9;
  const spell = (t * 0.29 + seed * 5) % 1;
  const still = 1 - kind.glide;
  const glide = (1 - effort) * smoother((spell - still) / 0.05) * smoother((1 - spell) / 0.05);
  const beat = Math.sin(beats * Math.PI * 2),
    after = Math.sin(beats * Math.PI * 2 - 1.05);
  const reach = kind.swing * (1 + 0.5 * effort);
  out.wing = ((beat * reach + 0.14) * (1 - glide) + 0.2 * glide) * flying;
  out.tip = (after * (0.55 + 0.3 * effort) * -1 * (1 - glide) + 0.12 * glide) * flying;
  out.peck = out.stride = out.turn = 0;
  // Head out of its shoulders just before it goes.
  out.thrust = 0;
  return out;
}

/** Metres a bird wanders from where it came down, and the seconds of one step-and-peck. */
const WANDER = 0.42;
const SPELL = 2.3;
const WALK = 0.44;
/** Metres of ground one pair of steps covers. */
const PACES = 0.11;

/** Where a feeding bird has got to after `t` seconds on the ground, from where it landed. */
export function wander(i: number, t: number, out: { x: number; z: number }, reach = WANDER) {
  const n = Math.floor(t / SPELL);
  const spot = (k: number, axis: number) =>
    k <= 0 ? 0 : (chance(i * 31 + k, axis) - 0.5) * 2 * reach;
  const w = smoother((t / SPELL - n) / WALK);
  out.x = spot(n, 21) + (spot(n + 1, 21) - spot(n, 21)) * w;
  out.z = spot(n, 22) + (spot(n + 1, 22) - spot(n, 22)) * w;
  return out;
}

const here = { x: 0, z: 0 },
  next = { x: 0, z: 0 },
  start = { x: 0, z: 0 };
const headed = (i: number, n: number, first: number, reach: number) => {
  if (n < 0) return first;
  wander(i, n * SPELL, start, reach);
  wander(i, (n + 1) * SPELL, next, reach);
  return Math.atan2(next.x - start.x, next.z - start.z);
};

/** Which way it faces after `t` seconds on the ground. */
export function wanderYaw(i: number, t: number, first: number, reach = WANDER): number {
  const n = Math.floor(t / SPELL);
  const was = headed(i, n - 1, first, reach);
  return was + wrap(headed(i, n, first, reach) - was) * smoother((t / SPELL - n) / (WALK * 0.4));
}

/**
 * A bird feeding on the ground: a few steps with a nodding head, then two or
 * three pecks. `x` and `z` are where it came down; `t` seconds since then.
 */
export function feedingPose(
  out: BirdPose,
  i: number,
  t: number,
  x: number,
  y: number,
  z: number,
  first: number,
  reach = WANDER
): BirdPose {
  wander(i, t, here, reach);
  const n = Math.floor(t / SPELL),
    u = t / SPELL - n;
  wander(i, n * SPELL, start, reach);
  const walked = Math.hypot(here.x - start.x, here.z - start.z);
  const steps = (walked / PACES) * Math.PI * 2;
  const walking = smoother(u / 0.06) * smoother((WALK - u) / 0.06);
  out.x = x + here.x;
  out.y = y;
  out.z = z + here.z;
  out.yaw = wanderYaw(i, t, first, reach);
  out.pitch = out.roll = out.wing = out.tip = out.flare = 0;
  out.stand = 1;
  out.stride = Math.sin(steps) * walking;
  out.thrust = Math.cos(steps * 2) * 0.55 * walking;
  // Pecks after the walk; now and then it only stands and looks round.
  const looks = chance(i * 17 + n, 5) > 0.78;
  const p = clamp01((u - WALK) / (1 - WALK));
  const pecks = 1 + Math.floor(chance(i * 13 + n, 6) * 2.4);
  const bob = 0.5 - 0.5 * Math.cos(p * pecks * Math.PI * 2);
  out.peck = looks ? 0 : smoother(p / 0.08) * smoother((1 - p) / 0.08) * bob ** 0.7;
  out.turn = looks ? Math.sin(p * Math.PI) * (chance(i + n, 7) > 0.5 ? 0.9 : -0.9) : 0;
  return out;
}

/** A bird sitting: it looks about, shifts its feet and draws its neck in to doze. */
export function sittingPose(
  out: BirdPose,
  i: number,
  t: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  asleep = false
): BirdPose {
  const every = 3.1 + 2.6 * chance(i, 9);
  const s = t / every + 7 * chance(i, 10);
  const n = Math.floor(s),
    u = s - n;
  const at = (k: number) => {
    const c = chance(i * 7 + k, 11);
    return c < 0.4 ? 0 : (c - 0.7) * 3;
  };
  const w = smoother(u / 0.09);
  out.x = x;
  out.y = y;
  out.z = z;
  out.yaw = yaw;
  out.pitch = out.roll = out.wing = out.tip = out.flare = out.stride = out.peck = 0;
  out.stand = 1;
  out.turn = asleep ? 0.55 * (chance(i, 12) > 0.5 ? 1 : -1) : at(n) + (at(n + 1) - at(n)) * w;
  const dozes = chance(i, 13) > 0.55;
  out.thrust = asleep ? -1 : dozes ? -0.75 : -0.1;
  // Now and then it preens.
  if (!asleep && chance(i * 5 + n, 14) > 0.88)
    out.peck = 0.42 * Math.sin(Math.PI * u) * (0.75 + 0.25 * Math.cos(u * 60));
  return out;
}
