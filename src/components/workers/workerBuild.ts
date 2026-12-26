import * as THREE from 'three';
import type { WorkerAppearance, WorkerBodyType } from './workerTypes';

/**
 * The cast's bodies (C8). There are two rigs in the game, and every pose, seat and
 * grip is worked out on them, so a new body keeps the rig and changes the figure
 * on it: one smooth map of the rest pose moves skin, shirt, vest, coat and apron
 * alike. Joints, skin weights, indices, hands, feet and the head stay as they are.
 *
 * Working if cloth stays outside the body it covers, nothing splits at a seam, and
 * the far body, which is copied afterwards, has the same outline.
 */
export type WorkerBuildName =
  | 'stout'
  | 'portly'
  | 'broad'
  | 'lean'
  | 'slight'
  | 'round'
  | 'sturdy'
  | 'rangy';

/** Trunk heights a figure is given at, metres in the rest pose. */
const STATIONS: Record<WorkerBodyType, readonly number[]> = {
  //          crotch  hip   belt  belly  ribs  chest shoulder collar  jaw
  masculine: [0.9, 0.98, 1.04, 1.12, 1.24, 1.35, 1.44, 1.505, 1.555],
  feminine: [0.96, 1.03, 1.1, 1.17, 1.25, 1.34, 1.44, 1.505, 1.555],
};

interface Figure {
  /** Width of the trunk against the rig's own, at each station. */
  wide: readonly number[];
  /** Millimetres added in front, and behind. */
  front: readonly number[];
  back: readonly number[];
  /** Girth of the limbs: upper arm, forearm, thigh, calf. */
  limbs: readonly [upperArm: number, forearm: number, thigh: number, calf: number];
}

const FIGURES: Record<WorkerBuildName, Figure> = {
  // Short and barrel-bellied, narrow at the shoulder, no neck to speak of.
  stout: {
    wide: [1.06, 1.13, 1.24, 1.3, 1.2, 1.07, 1.01, 1.2, 1.06],
    front: [4, 26, 74, 104, 74, 32, 8, 6, 0],
    back: [6, 20, 16, 14, 16, 16, 8, 6, 0],
    limbs: [1.12, 1.08, 1.17, 1.1],
  },
  // A big man grown heavy: everything is large, and the belly hangs low.
  portly: {
    wide: [1.08, 1.14, 1.2, 1.2, 1.15, 1.1, 1.06, 1.24, 1.08],
    front: [8, 56, 102, 100, 62, 34, 12, 8, 0],
    back: [10, 24, 16, 12, 18, 22, 14, 8, 0],
    limbs: [1.2, 1.12, 1.2, 1.14],
  },
  // Sack-carrier's shoulders and arms over a flat waist.
  broad: {
    wide: [1.02, 1.0, 0.98, 1.02, 1.12, 1.2, 1.12, 1.3, 1.1],
    front: [2, 2, 2, 8, 22, 32, 16, 8, 0],
    back: [2, 6, 2, 6, 20, 30, 24, 12, 0],
    limbs: [1.34, 1.22, 1.12, 1.1],
  },
  lean: {
    wide: [0.88, 0.86, 0.84, 0.8, 0.82, 0.88, 0.92, 0.84, 0.92],
    front: [-4, -10, -16, -18, -14, -10, -4, -2, 0],
    back: [-4, -14, -10, -8, -8, -6, -4, 0, 0],
    limbs: [0.74, 0.8, 0.78, 0.82],
  },
  // Small and spare, with a little stomach.
  slight: {
    wide: [0.94, 0.94, 0.96, 0.96, 0.9, 0.88, 0.9, 0.86, 0.92],
    front: [-2, 0, 6, 10, -4, -10, -6, -2, 0],
    back: [-6, -14, -6, -4, -2, 2, 2, 0, 0],
    limbs: [0.8, 0.86, 0.86, 0.88],
  },
  round: {
    wide: [1.12, 1.17, 1.22, 1.26, 1.24, 1.16, 1.06, 1.14, 1.06],
    front: [8, 28, 46, 54, 50, 36, 10, 4, 0],
    back: [14, 32, 16, 12, 18, 18, 8, 4, 0],
    limbs: [1.28, 1.16, 1.18, 1.12],
  },
  // Square and strong from hip to shoulder.
  sturdy: {
    wide: [1.08, 1.08, 1.12, 1.18, 1.18, 1.14, 1.1, 1.16, 1.06],
    front: [2, 10, 16, 18, 16, 12, 8, 4, 0],
    back: [6, 18, 8, 6, 14, 18, 12, 6, 0],
    limbs: [1.22, 1.16, 1.12, 1.1],
  },
  // Long and flat, a little wide across the shoulders.
  rangy: {
    wide: [0.89, 0.87, 0.89, 0.91, 0.93, 0.97, 1.02, 0.87, 0.93],
    front: [-4, -10, -10, -6, -10, -14, -6, -2, 0],
    back: [-6, -18, -6, 0, 0, 0, 0, 0, 0],
    limbs: [0.83, 0.87, 0.81, 0.85],
  },
};

