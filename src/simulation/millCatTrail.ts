/**
 * How a cat covers ground: a way laid over the floor, the speed it takes at each
 * place, and the exact spot of every footfall.
 *
 * All of it is worked out once, when the trail is laid. Asking where the cat is
 * then costs two look-ups, and a paw on the ground stays on one point of the
 * world from the moment it lands to the moment it lifts, whatever the frame rate.
 */
export type GroundPoint = readonly [x: number, z: number];
/** Where the floor changes height: metres along the trail, and the height from there on. */
export type FloorStep = readonly [along: number, y: number];

/** Where each paw stands against the middle of the cat: to its left, and ahead. */
export const STANCE: readonly (readonly [number, number])[] = [
  [0.036, 0.094],
  [-0.036, 0.094],
  [0.038, -0.158],
  [-0.038, -0.158],
];
/** Standard-pace speeds in metres a second: a stroll, and the trot of a cat with somewhere to be. */
const STROLL = 0.72;
const TROT = 1.85;
const GAIN = 0.85;
/** It strolls this far from either end of a trail, and on stairs. */
const NEAR = 3.2;
const STAIRS = 0.62;
/** The going of the canal bridge's steps, the only flight on the round. */
const TREAD = 0.36;

/** The order the paws fall in: hind left, front left, hind right, front right, or the two diagonals. */
const WALK_ORDER = [0.25, 0.75, 0, 0.5];
const TROT_ORDER = [0.25, 0.75, -0.25, 0.25];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const ease = (t: number) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};

export interface Trail {
  metres: number;
  seconds: number;
  /** Points every `GRAIN` metres: x and z. */
  line: Float32Array;
  /** Seconds at each grain, and how far through its strides the cat is there. */
  time: Float32Array;
  phase: Float32Array;
  trot: Float32Array;
  floor: readonly FloorStep[];
  /** For each paw, its footfalls in order: where the cat's middle is over it, and from where to where it is down. */
  falls: Float32Array[];
}
const GRAIN = 0.05;

/** Corners rounded, then a point every `GRAIN` metres. */
function layLine(way: readonly GroundPoint[]): Float32Array {
  const dense: number[] = [way[0][0], way[0][1]];
  const push = (x: number, z: number) => dense.push(x, z);
  for (let i = 1; i < way.length; i += 1) {
    const [bx, bz] = way[i];
    if (i === way.length - 1) {
      push(bx, bz);
      break;
    }
    const [ax, az] = way[i - 1];
    const [cx, cz] = way[i + 1];
    const before = Math.hypot(bx - ax, bz - az);
    const after = Math.hypot(cx - bx, cz - bz);
    const r = Math.min(1.5, before * 0.48, after * 0.48);
    const [px, pz] = [bx + ((ax - bx) / before) * r, bz + ((az - bz) / before) * r];
    const [qx, qz] = [bx + ((cx - bx) / after) * r, bz + ((cz - bz) / after) * r];
    for (let k = 0; k <= 24; k += 1) {
      const t = k / 24;
      const [u, v, w] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      push(px * u + bx * v + qx * w, pz * u + bz * v + qz * w);
    }
  }
  let metres = 0;
  for (let i = 2; i < dense.length; i += 2)
    metres += Math.hypot(dense[i] - dense[i - 2], dense[i + 1] - dense[i - 1]);
  const count = Math.max(2, Math.round(metres / GRAIN) + 1);
  const line = new Float32Array(count * 2);
  let at = 0;
  let from = 0;
  for (let n = 0; n < count; n += 1) {
    const want = (metres * n) / (count - 1);
    let span = 0;
    for (;;) {
      span = Math.hypot(dense[at + 2] - dense[at], dense[at + 3] - dense[at + 1]);
      if (from + span >= want || at + 4 >= dense.length) break;
      from += span;
      at += 2;
    }
    const t = span ? clamp((want - from) / span, 0, 1) : 0;
    line[n * 2] = dense[at] + (dense[at + 2] - dense[at]) * t;
    line[n * 2 + 1] = dense[at + 1] + (dense[at + 3] - dense[at + 1]) * t;
  }
  return line;
}

