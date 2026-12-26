import * as THREE from 'three';
import type { WorkerBodyType } from './workerTypes';

/**
 * CUTTING CLOTH ON SOMEBODY (art entry C7): what the one-piece coat and the apron
 * share. A garment is laid out in the rest pose over whatever its wearer has on.
 * Above the belt each point is found by a ray against the shirt and moves with the
 * triangle it lies on. Below it the cloth hangs from the widest thing under it, and
 * both legs carry it as one sheet, so no gap can open between them.
 */
export type Weights = Map<number, number>;
export type P3 = readonly [number, number, number];

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

/** The middle of the trunk, front to back. */
export const TRUNK_Z = 0.05;
export const CUTS = {
  masculine: { belt: 1.05, hip: 0.97, fork: 0.9, axisY: 1.432, hole: 0.172 },
  feminine: { belt: 1.1, hip: 1.03, fork: 0.96, axisY: 1.443, hole: 0.142 },
} as const;
export const armAxis = (body: WorkerBodyType, x: number) =>
  mix(0.06, body === 'masculine' ? 0.086 : 0.092, step(x, 0.33, 0.57));

export function blendWeights(a: Weights, b: Weights, t: number): Weights {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out: Weights = new Map();
  for (const [j, w] of a) out.set(j, w * (1 - t));
  for (const [j, w] of b) out.set(j, (out.get(j) ?? 0) + w * t);
  return out;
}

export interface Wall {
  p: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  w: [Weights, Weights, Weights];
}
export interface Found {
  p: THREE.Vector3;
  reach: number;
  w: Weights;
}
/** One point of a garment: where it is, and what carries it. */
export interface Spot {
  p: THREE.Vector3;
  w: Weights;
}

const DIRECTIONS = 48;

const ray = new THREE.Ray(),
  hit = new THREE.Vector3(),
  bary = new THREE.Vector3();
// The ball round every triangle, middle and radius: most are passed over on that alone.
const balls = new WeakMap<readonly Wall[], Float64Array>();
const ballsOf = (from: readonly Wall[]) => {
  let all = balls.get(from);
  if (!all) {
    all = new Float64Array(from.length * 4);
    for (const [i, { p }] of from.entries()) {
      hit
        .copy(p[0])
        .add(p[1])
        .add(p[2])
        .divideScalar(3)
        .toArray(all, i * 4);
      all[i * 4 + 3] = Math.max(...p.map((corner) => corner.distanceTo(hit))) + 1e-6;
    }
    balls.set(from, all);
  }
  return all;
};
/** The outermost cloth along a ray from inside the body. */
export const cast = (from: readonly Wall[], origin: P3, way: P3): Found | null => {
  const ball = ballsOf(from);
  ray.origin.set(...origin);
  ray.direction.set(...way).normalize();
  let best: Wall | null = null,
    reach = 0;
  const { origin: o, direction: d } = ray;
  for (let i = 0, b = 0; i < from.length; i++, b += 4) {
    const x = ball[b] - o.x,
      y = ball[b + 1] - o.y,
      z = ball[b + 2] - o.z,
      r = ball[b + 3];
    const along = x * d.x + y * d.y + z * d.z;
    if (along + r < reach || x * x + y * y + z * z - along * along > r * r) continue;
    const wall = from[i];
    if (!ray.intersectTriangle(wall.p[0], wall.p[1], wall.p[2], false, hit)) continue;
    const far = hit.distanceTo(o);
    if (far > reach) {
      reach = far;
      best = wall;
    }
  }
  if (!best) return null;
  const p = ray.at(reach, new THREE.Vector3());
  THREE.Triangle.getBarycoord(p, best.p[0], best.p[1], best.p[2], bary);
  const ab = bary.x + bary.y;
  const w = blendWeights(
    ab > 1e-6 ? blendWeights(best.w[0], best.w[1], bary.y / ab) : best.w[2],
    best.w[2],
    bary.z
  );
  return { p, reach, w };
};

