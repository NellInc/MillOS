import * as THREE from 'three';
import { SHEEP_GAIT, type FlockSheep } from '../../simulation/sheepFlock';
import {
  createLivelyQuadruped,
  createQuadrupedPose,
  QUADRUPED_FRAMES,
  restPoints,
  type QuadrupedPose,
} from '../models/livelyQuadruped';

/**
 * The delivered sheep in every attitude a flock needs, as morph targets of one
 * plain mesh (art entry G4). Twelve animals are then one instanced draw, and each
 * still has its own feet, neck and rest: a row of weights says how much of which.
 *
 * The attitudes are taken from the small skeleton `livelyQuadruped` fits to the
 * file, so shape, fleece and pictures are the delivered ones.
 */
const WALK_KEYS = 12;
const RUN_KEYS = 10;
const LOOK = 0.95;

const KEYS = {
  bow: 0,
  graze: 1,
  lookL: 2,
  lookR: 3,
  kneel: 4,
  lieL: 5,
  lieR: 6,
  walk: 7,
  run: 7 + WALK_KEYS,
} as const;
export const SHEEP_MORPHS = 7 + WALK_KEYS + RUN_KEYS;
const ATTITUDES: Partial<QuadrupedPose>[] = [
  { graze: 0.5 },
  { graze: 1 },
  { look: LOOK },
  { look: -LOOK },
  { lieFront: 0.8, lieRear: 0.3, side: 1 },
  { lieFront: 1, lieRear: 1, side: 1 },
  { lieFront: 1, lieRear: 1, side: -1 },
  ...Array.from({ length: WALK_KEYS }, (_, k) => ({
    stride: 1,
    phase: (k / WALK_KEYS) * Math.PI * 2,
  })),
  ...Array.from({ length: RUN_KEYS }, (_, k) => ({
    stride: 1,
    run: 1,
    phase: (k / RUN_KEYS) * Math.PI * 2,
  })),
];

const { smoothstep } = THREE.MathUtils;
/** The farm's own mark: raddle on the rump, rubbed into the wool. */
const RADDLE = new THREE.Color().setRGB(0.2, 0.4, 0.92);
const _paint = new THREE.Color();
function markAt(p: THREE.Vector3, up: number, out: THREE.Color) {
  const away = Math.hypot(p.x * 1.05 - 0.02, (p.z + 0.27) * 0.9);
  const rough = 0.02 * Math.sin(p.x * 90 + p.z * 40) + 0.015 * Math.sin(p.z * 130 - p.x * 30);
  const mark = (1 - smoothstep(away + rough, 0.055, 0.12)) * smoothstep(up, 0.15, 0.6);
  return out.setRGB(1, 1, 1).lerp(RADDLE, 0.86 * mark);
}

interface Attitude {
  position: Float32Array;
  normal: Float32Array;
}
/** Smooth normals over the skin, one per place: a coat's seam has no edge. */
function normalsOf(position: Float32Array, index: ArrayLike<number>, place: Int32Array) {
  const sum = new Float32Array(position.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const [ux, uy, uz] = [0, 1, 2].map((i) => position[b + i] - position[a + i]);
    const [vx, vy, vz] = [0, 1, 2].map((i) => position[c + i] - position[a + i]);
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let e = 0; e < 3; e += 1) {
      const at = place[index[t + e]] * 3;
      sum[at] += nx;
      sum[at + 1] += ny;
      sum[at + 2] += nz;
    }
  }
  const out = new Float32Array(position.length);
  for (let v = 0; v < place.length; v += 1) {
    const at = place[v] * 3;
    const long = Math.hypot(sum[at], sum[at + 1], sum[at + 2]) || 1;
    for (let i = 0; i < 3; i += 1) out[v * 3 + i] = sum[at + i] / long;
  }
  return out;
}

/** Even strokes, then half of one back, so that the body keeps its girth. */
const COMBED = [0.62, -0.4, 0.62, -0.4, 0.6] as const;
/**
 * The delivered fleece is one great lump beside another, like clay. It is combed: each
 * place of the wool goes towards the middle of its neighbours, the face and legs stay.
 */