/** The first and last falls of a paw made part steps, so it sets out from standing and ends so. */
function squareUp(falls: number[], metres: number): Float32Array {
  const kept: number[] = [];
  for (let i = 0; i < falls.length; i += 3)
    if (falls[i + 2] > 0.01 && falls[i + 1] < metres - 0.01) kept.push(...falls.slice(i, i + 3));
  const last = kept.length - 3;
  if (kept[0] > 0) kept[2] = Math.max(0.02, kept[2] - kept[0]);
  if (kept[last] < metres)
    kept[last + 1] = Math.min(metres - 0.015, kept[last + 1] + metres - kept[last]);
  kept[0] = 0;
  kept[1] = -Infinity;
  kept[last] = metres;
  kept[last + 2] = Infinity;
  for (let i = 3; i < last; i += 3) kept[i] = clamp(kept[i], 0, metres);
  return Float32Array.from(kept);
}

export function layTrail(way: readonly GroundPoint[], floor: readonly FloorStep[]): Trail {
  const line = layLine(way);
  const count = line.length / 2;
  let metres = 0;
  for (let i = 1; i < count; i += 1)
    metres += Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]);
  const grain = metres / (count - 1);

  // Speed: a stroll by either end and on stairs, a trot between, no quicker to change than a cat is.
  const pace = new Float32Array(count);
  const stairs = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const s = i * grain;
    let v = Math.min(s, metres - s) < NEAR ? STROLL : TROT;
    let climb = 0;
    for (const [k, [along, y]] of floor.entries())
      if (k && Math.abs(along - s) < 0.7) climb += Math.abs(y - floor[k - 1][1]);
    stairs[i] = ease((climb - 0.2) / 0.2);
    if (climb > 0.3) v = STAIRS;
    pace[i] = v * v;
  }
  const rise = 2 * GAIN * grain;
  pace[0] = pace[count - 1] = 0.02;
  for (let i = 1; i < count; i += 1) pace[i] = Math.min(pace[i], pace[i - 1] + rise);
  for (let i = count - 2; i >= 0; i -= 1) pace[i] = Math.min(pace[i], pace[i + 1] + rise);
  const time = new Float32Array(count);
  const phase = new Float32Array(count);
  const trot = new Float32Array(count);
  let seconds = 0;
  let turned = 0;
  // On a flight of steps every paw takes one tread at a time.
  const strideAt = (i: number) => {
    const level =
      (0.34 + 0.08 * clamp(Math.sqrt(pace[i]) / STROLL, 0, 1)) * (1 - trot[i]) + 0.67 * trot[i];
    return level + (TREAD - level) * stairs[i];
  };
  for (let i = 0; i < count; i += 1) {
    const v = Math.sqrt(pace[i]);
    trot[i] = ease((v - 0.95) / 0.4);
    if (i) {
      seconds += (2 * grain) / (v + Math.sqrt(pace[i - 1]));
      turned += grain / strideAt(i);
    }
    time[i] = seconds;
    phase[i] = turned;
  }

  const trail: Trail = { metres, seconds, line, time, phase, trot, floor, falls: [] };
  for (let paw = 0; paw < 4; paw += 1) {
    const falls: number[] = [];
    let last = -Infinity;
    // The strides run on past both ends, so the first and last steps are part steps.
    for (let i = -30; i < count + 30; i += 1) {
      const k = clamp(i, 0, count - 1);
      const over = i - k;
      const stride = strideAt(k);
      const order = WALK_ORDER[paw] * (1 - trot[k]) + TROT_ORDER[paw] * trot[k];
      const turn = Math.floor(phase[k] + (over * grain) / stride - order);
      if (last !== -Infinity && turn > last) {
        const duty = 0.62 * (1 - trot[k]) + 0.37 * trot[k] - 0.06 * stairs[k];
        const half = (duty * stride) / 2;
        falls.push(i * grain, i * grain - half, i * grain + half);
      }
      last = turn;
    }
    trail.falls.push(squareUp(falls, metres));
  }
  return trail;
}

/** Metres along the trail after `seconds` on it. */
export function trailMetres(trail: Trail, seconds: number): number {
  const { time } = trail;
  if (seconds <= 0) return 0;
  if (seconds >= trail.seconds) return trail.metres;
  let lo = 0;
  let hi = time.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time[mid] <= seconds) lo = mid;
    else hi = mid;
  }
  const t = (seconds - time[lo]) / (time[hi] - time[lo]);
  return ((lo + t) * trail.metres) / (time.length - 1);
}

/** A table read at a place along the trail. */
export function along(trail: Trail, table: Float32Array, metres: number): number {
  const at = clamp((metres / trail.metres) * (table.length - 1), 0, table.length - 1);
  const i = Math.min(table.length - 2, Math.floor(at));
  return table[i] + (table[i + 1] - table[i]) * (at - i);
}