export function createTailor(source: THREE.SkinnedMesh, body: WorkerBodyType) {
  const bones = source.skeleton.bones;
  const joint = (name: string) => bones.findIndex((bone) => bone.name === name);
  const hips = joint('Hips'),
    legs = [joint('UpperLegR'), joint('UpperLegL')] as const,
    wrists = [joint('WristR'), joint('WristL')] as const;
  if ([hips, ...legs, ...wrists].some((j) => j < 0 || j > 255)) return null;
  const cut = CUTS[body];
  const rest = (j: number) =>
    new THREE.Vector3().setFromMatrixPosition(source.skeleton.boneInverses[j].clone().invert());

  const spots: Spot[] = [],
    walls: Wall[] = [];
  source.parent?.parent?.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (
      !mesh.isSkinnedMesh ||
      mesh.skeleton !== source.skeleton ||
      !mesh.bindMatrix.equals(source.bindMatrix) ||
      !/Worker_(Body|Legs)$/.test(mesh.parent?.name ?? '')
    )
      return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) return;
    const own: Spot[] = [];
    for (let i = 0; i < position.count; i++) {
      const w: Weights = new Map();
      for (let c = 0; c < 4; c++) {
        const share = skinWeight.getComponent(i, c);
        const j = skinIndex.getComponent(i, c);
        if (share > 0) w.set(j, (w.get(j) ?? 0) + share);
      }
      own.push({ p: new THREE.Vector3().fromBufferAttribute(position, i), w });
    }
    for (const spot of own) if (Math.abs(spot.p.x) < 0.6) spots.push(spot);
    if (!mesh.parent!.name.endsWith('Body')) return;
    const order = mesh.geometry.index;
    for (let i = 0; i < (order?.count ?? position.count); i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => own[order?.getX(i + k) ?? i + k]);
      if (Math.min(Math.abs(a.p.x), Math.abs(b.p.x), Math.abs(c.p.x)) < 0.6)
        walls.push({ p: [a.p, b.p, c.p], w: [a.w, b.w, c.w] });
    }
  });
  const trunk = spots.filter(({ p }) => p.y < 1.3 && Math.abs(p.x) < 0.3);
  if (trunk.length < 100 || walls.length < 100) return null;

  const nearest = (from: readonly Spot[], x: number, y: number, z: number): Weights => {
    let best = from[0],
      least = Infinity;
    for (const spot of from) {
      const d = (spot.p.x - x) ** 2 + (spot.p.y - y) ** 2 + (spot.p.z - z) ** 2;
      if (d < least) {
        least = d;
        best = spot;
      }
    }
    return best.w;
  };
  /** How far out cloth drawn tight round everything at a height lies, by direction. */
  const hull = (y: number, reachUp = 0.035) => {
    const out = new Float32Array(DIRECTIONS).fill(0.02);
    const ways = Array.from({ length: DIRECTIONS }, (_, k) => {
      const a = (k / DIRECTIONS) * Math.PI * 2;
      return [Math.sin(a), Math.cos(a)] as const;
    });
    for (const { p } of y > 1.24 ? spots : trunk) {
      // Not the arms, which stand out to the sides in the rest pose.
      if (Math.abs(p.y - y) > reachUp || (p.y > 1.3 && Math.abs(p.x) > (p.y > 1.375 ? 0.12 : 0.2)))
        continue;
      for (let k = 0; k < DIRECTIONS; k++)
        out[k] = Math.max(out[k], p.x * ways[k][0] + (p.z - TRUNK_Z) * ways[k][1]);
    }
    return (a: number) => {
      let reach = Infinity;
      for (let k = 0; k < DIRECTIONS; k++) {
        const turn = Math.cos(a - (k / DIRECTIONS) * Math.PI * 2);
        if (turn > 0.2) reach = Math.min(reach, out[k] / turn);
      }
      return reach;
    };
  };
  /** One sheet over both legs: what is over a leg goes with it, the middle with both. */
  const carried = (x: number, y: number, z: number, above?: Weights): Weights => {
    const own = THREE.MathUtils.clamp(x / 0.1, -1, 1);
    const left = 0.5 + 0.5 * own * (1.4 - 0.4 * Math.abs(own));
    const follow =
      (0.93 + 0.06 * Math.abs(own)) * step(cut.belt + 0.02 - y, 0, cut.belt - cut.fork + 0.06);
    const skirt: Weights = new Map([
      [hips, 1 - follow],
      [legs[1], follow * left],
      [legs[0], follow * (1 - left)],
    ]);
    const t = step(cut.belt + 0.03 - y, 0, 0.2);
    return t >= 1 ? skirt : blendWeights(above ?? nearest(trunk, x, y, z), skirt, t);
  };

  // --- What has been cut so far ------------------------------------------------
  const position: number[] = [],
    colour: number[] = [],
    skinIndex: number[] = [],
    skinWeight: number[] = [],
    index: number[] = [];
  const emit = (p: THREE.Vector3, w: Weights, r: number, g = r, b = r) => {
    const kept = [...w].sort((m, n) => n[1] - m[1]).slice(0, 4);
    const total = kept.reduce((sum, [, share]) => sum + share, 0) || 1;
    position.push(p.x, p.y, p.z);
    colour.push(r, g, b);
    for (let c = 0; c < 4; c++) {
      skinIndex.push(kept[c]?.[0] ?? 0);
      skinWeight.push((kept[c]?.[1] ?? 0) / total);
    }
    return position.length / 3 - 1;
  };
  /** Rows of equal length joined up; the face looks out when rows go down and columns go round from the front to the left. */
  const grid = (columns: number, rows: number, start: number, flip = false) => {
    for (let r = 1; r < rows; r++)
      for (let c = 1; c < columns; c++) {
        const d = start + r * columns + c,
          b = d - columns;
        if (flip) index.push(b - 1, b, d - 1, d - 1, b, d);
        else index.push(b - 1, d - 1, b, b, d - 1, d);
      }
  };
  return {
    cut,
    hips,
    legs,
    spots,
    walls,
    wrist: (left: boolean) => rest(wrists[left ? 1 : 0]),
    cast,
    nearest,
    hull,
    carried,
    emit,
    grid,
    index,
    count: () => position.length / 3,
    finish(): THREE.BufferGeometry {
      const geometry = new THREE.BufferGeometry().setIndex(index);
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
      geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndex, 4));
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return geometry;
    },
  };
}
export type Tailor = NonNullable<ReturnType<typeof createTailor>>;