export const WORKER_BUILDS = Object.keys(FIGURES) as WorkerBuildName[];

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

/** A smooth curve through the stations, level beyond the ends (Catmull-Rom on y). */
function through(at: readonly number[], value: readonly number[], y: number): number {
  if (y <= at[0]) return value[0];
  const last = at.length - 1;
  if (y >= at[last]) return value[last];
  let i = 0;
  while (y > at[i + 1]) i++;
  const span = at[i + 1] - at[i];
  const t = (y - at[i]) / span;
  const slope = (k: number) =>
    k <= 0 || k >= last ? 0 : (value[k + 1] - value[k - 1]) / (at[k + 1] - at[k - 1]);
  const a = slope(i) * span,
    b = slope(i + 1) * span;
  const t2 = t * t,
    t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * value[i] +
    (t3 - 2 * t2 + t) * a +
    (3 * t2 - 2 * t3) * value[i + 1] +
    (t3 - t2) * b
  );
}

const LOW = 0,
  HIGH = 1.64,
  ROWS = 410;
/** Nothing below the boot tops or above the jaw belongs to the figure. */
const ANKLE = 0.27;

interface Tables {
  body: WorkerBodyType;
  wide: Float32Array;
  front: Float32Array;
  back: Float32Array;
  leg: Float32Array;
  figure: Figure;
}

const tables = new Map<string, Tables>();

function tablesOf(build: WorkerBuildName, body: WorkerBodyType): Tables {
  const key = `${build}/${body}`;
  const known = tables.get(key);
  if (known) return known;
  const figure = FIGURES[build],
    at = STATIONS[body];
  const made: Tables = {
    body,
    figure,
    wide: new Float32Array(ROWS + 2),
    front: new Float32Array(ROWS + 2),
    back: new Float32Array(ROWS + 2),
    leg: new Float32Array(ROWS + 2),
  };
  const [, , thigh, calf] = figure.limbs;
  for (let i = 0; i < ROWS + 2; i++) {
    const y = LOW + ((HIGH - LOW) * i) / ROWS;
    // The head keeps its own shape: the figure ends under the jaw.
    const ends = 1 - step(y, 1.545, 1.6);
    made.wide[i] = 1 + (through(at, figure.wide, y) - 1) * ends;
    made.front[i] = 0.001 * through(at, figure.front, y) * ends;
    made.back[i] = 0.001 * through(at, figure.back, y) * ends;
    made.leg[i] = mix(mix(1, calf, step(y, ANKLE, 0.38)), thigh, step(y, 0.5, 0.72));
  }
  tables.set(key, made);
  return made;
}

const row = (table: Float32Array, y: number) => {
  const at = Math.min(ROWS, Math.max(0, ((y - LOW) / (HIGH - LOW)) * ROWS));
  const i = at | 0;
  return table[i] + (table[i + 1] - table[i]) * (at - i);
};

