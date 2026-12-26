import * as THREE from 'three';
import { WORKER_HAIR_FIT } from './workerHeadClosure';
import { headFrame } from './workerPortrait';
import type { WorkerAppearance, WorkerBodyType } from './workerTypes';

/**
 * A bald head (A11): a round crown and a short fringe of hair above the ears.
 *
 * The authored head is open under its hair. `createWorkerHeadClosure` closes it
 * with the underside of the export's own hairstyle, which it presses down to
 * 0.203 m so that any other cut can sit over it. Nothing covers a bald head, so
 * there the scalp keeps its height, and this module rounds it off.
 *
 * All lengths are Head metres: y up from the head joint, z towards the face.
 */

/** Whether this person's crown shows: bald, with nothing on top. */
export function isBareHeaded(a: WorkerAppearance): boolean {
  return (
    a.hairStyle === 'bald' &&
    !a.hasHardHat &&
    // Both wear a cap (`coachHat`); the gardener wears a field hat.
    a.coachRole !== 'driver' &&
    a.coachRole !== 'post' &&
    a.workAction !== 'garden'
  );
}

/** The skull the scalp is drawn towards: centre, half-axes, and how square it is. */
const SKULL = {
  centre: [0, 0.135, 0.006],
  axes: [0.0935, 0.107, 0.114],
  power: 2.4,
} as const;
/** Distance from the hairline over which the scalp leaves the face for the skull. */
const BLEND = 0.05;
/** The forehead's own top corners. They turn in a few millimetres with the crown. */
const FOREHEAD = 0.155;

const smooth = THREE.MathUtils.smoothstep;

interface Mesh {
  points: THREE.Vector3[];
  triangles: number[][];
}

const edgeKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);