/**
 * A sheet of spots as rows from the top down. Sewn details lie on it by a place
 * between its corners, so a pocket moves exactly as the cloth it is sewn to.
 */
export function createSheet(rows: Spot[][]) {
  const height = rows.length,
    width = rows[0].length;
  const normals: THREE.Vector3[][] = [];
  const along = new THREE.Vector3(),
    across = new THREE.Vector3();
  const settle = () => {
    for (let r = 0; r < height; r++) {
      normals[r] = [];
      for (let c = 0; c < width; c++) {
        across.subVectors(rows[r][Math.min(width - 1, c + 1)].p, rows[r][Math.max(0, c - 1)].p);
        along.subVectors(rows[Math.min(height - 1, r + 1)][c].p, rows[Math.max(0, r - 1)][c].p);
        normals[r].push(new THREE.Vector3().crossVectors(along, across).normalize());
      }
    }
  };
  settle();
  return {
    rows,
    width,
    height,
    settle,
    /** Even out position and what carries it; the outer edges stay unless `edges` says so. */
    smooth(passes: number, from: number, to: number, share: number, places = true) {
      for (let pass = 0; pass < passes; pass++) {
        const before = rows.map((row) => row.map(({ p, w }) => ({ p: p.clone(), w })));
        for (let r = Math.max(1, from); r < Math.min(height - 1, to); r++)
          for (let c = 1; c < width - 1; c++) {
            const spot = rows[r][c];
            const [u, d, l, m] = [
              before[r - 1][c],
              before[r + 1][c],
              before[r][c - 1],
              before[r][c + 1],
            ];
            if (places) {
              along.copy(u.p).add(d.p).add(l.p).add(m.p).multiplyScalar(0.25);
              spot.p.lerp(along, share);
            }
            spot.w = blendWeights(
              spot.w,
              blendWeights(blendWeights(u.w, d.w, 0.5), blendWeights(l.w, m.w, 0.5), 0.5),
              share
            );
          }
      }
      settle();
    },
    /** The cloth between corners, `lift` metres off it. */
    at(r: number, c: number, lift = 0): Spot {
      const r0 = THREE.MathUtils.clamp(Math.floor(r), 0, height - 2),
        c0 = THREE.MathUtils.clamp(Math.floor(c), 0, width - 2);
      const v = r - r0,
        u = c - c0;
      const [a, b, d, e] = [rows[r0][c0], rows[r0][c0 + 1], rows[r0 + 1][c0], rows[r0 + 1][c0 + 1]];
      const p = a.p
        .clone()
        .lerp(b.p, u)
        .lerp(d.p.clone().lerp(e.p, u), v)
        .addScaledVector(normals[Math.round(r0 + v)][Math.round(c0 + u)], lift);
      return { p, w: blendWeights(blendWeights(a.w, b.w, u), blendWeights(d.w, e.w, u), v) };
    },
  };
}
