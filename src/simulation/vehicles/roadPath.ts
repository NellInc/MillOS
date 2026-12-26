/**
 * Roads as lines a car can follow: corners rounded to a radius, sampled by arc
 * length, with a heading and the fastest sensible speed at every sample.
 *
 * A car's path is the path of its REAR axle, because that is the point that
 * travels straight along its own heading: the front swings wide of it by
 * itself, as a real car's does. Pure numbers, no three.js, no clock.
 */

/** x, z and the radius the corner there is rounded to (0 for the two ends). */
export type RoadPoint = readonly [x: number, z: number, radius?: number];

/** Metres between samples. */
export const ROAD_STEP = 0.2;
/** Sideways push a driver settles for in a bend, m/s2. */
const LATERAL = 1.7;
/** How hard a driver plans to slow for a bend, m/s2. */
const PLANNED_BRAKE = 1.7;

export interface RoadPath {
  readonly length: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Heading as a three.js yaw: 0 faces +z, a quarter turn faces +x. Never wraps. */
  readonly yaw: Float64Array;
  /** Turn per metre travelled, radians; positive turns left. */
  readonly bend: Float64Array;
  /** The fastest a driver would go here, m/s, with braking for what comes. */
  readonly limit: Float64Array;
}

export interface RoadPose {
  x: number;
  z: number;
  yaw: number;
  bend: number;
  limit: number;
}

/**
 * The same line, `offset` metres to the right of travel, corners kept
 * concentric. A car's front runs wide of its rear axle, so with `cut` the axle
 * takes right-hand bends that much rounder, and left-hand ones a little tighter.
 */
export function laneOf(points: readonly RoadPoint[], offset: number, cut = 0): RoadPoint[] {
  const dir = (i: number): [number, number] => {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const length = Math.hypot(bx - ax, bz - az);
    return [(bx - ax) / length, (bz - az) / length];
  };
  return points.map(([x, z, radius = 0], i) => {
    // Right of (dx, dz) is (-dz, dx): +x going -z, -x going +z.
    if (i === 0 || i === points.length - 1) {
      const [dx, dz] = dir(i === 0 ? 0 : i - 1);
      return [x - dz * offset, z + dx * offset] as const;
    }
    const [ax, az] = dir(i - 1);
    const [bx, bz] = dir(i);
    // Where the two offset lines cross.
    const k = 1 + ax * bx + az * bz;
    const turnsRight = ax * bz - az * bx > 0;
    return [
      x + ((-az - bz) * offset) / k,
      z + ((ax + bx) * offset) / k,
      Math.max(1, radius + (turnsRight ? cut - offset : offset - 0.6 * cut)),
    ] as const;
  });
}