/** Split every scalp edge in two, except the ones it shares with the face. */
function refine({ points, triangles }: Mesh, parents: [number, number][]): number[][] {
  const uses = new Map<string, number>();
  for (const t of triangles)
    for (let c = 0; c < 3; c++) {
      const key = edgeKey(t[c], t[(c + 1) % 3]);
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  const middles = new Map<string, number>();
  const middle = (a: number, b: number) => {
    const key = edgeKey(a, b);
    if (uses.get(key) === 1) return -1;
    let id = middles.get(key);
    if (id === undefined) {
      id = points.length;
      middles.set(key, id);
      points.push(points[a].clone().lerp(points[b], 0.5));
      parents[id] = [a, b];
    }
    return id;
  };
  const out: number[][] = [];
  for (const [a, b, c] of triangles) {
    const ab = middle(a, b),
      bc = middle(b, c),
      ca = middle(c, a);
    if (ab >= 0 && bc >= 0 && ca >= 0) {
      out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
      continue;
    }
    // A rim triangle keeps its whole outer edge, so the seam cannot open.
    const loop = [a, ab, b, bc, c, ca].filter((v) => v >= 0);
    const from = Math.max(
      0,
      loop.findIndex((v) => v === ab || v === bc || v === ca)
    );
    const fan = [...loop.slice(from), ...loop.slice(0, from)];
    for (let k = 1; k + 1 < fan.length; k++) out.push([fan[0], fan[k], fan[k + 1]]);
  }
  return out;
}

/**
 * Move the free points to the smoothest surface that leaves the fixed ones where
 * they are and stays near its target: least squares on the umbrella operator,
 * solved by conjugate gradients. A few hundred points, once, when a head is made.
 */
function fair(
  points: THREE.Vector3[],
  triangles: readonly number[][],
  free: readonly number[],
  hold: readonly number[]
) {
  const near = points.map(() => new Set<number>());
  for (const t of triangles)
    for (let c = 0; c < 3; c++) {
      near[t[c]].add(t[(c + 1) % 3]);
      near[t[(c + 1) % 3]].add(t[c]);
    }
  const slot = new Map(free.map((v, i) => [v, i]));
  const rows = [...new Set(free.flatMap((v) => [v, ...near[v]]))].filter((v) => near[v].size > 0);
  const around = rows.map((v) => [...near[v]]);
  const n = free.length;
  const spread = (x: Float64Array) =>
    Float64Array.from(rows, (v, r) => {
      const self = slot.get(v);
      let sum = self === undefined ? 0 : -x[self];
      for (const w of around[r]) {
        const i = slot.get(w);
        if (i !== undefined) sum += x[i] / around[r].length;
      }
      return sum;
    });
  const gather = (y: Float64Array) => {
    const out = new Float64Array(n);
    rows.forEach((v, r) => {
      const self = slot.get(v);
      if (self !== undefined) out[self] -= y[r];
      for (const w of around[r]) {
        const i = slot.get(w);
        if (i !== undefined) out[i] += y[r] / around[r].length;
      }
    });
    return out;
  };
  const dot = (a: Float64Array, b: Float64Array) => a.reduce((s, v, i) => s + v * b[i], 0);
  for (const axis of ['x', 'y', 'z'] as const) {
    const target = Float64Array.from(free, (v) => points[v][axis]);
    // What the fixed points already ask of each row.
    const fixed = Float64Array.from(rows, (v, r) => {
      let sum = slot.has(v) ? 0 : -points[v][axis];
      for (const w of around[r]) if (!slot.has(w)) sum += points[w][axis] / around[r].length;
      return sum;
    });
    const apply = (x: Float64Array) => gather(spread(x)).map((v, i) => v + hold[i] * x[i]);
    const x = target.slice();
    const right = gather(fixed).map((v, i) => hold[i] * target[i] - v);
    const r = apply(x).map((v, i) => right[i] - v);
    const p = r.slice();
    let size = dot(r, r);
    for (let step = 0; step < 240 && size > 1e-16; step++) {
      const mp = apply(p);
      const a = size / dot(p, mp);
      for (let i = 0; i < n; i++) {
        x[i] += a * p[i];
        r[i] -= a * mp[i];
      }
      const next = dot(r, r);
      for (let i = 0; i < n; i++) p[i] = r[i] + (next / size) * p[i];
      size = next;
    }
    free.forEach((v, i) => (points[v][axis] = x[i]));
  }
}

/**
 * Replace the scalp of an already closed head with a finer, rounded one. Returns
 * new geometry for the caller to own, or null for a head it does not know.
 *
 * Working if the scalp still shares every edge of the hairline with the face, the
 * face below the forehead does not move, and no joint weight is lost.
 */
export function roundBareCrown(
  skin: THREE.SkinnedMesh,
  head: THREE.Object3D
): THREE.BufferGeometry | null {
  const g = skin.geometry,
    frame = headFrame(skin, head);
  const meta = g.userData.workerScalpClosure as
    | { triangles: number; sourceVertices: number }
    | undefined;
  if (!frame || !meta || !g.index) return null;
  const position = g.getAttribute('position');
  const all = Array.from(g.index.array);
  const split = all.length - meta.triangles * 3;

  // One point for each place: faces, scalp and their shared rim.
  const points: THREE.Vector3[] = [],
    ids: number[] = [],
    first: number[] = [];
  const known = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(frame);
    const key = [p.x, p.y, p.z].map((v) => Math.round(v * 1e5)).join(',');
    let id = known.get(key);
    if (id === undefined) {
      id = points.length;
      known.set(key, id);
      points.push(p);
      first.push(i);
    }
    ids.push(id);
  }
  const faces: number[][] = [],
    cap: number[][] = [];
  for (let i = 0; i < all.length; i += 3) {
    const t = [all[i], all[i + 1], all[i + 2]].map((v) => ids[v]);
    if (new Set(t).size === 3) (i < split ? faces : cap).push(t);
  }
  const face = new Set(faces.flat());
  const rim = [...new Set(cap.flat())].filter((v) => face.has(v));
  if (rim.length < 12) return null;
  const original = points.length;
  const parents: [number, number][] = [];
  const scalp = refine({ points, triangles: cap }, parents);

  const seam = rim.filter((v) => points[v].y <= FOREHEAD).map((v) => points[v].clone());
  const lifted = rim.filter((v) => points[v].y > FOREHEAD);
  const free = [...new Set(scalp.flat())].filter((v) => !face.has(v)).concat(lifted);
  const hold: number[] = [];
  const target = new THREE.Vector3(),
    centre = new THREE.Vector3(...SKULL.centre);
  for (const v of free) {
    const p = points[v];
    target.copy(p).sub(centre);
    const radius =
      (Math.abs(target.x / SKULL.axes[0]) ** SKULL.power +
        Math.abs(target.y / SKULL.axes[1]) ** SKULL.power +
        Math.abs(target.z / SKULL.axes[2]) ** SKULL.power) **
      (1 / SKULL.power);
    target.divideScalar(radius).add(centre);
    let weight: number;
    if (lifted.includes(v)) {
      weight = 0.12 + 0.43 * smooth(Math.abs(p.x), 0.05, 0.08);
      hold.push(0.5);
    } else {
      const away = Math.min(...seam.map((q) => q.distanceTo(p)));
      weight = smooth(away, 0, BLEND) * smooth(p.y, 0.07, 0.12);
      hold.push(0.03);
    }
    p.lerp(target, weight);
  }
  fair(points, [...faces, ...scalp], free, hold);

  // One normal for each place, so light crosses the hairline without a crease.
  const normals = points.map(() => new THREE.Vector3());
  const u = new THREE.Vector3(),
    w = new THREE.Vector3();
  for (const [a, b, c] of [...faces, ...scalp]) {
    u.subVectors(points[b], points[a]).cross(w.subVectors(points[c], points[a]));
    for (const v of [a, b, c]) normals[v].add(u);
  }
  const back = frame.clone().invert(),
    turn = new THREE.Matrix3().getNormalMatrix(back);
  const place = (v: number, attribute: string) =>
    attribute === 'position'
      ? points[v].clone().applyMatrix4(back)
      : normals[v].clone().normalize().applyMatrix3(turn).normalize();

  // The face keeps its own vertices, in order; only the scalp's are new.
  const kept = meta.sourceVertices;
  const used = [...new Set(scalp.flat())];
  const emitted = new Map(used.map((v, i) => [v, kept + i]));
  const joints = g.getAttribute('skinIndex'),
    weights = g.getAttribute('skinWeight');
  const bound = (v: number): Map<number, number> => {
    if (v < original) {
      const i = first[v];
      const map = new Map<number, number>();
      for (let c = 0; c < 4; c++) {
        const weight = weights.getComponent(i, c);
        if (weight > 0) {
          const joint = joints.getComponent(i, c);
          map.set(joint, (map.get(joint) ?? 0) + weight);
        }
      }
      return map;
    }
    const map = new Map<number, number>();
    for (const parent of parents[v])
      for (const [joint, weight] of bound(parent))
        map.set(joint, (map.get(joint) ?? 0) + weight / 2);
    return map;
  };
  const value = (name: string, v: number, c: number): number =>
    v < original
      ? g.getAttribute(name).getComponent(first[v], c)
      : parents[v].reduce((sum, parent) => sum + value(name, parent, c) / 2, 0);

  const result = new THREE.BufferGeometry();
  for (const [name, source] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const ArrayType = source.array.constructor as { new (n: number): THREE.TypedArray };
    const size = source.itemSize;
    const array = new ArrayType((kept + used.length) * size);
    array.set(source.array.subarray(0, kept * size));
    const attribute = new THREE.BufferAttribute(array, size, source.normalized).setUsage(
      source.usage
    );
    attribute.name = source.name;
    attribute.gpuType = source.gpuType;
    for (const v of used) {
      const i = emitted.get(v)!;
      if (name === 'position' || name === 'normal')
        attribute.setXYZ(i, ...place(v, name).toArray());
      else if (name === 'skinIndex' || name === 'skinWeight') {
        const strongest = [...bound(v)].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
        strongest.forEach(([joint, weight], c) =>
          attribute.setComponent(i, c, name === 'skinIndex' ? joint : weight / total)
        );
      } else for (let c = 0; c < size; c++) attribute.setComponent(i, c, value(name, v, c));
    }
    result.setAttribute(name, attribute);
  }
  // The rim's twins on the face's side of the seam follow it.
  const edge = new Set(rim);
  for (let i = 0; i < kept; i++) {
    if (!edge.has(ids[i])) continue;
    if (lifted.includes(ids[i]))
      result.attributes.position.setXYZ(i, ...place(ids[i], 'position').toArray());
    result.attributes.normal.setXYZ(i, ...place(ids[i], 'normal').toArray());
  }
  result.setIndex([...all.slice(0, split), ...scalp.flat().map((v) => emitted.get(v)!)]);
  result.name = 'worker-bare-head-skin';
  result.userData = {
    ...g.userData,
    workerScalpClosure: {
      triangles: scalp.length,
      sourceVertices: kept,
      seam: rim.map((v) => [emitted.get(v)!, first[v]]),
    },
    workerBareCrown: { top: Math.max(...used.map((v) => points[v].y)), lifted: lifted.length },
  };
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/** Where the fringe starts beside the temples, in degrees from straight ahead. */
const TEMPLE = 64;
const COLUMNS = 48;
/** Rows across the fringe: height from its lower edge to its upper, and thickness in mm.
 * Both outer rows lie under the skin, so neither edge shows daylight. */
const ROWS = [
  [0, -3.2],
  [0.03, 1.4],
  [0.16, 4.6],
  [0.36, 5.9],
  [0.58, 5.4],
  [0.78, 3.7],
  [0.93, 1.5],
  [1, -2.4],
] as const;

/** Lower and upper edge at `turn` degrees (0 the face, 180 the nape), Head metres. */
export function fringeEdges(turn: number, body: WorkerBodyType): [low: number, high: number] {
  const ear = body === 'masculine' ? 0.131 : 0.1235;
  // A short sideburn, a clear arch over the ear, then down behind it to the nape.
  const sideburn = ear - 0.015 * (1 - smooth(turn, TEMPLE + 3, TEMPLE + 11));
  const low = THREE.MathUtils.lerp(
    sideburn,
    0.05 + 0.014 * (1 - smooth(turn, 116, 150)),
    smooth(turn, 90, 117)
  );
  const high = ear + 0.023 + 0.008 * smooth(turn, 74, 112) - 0.012 * smooth(turn, 128, 176);
  // Both edges meet in a rounded point at the temple.
  const end = Math.sqrt(1 - (1 - smooth(turn, TEMPLE - 3, TEMPLE + 11)) ** 2);
  const middle = (low + high) / 2 - 0.004;
  return [middle + (low - middle) * end, middle + (high - middle) * end];
}

/**
 * Hair from temple to temple round the back of a bald head, combed back and down
 * in broad locks like the other cuts. It is measured onto the finished skull, and
 * is already undone for the `worker-hair-mount` it hangs from.
 */
export function createBaldFringe(
  skin: THREE.SkinnedMesh,
  head: THREE.Object3D,
  body: WorkerBodyType
): THREE.BufferGeometry | null {
  const g = skin.geometry,
    frame = headFrame(skin, head);
  if (!frame || !g.index) return null;
  const position = g.getAttribute('position');
  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(frame)
  );
  const triangles: THREE.Vector3[][] = [];
  for (let i = 0; i < g.index.count; i += 3)
    triangles.push([0, 1, 2].map((c) => points[g.index!.getX(i + c)]));
  const ray = new THREE.Ray(),
    hit = new THREE.Vector3();
  // From inside, so the wall of the skull answers and not the ear beyond it.
  const reach = (turn: number, y: number) => {
    ray.origin.set(0, y, 0.008);
    ray.direction.set(Math.sin(turn), 0, Math.cos(turn));
    let best = Infinity;
    for (const [a, b, c] of triangles)
      if (ray.intersectTriangle(a, b, c, false, hit)) {
        const d = hit.distanceTo(ray.origin);
        if (d > 0.035 && d < best) best = d;
      }
    return best;
  };
  const p: number[] = [],
    uv: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  const stride = ROWS.length;
  for (let j = 0; j <= COLUMNS; j++) {
    const degrees = THREE.MathUtils.lerp(TEMPLE - 3, 363 - TEMPLE, j / COLUMNS);
    const turn = THREE.MathUtils.degToRad(degrees);
    const mirrored = Math.min(degrees, 360 - degrees);
    const [low, high] = fringeEdges(mirrored, body);
    const side = degrees < 180 ? 1 : -1;
    const taper = smooth(mirrored, TEMPLE - 3, TEMPLE + 9);
    for (const [r, [across, thick]] of ROWS.entries()) {
      // Distance across the comb: strands fall back and down round each side.
      const along = THREE.MathUtils.degToRad(mirrored) * 0.095;
      const height = low + (high - low) * across;
      const comb = height + 0.52 * along;
      const lock =
        0.5 + 0.5 * Math.cos(comb * 392 + 1.1 * Math.sin(along * 58) + (side > 0 ? 0 : 1.9));
      // The locks also break both edges: thinning into scalp above, tips at the nape.
      const y =
        height +
        (across > 0.7 ? (lock - 0.6) * 0.0056 * across : 0) -
        (across < 0.2 ? lock * 0.0058 * smooth(mirrored, 104, 128) : 0);
      const wall = reach(turn, y);
      if (!Number.isFinite(wall)) return null;
      const lift = thick > 0 ? thick * (0.35 + 0.65 * taper) + 2.6 * (lock - 0.4) * taper : thick;
      const radius = wall + lift * 0.001;
      p.push(radius * Math.sin(turn), y, 0.008 + radius * Math.cos(turn));
      // groomHair's third tile: U runs along a lock, V across it (43 mm a unit).
      uv.push(2 + along / 0.3, (comb / 0.043) * side);
      const light = (0.55 + 0.55 * lock) * (thick > 0 ? 0.86 + thick * 0.032 : 0.55);
      colour.push(1.03 * light, light, 0.95 * light);
      if (j && r) {
        const b = j * stride + r,
          a = b - stride;
        index.push(a - 1, b - 1, a, b - 1, b, a);
      }
    }
  }
  const fringe = new THREE.BufferGeometry().setIndex(index);
  fringe.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  fringe.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fringe.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  fringe.setAttribute(
    'hairFlex',
    new THREE.Float32BufferAttribute(new Float32Array(p.length / 3), 1)
  );
  // WorkerAccessories narrows every cut for the smaller head and lowers it.
  fringe.translate(0, -WORKER_HAIR_FIT.offsetY, 0);
  if (body === 'feminine') fringe.scale(1 / 0.92, 1, 1);
  fringe.computeVertexNormals();
  fringe.computeBoundingBox();
  fringe.computeBoundingSphere();
  fringe.name = 'worker-hair-bald-fringe';
  return fringe;
}