/** Where a point of the rest pose goes on this figure. Pure, smooth, no allocation. */
function shape(t: Tables, x: number, y: number, z: number, out: number[]): void {
  const man = t.body === 'masculine';
  const s = Math.abs(x),
    side = x < 0 ? -1 : 1;
  // Trunk: width by height, and the front and back moved apart, most at the middle.
  const middle = Math.max(0, 1 - (s / 0.19) ** 2);
  const ahead = step(z, 0.015, 0.125),
    behind = 1 - step(z, -0.03, 0.075);
  const tx = x * (row(t.wide, y) - 1);
  const tz =
    row(t.front, y) * ahead * (0.35 + 0.65 * middle) -
    row(t.back, y) * behind * (0.45 + 0.55 * middle);
  let dx = tx,
    dy = 0,
    dz = tz;
  // Arms lie straight out to each side in the rest pose, so girth is about their axis.
  const arm = step(s, 0.125, 0.215) * step(y, 1.29, 1.37);
  if (arm > 0) {
    const [upper, fore] = t.figure.limbs;
    // Hands, wrists and cuffs keep their size: gloves, grips and tools fit them.
    const girth = mix(
      mix(1, upper, step(s, 0.13, 0.23)),
      mix(fore, 1, step(s, 0.44, 0.545)),
      step(s, 0.3, 0.4)
    );
    const axisY = man ? 1.432 : 1.443,
      axisZ = mix(0.06, man ? 0.086 : 0.092, step(s, 0.33, 0.57));
    dx *= 1 - arm;
    dy = arm * (y - axisY) * (girth - 1);
    dz = dz * (1 - arm) + arm * (z - axisZ) * (girth - 1);
  }
  // Below the fork each leg is round its own bone.
  const fork = man ? 0.9 : 0.96;
  const leg = 1 - step(y, fork - 0.06, fork + 0.09);
  if (leg > 0) {
    const girth = row(t.leg, y) - 1;
    const axisX = side * (man ? 0.121 : 0.097),
      axisZ = mix(0.075, 0.05, step(y, 0.5, 0.9));
    // Nothing crosses the middle: the seam between the legs stays where it is.
    dx = dx * (1 - leg) + leg * (x - axisX) * girth * step(s, 0, 0.06);
    dz = dz * (1 - leg) + leg * (z - axisZ) * girth;
  }
  out[0] = x + dx;
  out[1] = y + dy;
  out[2] = z + dz;
}

const _q = [0, 0, 0],
  _a = [0, 0, 0],
  _b = [0, 0, 0],
  _c = [0, 0, 0];

/** The same map for one point, for whatever is pinned to a bone over the cloth. */
export function buildPoint(
  build: WorkerBuildName,
  body: WorkerBodyType,
  point: THREE.Vector3
): THREE.Vector3 {
  shape(tablesOf(build, body), point.x, point.y, point.z, _q);
  return point.set(_q[0], _q[1], _q[2]);
}

/** Width and depth of the trunk at a height against the rig's own, for a belt round it. */
export function buildGirth(
  build: WorkerBuildName,
  body: WorkerBodyType,
  y: number
): { wide: number; front: number; back: number } {
  const t = tablesOf(build, body);
  return { wide: row(t.wide, y), front: row(t.front, y), back: row(t.back, y) };
}

const IDENTITY = new THREE.Matrix4();
const near = (m: THREE.Matrix4) =>
  m.elements.every((v, i) => Math.abs(v - IDENTITY.elements[i]) < 1e-6);

/**
 * Give one fitted, privately owned garment or skin the figure, in place. Normals
 * follow the map's own slope, so split seams keep the finish they were given.
 * Returns false, and changes nothing, on a bind frame it does not know.
 */