/** A point of the line; it runs on straight past both ends. */
export function trailPoint(trail: Trail, metres: number, out: [number, number]): [number, number] {
  const { line } = trail;
  const last = line.length / 2 - 1;
  const at = (metres / trail.metres) * last;
  const i = clamp(Math.floor(at), 0, last - 1);
  const t = at - i;
  out[0] = line[i * 2] + (line[i * 2 + 2] - line[i * 2]) * t;
  out[1] = line[i * 2 + 1] + (line[i * 2 + 3] - line[i * 2 + 1]) * t;
  return out;
}

export function floorAt(trail: Trail, metres: number): number {
  const { floor } = trail;
  let y = floor[0][1];
  for (const step of floor) if (step[0] <= metres) y = step[1];
  return y;
}
/** The floor as the body feels it: a kerb is a short rise and a flight of steps a slope. */
export function easyFloorAt(trail: Trail, metres: number): number {
  const { floor } = trail;
  let y = floor[0][1];
  for (let i = 1; i < floor.length; i += 1) {
    const past = (metres - floor[i][0]) / 0.64 + 0.5;
    if (past <= 0) break;
    y += (floor[i][1] - floor[i - 1][1]) * ease(past);
  }
  return y;
}
/** A paw never comes down across the edge of a step. */
function clearOfEdge(trail: Trail, metres: number): number {
  for (let i = 1; i < trail.floor.length; i += 1) {
    const [edge, y] = trail.floor[i];
    if (Math.abs(y - trail.floor[i - 1][1]) < 0.02) continue;
    const off = metres - edge;
    if (Math.abs(off) < 0.045) return edge + (off < 0 ? -0.045 : 0.045);
  }
  return metres;
}

export interface PawPlace {
  x: number;
  y: number;
  z: number;
  /** How far the heel is off the ground, in radians; toes up when it is below zero. */
  lift: number;
  planted: boolean;
}
const _p: [number, number] = [0, 0];
const _q: [number, number] = [0, 0];

function footprint(trail: Trail, paw: number, body: number, out: PawPlace) {
  const [side, ahead] = STANCE[paw];
  const u = clearOfEdge(trail, body + ahead);
  trailPoint(trail, u, _p);
  trailPoint(trail, u + 0.02, _q);
  trailPoint(trail, u - 0.02, _r);
  const dx = _q[0] - _r[0];
  const dz = _q[1] - _r[1];
  const long = Math.hypot(dx, dz) || 1;
  // On the move a cat puts its paws nearly in one line.
  const wide = side * (1 - 0.42 * ease(Math.min(body, trail.metres - body) / 0.4));
  out.x = _p[0] + (dz / long) * wide;
  out.z = _p[1] - (dx / long) * wide;
  out.y = floorAt(trail, u);
}
const _r: [number, number] = [0, 0];
const _next: PawPlace = { x: 0, y: 0, z: 0, lift: 0, planted: true };

/** Where a paw is when the cat's middle is `metres` along. */
export function trailPaw(trail: Trail, paw: number, metres: number, out: PawPlace): PawPlace {
  const falls = trail.falls[paw];
  let k = 0;
  while (k + 3 < falls.length && falls[k + 4] <= metres) k += 3;
  footprint(trail, paw, falls[k], out);
  const off = falls[k + 2];
  // The heel peels up over the last part of the stance.
  const spent = clamp((metres - falls[k]) / (off - falls[k]), 0, 1);
  const held = Math.min(1, Math.min(metres, trail.metres - metres) / 0.15);
  const peel = paw < 2 ? 0.5 : 0.62;
  out.lift = peel * ease((spent - 0.25) / 0.75) * held;
  out.planted = true;
  if (metres <= off) return out;
  footprint(trail, paw, falls[k + 3], _next);
  const reach = Math.hypot(_next.x - out.x, _next.z - out.z);
  if (reach < 1e-4) return out;
  const t = clamp((metres - off) / (falls[k + 4] - off), 0, 1);
  const go = ease(t);
  const step = Math.abs(_next.y - out.y);
  const high = Math.min(0.045, reach * 0.12) + step * 0.42;
  out.x += (_next.x - out.x) * go;
  out.z += (_next.z - out.z) * go;
  out.y += (_next.y - out.y) * ease(t * 1.25) + high * Math.sin(Math.PI * t) ** 0.85;
  out.lift = (peel * ease(1 - t * 1.6) + Math.sin(Math.PI * t) * (0.3 - 0.52 * t)) * held;
  out.planted = false;
  return out;
}