/** Rounds the corners, samples the line and works out how fast it can be driven. */
export function buildRoad(
  points: readonly RoadPoint[],
  cruise: number | ((x: number, z: number) => number),
  /** Samples either side that a bend is eased over: 3 for a car, less on foot. */
  ease = 3
): RoadPath {
  const xs: number[] = [];
  const zs: number[] = [];
  const push = (x: number, z: number) => {
    const n = xs.length;
    if (n && Math.hypot(x - xs[n - 1], z - zs[n - 1]) < 1e-6) return;
    xs.push(x);
    zs.push(z);
  };
  push(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i++) {
    const [cx, cz, radius = 0] = points[i];
    const inX = cx - points[i - 1][0];
    const inZ = cz - points[i - 1][1];
    const outX = points[i + 1][0] - cx;
    const outZ = points[i + 1][1] - cz;
    const a = Math.hypot(inX, inZ);
    const b = Math.hypot(outX, outZ);
    const [ux, uz, vx, vz] = [inX / a, inZ / a, outX / b, outZ / b];
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
    if (radius <= 0 || Math.abs(turn) < 1e-4) {
      push(cx, cz);
      continue;
    }
    const reach = radius * Math.tan(Math.abs(turn) / 2);
    const side = Math.sign(turn);
    const sx = cx - ux * reach;
    const sz = cz - uz * reach;
    const ox = sx - uz * radius * side;
    const oz = sz + ux * radius * side;
    const steps = Math.max(2, Math.ceil((Math.abs(turn) * radius) / 0.1));
    const from = Math.atan2(sz - oz, sx - ox);
    for (let k = 0; k <= steps; k++) {
      const angle = from + (turn * k) / steps;
      push(ox + radius * Math.cos(angle), oz + radius * Math.sin(angle));
    }
  }
  const last = points[points.length - 1];
  push(last[0], last[1]);

  // Even samples along the rounded line.
  const along = [0];
  for (let i = 1; i < xs.length; i++)
    along.push(along[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]));
  const raw = along[along.length - 1];
  const count = Math.max(2, Math.round(raw / ROAD_STEP) + 1);
  let x = new Float64Array(count);
  let z = new Float64Array(count);
  for (let i = 0, k = 1; i < count; i++) {
    const s = (raw * i) / (count - 1);
    while (k < along.length - 1 && along[k] < s) k++;
    const t = (s - along[k - 1]) / (along[k] - along[k - 1]);
    x[i] = xs[k - 1] + (xs[k] - xs[k - 1]) * t;
    z[i] = zs[k - 1] + (zs[k] - zs[k - 1]) * t;
  }
  // Nobody jerks a wheel from straight ahead to full lock: ease into each bend
  // over about a metre and a half. The ends stay where they are.
  for (let pass = 0; pass < ease; pass++) {
    const nx = x.slice();
    const nz = z.slice();
    for (let i = 1; i < count - 1; i++) {
      const w = Math.min(ease, i, count - 1 - i);
      let [tx, tz] = [0, 0];
      for (let j = -w; j <= w; j++) {
        tx += x[i + j];
        tz += z[i + j];
      }
      nx[i] = tx / (2 * w + 1);
      nz[i] = tz / (2 * w + 1);
    }
    x = nx;
    z = nz;
  }

  const yaw = new Float64Array(count);
  const bend = new Float64Array(count);
  const limit = new Float64Array(count);
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(count - 1, i + 1);
    let heading = Math.atan2(x[b] - x[a], z[b] - z[a]);
    if (i) {
      const back = yaw[i - 1];
      heading = back + Math.atan2(Math.sin(heading - back), Math.cos(heading - back));
      length += Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
    }
    yaw[i] = heading;
  }
  const step = length / (count - 1);
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 2);
    const b = Math.min(count - 1, i + 2);
    bend[i] = (yaw[b] - yaw[a]) / ((b - a) * step);
    const free = typeof cruise === 'number' ? cruise : cruise(x[i], z[i]);
    limit[i] = Math.min(free, Math.sqrt(LATERAL / Math.max(1e-4, Math.abs(bend[i]))));
  }
  for (let i = count - 2; i >= 0; i--)
    limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * PLANNED_BRAKE * step));
  return { length, x, z, yaw, bend, limit };
}

export const createRoadPose = (): RoadPose => ({ x: 0, z: 0, yaw: 0, bend: 0, limit: 0 });

/** The road at `s` metres from its start; past either end it runs straight on. */
export function sampleRoad(road: RoadPath, s: number, out: RoadPose): RoadPose {
  const last = road.x.length - 1;
  const at = (Math.min(road.length, Math.max(0, s)) / road.length) * last;
  const i = Math.min(last - 1, Math.floor(at));
  const t = at - i;
  const mix = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * t;
  out.x = mix(road.x);
  out.z = mix(road.z);
  out.yaw = mix(road.yaw);
  out.bend = mix(road.bend);
  out.limit = mix(road.limit);
  const past = s < 0 ? s : s > road.length ? s - road.length : 0;
  if (past) {
    out.x += Math.sin(out.yaw) * past;
    out.z += Math.cos(out.yaw) * past;
    out.bend = 0;
  }
  return out;
}

/** The first distance at which `inside` holds, looking from `from`; the end if it never does. */
export function whereRoad(
  road: RoadPath,
  inside: (x: number, z: number) => boolean,
  from = 0
): number {
  const last = road.x.length - 1;
  for (let i = Math.max(0, Math.ceil((from / road.length) * last)); i <= last; i++)
    if (inside(road.x[i], road.z[i])) return (i / last) * road.length;
  return road.length;
}