function comb(index: ArrayLike<number>, place: Int32Array, stand: Float32Array) {
  const near = new Map<number, Set<number>>();
  const meet = (a: number, b: number) => {
    let ring = near.get(a);
    if (!ring) near.set(a, (ring = new Set()));
    ring.add(b);
  };
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e += 1) {
      const [a, b] = [place[index[t + e]], place[index[t + ((e + 1) % 3)]]];
      if (a === b) continue;
      meet(a, b);
      meet(b, a);
    }
  const wool = [...near].flatMap(([v, ring]) => {
    const [y, z] = [stand[v * 3 + 1], stand[v * 3 + 2]];
    // The crown between the ears a little too.
    const much =
      smoothstep(y, 0.3, 0.4) *
      (1 - 0.6 * smoothstep(z, 0.3, 0.4) - 0.4 * smoothstep(z, 0.42, 0.46));
    return much > 0.02 ? [{ v, much, ring: Int32Array.from(ring) }] : [];
  });
  const next = new Float32Array(wool.length * 3);
  return (position: Float32Array) => {
    for (const stroke of COMBED) {
      wool.forEach(({ v, much, ring }, n) => {
        for (let i = 0; i < 3; i += 1) {
          let mean = 0;
          for (const w of ring) mean += position[w * 3 + i];
          const own = position[v * 3 + i];
          next[n * 3 + i] = own + (mean / ring.length - own) * stroke * much;
        }
      });
      wool.forEach(({ v }, n) => position.set(next.subarray(n * 3, n * 3 + 3), v * 3));
    }
    place.forEach((head, v) => {
      if (head !== v) position.copyWithin(v * 3, head * 3, head * 3 + 3);
    });
  };
}

function geometryOf(
  uv: Float32Array,
  colour: Float32Array,
  index: number[] | Uint32Array,
  stand: Attitude,
  others: readonly Attitude[]
) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(stand.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(stand.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from(index), 1));
  const less = (key: keyof Attitude) =>
    others.map(
      (a) => new THREE.BufferAttribute(a[key].map((v, i) => v - stand[key][i]) as Float32Array, 3)
    );
  g.morphAttributes.position = less('position');
  g.morphAttributes.normal = less('normal');
  g.morphTargetsRelative = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Which of the picture's islands each corner belongs to. */
function islandsOf(count: number, index: ArrayLike<number>) {
  const head = Int32Array.from({ length: count }, (_, i) => i);
  const find = (v: number) => {
    let at = v;
    while (head[at] !== at) at = head[at] = head[head[at]];
    return at;
  };
  for (let t = 0; t < index.length; t += 3)
    for (let e = 1; e < 3; e += 1) head[find(index[t + e])] = find(index[t]);
  return Int32Array.from({ length: count }, (_, i) => find(i));
}

/**
 * The same sheep for further off: corners that stand close together become one, in
 * every attitude at once, so the far flock steps exactly as the near one does.
 */