export function applyWorkerBuild(
  geometry: THREE.BufferGeometry,
  bindMatrix: THREE.Matrix4,
  build: WorkerBuildName,
  body: WorkerBodyType,
  /** Only the corners before this one: the rest was cut on the finished figure already. */
  until = Infinity
): boolean {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!position || !normal || !near(bindMatrix)) return false;
  const t = tablesOf(build, body);
  const h = 0.0005;
  for (let i = 0; i < Math.min(position.count, until); i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    if (y > 1.6 || (y < ANKLE && Math.abs(x) < 0.3) || Math.abs(x) > 0.55) continue;
    shape(t, x, y, z, _q);
    if (_q[0] === x && _q[1] === y && _q[2] === z) continue;
    shape(t, x + h, y, z, _a);
    shape(t, x, y + h, z, _b);
    shape(t, x, y, z + h, _c);
    const ax = _a[0] - _q[0],
      ay = _a[1] - _q[1],
      az = _a[2] - _q[2],
      bx = _b[0] - _q[0],
      by = _b[1] - _q[1],
      bz = _b[2] - _q[2],
      cx = _c[0] - _q[0],
      cy = _c[1] - _q[1],
      cz = _c[2] - _q[2];
    const nx = normal.getX(i),
      ny = normal.getY(i),
      nz = normal.getZ(i);
    // The cofactors of the slope are its inverse transpose, up to a length.
    const mx = nx * (by * cz - bz * cy) + ny * (cy * az - cz * ay) + nz * (ay * bz - az * by);
    const my = nx * (bz * cx - bx * cz) + ny * (cz * ax - cx * az) + nz * (az * bx - ax * bz);
    const mz = nx * (bx * cy - by * cx) + ny * (cx * ay - cy * ax) + nz * (ax * by - ay * bx);
    const length = Math.hypot(mx, my, mz);
    position.setXYZ(i, _q[0], _q[1], _q[2]);
    if (length > 0) normal.setXYZ(i, mx / length, my / length, mz / length);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return true;
}

const _part = new THREE.Quaternion();

/** Bones that carry a stoop: rounded over the shoulders, with the face kept level. */
const STOOP = [
  ['Torso', 0.4],
  ['Chest', 0.6],
  ['Neck', 0.5],
  ['Head', -1.2],
] as const;

/**
 * How somebody carries themselves, over whatever the clip is doing: a stoop, or a
 * straight back (below zero). Put on after the mixer and taken off before it, like
 * the other overlays, so nothing adds up while the clock is held.
 */
export function createWorkerCarriage(model: THREE.Object3D, stoop: number) {
  model.updateMatrixWorld(true);
  const root = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const parts = STOOP.flatMap(([name, share]) => {
    const bone = model.getObjectByName(name);
    if (!bone?.parent) return [];
    const parent = root.clone().multiply(bone.parent.getWorldQuaternion(new THREE.Quaternion()));
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(parent.invert());
    return [
      {
        bone,
        turn: new THREE.Quaternion().setFromAxisAngle(axis, stoop * share),
        rest: new THREE.Quaternion(),
      },
    ];
  });
  let on = false;
  return {
    /** `share` of the carriage, 0 to 1: a seat holds the back itself. */
    apply(share = 1) {
      if (on) return;
      on = true;
      for (const { bone, turn, rest } of parts) {
        rest.copy(bone.quaternion);
        bone.quaternion.premultiply(_part.identity().slerp(turn, share));
      }
    },
    restore() {
      if (!on) return;
      on = false;
      for (const { bone, rest } of parts) bone.quaternion.copy(rest);
    },
  };
}

type Place = [number, number, number];

/** Rigid kit pinned to a bone over the cloth goes out with the cloth under it. */
export function createWorkerOver(
  skeleton: THREE.Skeleton | undefined,
  { build, bodyType }: Pick<WorkerAppearance, 'build' | 'bodyType'>
) {
  const rest = (name: string) => {
    const i = skeleton?.bones.findIndex((bone) => bone.name === name) ?? -1;
    return i < 0 ? null : skeleton!.boneInverses[i].clone().invert();
  };
  const point = (bone: string, at: Place): Place => {
    const frame = build && rest(bone);
    if (!build || !frame) return at;
    return buildPoint(build, bodyType, new THREE.Vector3(...at).applyMatrix4(frame))
      .applyMatrix4(frame.invert())
      .toArray();
  };
  return {
    point,
    /** A belt's mount: its place and its size round the waist. */
    belt(at: Place, scale: Place): { position: Place; scale: Place } {
      const frame = build && rest('Hips');
      if (!build || !frame) return { position: at, scale };
      const y = new THREE.Vector3(...at).applyMatrix4(frame).y;
      const { wide, front, back } = buildGirth(build, bodyType, y);
      return {
        position: [at[0], at[1], at[2] + front],
        scale: [scale[0] * wide, scale[1], scale[2] * (1 + (front + back) / 0.21)],
      };
    },
  };
}