function thinned(
  index: ArrayLike<number>,
  uv: Float32Array,
  colour: Float32Array,
  stand: Attitude,
  others: readonly Attitude[]
) {
  const count = uv.length / 2;
  const island = islandsOf(count, index);
  const { position: p, normal: n } = stand;
  const cells = new Map<string, number>();
  const cell = new Int32Array(count);
  for (let v = 0; v < count; v += 1) {
    const [x, y, z] = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
    const [nx, , nz] = [n[v * 3], 0, n[v * 3 + 2]];
    let key: string;
    // A leg keeps four sides; an ear and the nose keep a finer cut than the wool.
    if (y < 0.3) key = `l${x > 0}${z > 0}${Math.floor(y / 0.062)}${nx > 0}${nz > 0}`;
    else if (z > 0.38 && y > 0.45) key = `h${[x, y, z].map((q) => Math.round(q / 0.047))}${nx > 0}`;
    else key = `b${[x, y, z].map((q) => Math.round(q / 0.082))}`;
    cell[v] = cells.get(key) ?? cells.size;
    cells.set(key, cell[v]);
  }
  const corners = new Map<number, number>();
  const corner = new Int32Array(count);
  const at: number[] = [];
  for (let v = 0; v < count; v += 1) {
    const key = cell[v] * count + island[v];
    let c = corners.get(key);
    if (c === undefined) {
      c = at.length;
      corners.set(key, c);
      at.push(cell[v]);
    }
    corner[v] = c;
  }
  const kept: number[] = [];
  const seen = new Set<string>();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const own = [cell[a], cell[b], cell[c]];
    if (own[0] === own[1] || own[1] === own[2] || own[0] === own[2]) continue;
    const least = own.indexOf(Math.min(...own));
    const key = `${own[least]},${own[(least + 1) % 3]},${own[(least + 2) % 3]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(corner[a], corner[b], corner[c]);
  }
  /** Means over the corners' cells (or over the corners themselves), laid out by corner. */
  const mean = (from: Float32Array, size: number, group: Int32Array, groups: number) => {
    const sum = new Float32Array(groups * size),
      heads = new Float32Array(groups);
    for (let v = 0; v < count; v += 1) {
      heads[group[v]] += 1;
      for (let i = 0; i < size; i += 1) sum[group[v] * size + i] += from[v * size + i];
    }
    return sum.map((s, i) => s / heads[Math.floor(i / size)]);
  };
  const spread = (values: Float32Array) => {
    const out = new Float32Array(at.length * 3);
    at.forEach((c, i) => out.set(values.subarray(c * 3, c * 3 + 3), i * 3));
    return out;
  };
  const thin = (a: Attitude): Attitude => {
    const normal = mean(a.normal, 3, cell, cells.size);
    for (let i = 0; i < normal.length; i += 3) {
      const long = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1;
      for (let k = 0; k < 3; k += 1) normal[i + k] /= long;
    }
    return { position: spread(mean(a.position, 3, cell, cells.size)), normal: spread(normal) };
  };
  return geometryOf(
    mean(uv, 2, corner, at.length),
    mean(colour, 3, corner, at.length),
    kept,
    thin(stand),
    others.map(thin)
  );
}

export interface SheepShapes {
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
}

/**
 * Works the attitudes out, one between two breaths: about thirty steps of a few
 * milliseconds each. `model` is a clone of the delivered scene and is used up.
 */
export function* bakeSheep(model: THREE.Group): Generator<void, SheepShapes | null> {
  const lively = createLivelyQuadruped(model, { ...QUADRUPED_FRAMES.sheep, gait: SHEEP_GAIT });
  if (!lively) return null;
  let mesh: THREE.SkinnedMesh | undefined;
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh ??= o as THREE.SkinnedMesh;
  });
  const skin = mesh!;
  const index = skin.geometry.index!.array;
  const count = skin.geometry.attributes.position.count;
  yield;
  const places = new Map<string, number>();
  let place: Int32Array | null = null;
  let combed: ReturnType<typeof comb> | null = null;
  const take = (pose: Partial<QuadrupedPose>): Attitude => {
    lively.apply({ ...createQuadrupedPose(), ...pose });
    const points = restPoints(model, skin);
    const position = new Float32Array(count * 3);
    points.forEach((p, v) => p.toArray(position, v * 3));
    place ??= Int32Array.from(points, (p, v) => {
      const key = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
      const known = places.get(key) ?? v;
      places.set(key, known);
      return known;
    });
    combed ??= comb(index, place, position);
    combed(position);
    return { position, normal: normalsOf(position, index, place) };
  };
  const stand = take({});
  yield;
  const others: Attitude[] = [];
  for (const pose of ATTITUDES) {
    others.push(take(pose));
    yield;
  }
  const map = skin.geometry.attributes.uv;
  const uv = new Float32Array(count * 2);
  const colour = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let v = 0; v < count; v += 1) {
    uv[v * 2] = map.getX(v);
    uv[v * 2 + 1] = map.getY(v);
    p.fromArray(stand.position, v * 3);
    markAt(p, stand.normal[v * 3 + 1], _paint).toArray(colour, v * 3);
  }
  lively.dispose();
  yield;
  const far = thinned(index, uv, colour, stand, others);
  yield;
  return { near: geometryOf(uv, colour, Array.from(index), stand, others), far };
}

/** Numbers a sheep in one row: the standing shape, then each attitude. */
export const SHEEP_ROW = SHEEP_MORPHS + 1;

/** How much of each attitude this sheep shows, from `at` on. */
export function sheepWeights(s: FlockSheep, out: Float32Array, at: number): void {
  out.fill(0, at, at + SHEEP_ROW);
  out[at] = 1;
  const row = at + 1;
  const up = 1 - s.down;
  const graze = smoothstep(s.graze, 0, 1) * (1 - 0.09 * s.nibble) * up;
  out[row + KEYS.bow] = graze < 0.5 ? graze * 2 : 2 - graze * 2;
  out[row + KEYS.graze] = graze < 0.5 ? 0 : graze * 2 - 1;
  const look = (s.look / LOOK) * (1 - 0.7 * graze);
  out[row + (look > 0 ? KEYS.lookL : KEYS.lookR)] = Math.min(1.1, Math.abs(look));
  // Down on its knees first, then the rump; and up again the other way about.
  const down = smoothstep(s.down, 0, 1);
  const lie = s.side > 0 ? KEYS.lieL : KEYS.lieR;
  out[row + KEYS.kneel] = down < 0.5 ? down * 2 : 2 - down * 2;
  out[row + lie] = down < 0.5 ? 0 : down * 2 - 1;
  const walking = s.stride * up;
  const turn = (((s.phase / (Math.PI * 2)) % 1) + 1) % 1;
  for (const [first, keys, share] of [
    [KEYS.walk, WALK_KEYS, walking * (1 - s.run)],
    [KEYS.run, RUN_KEYS, walking * s.run],
  ] as const) {
    if (share <= 0) continue;
    const k = Math.floor(turn * keys) % keys,
      part = turn * keys - Math.floor(turn * keys);
    out[row + first + k] += share * (1 - part);
    out[row + first + ((k + 1) % keys)] += share * part;
  }
}
