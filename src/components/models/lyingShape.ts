import * as THREE from 'three';

/**
 * The shape of an animal at rest on the ground, for both hips it may lie on.
 *
 * Joints alone fold a leg into a stump and leave the barrel round, as if it
 * hovered. A body that lies presses flat and spreads, its upper thigh swells
 * over the hock, the knees come out under the brisket and the tail lies along
 * the ground. Every point of the skin is therefore given its own place in the
 * finished rest, and the way there from the joints is kept as two morph
 * targets (left hip up, right hip up). They cost no draw and no triangle, and they
 * add to the breath, ears and tail, which move the same skin.
 */

export interface LyingShape {
  /** How far the belly's own weight presses it into its flat footprint. */
  press: number;
  /** How far the flanks spread, and how far the upper thigh swells. */
  spread: number;
  thigh: number;
  /** The leg's own skin ends here, height in the standing animal: full below, gone above. */
  leg: Point2;
  /**
   * The way each leg lies, from its root to its toe: outward from the middle
   * line, up, and forward of its standing foot (the tail: of the hind feet). `foreFree` and `hind` are on the
   * upper side, `fore` and `under` on the side it rests on.
   */
  fore: Way;
  foreFree: Way;
  hind: Way;
  under: Way;
  /** How far the rump sinks over its hocks. */
  sag: number;
  /** How far the back runs down behind the hooks, so that the rump is no box. */
  round: number;
  /** A long tail: the height of its tip and its root in the standing animal, and its way from there. */
  tail?: { tip: number; root: number; way: Way };
}
type Point2 = readonly [number, number];
type Way = readonly (readonly [out: number, up: number, ahead: number])[];

const smooth = THREE.MathUtils.smoothstep;

/** Places with the same coordinates are one place, whatever the coat's seams say. */
function weld(points: readonly THREE.Vector3[]) {
  const seen = new Map<string, number>();
  return points.map((p, v) => {
    const key = `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)}`;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, v);
    return first ?? v;
  });
}

function normalsOf(
  points: readonly THREE.Vector3[],
  index: THREE.BufferAttribute,
  at: readonly number[]
) {
  const out = points.map(() => new THREE.Vector3());
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const [i, j, k] = [0, 1, 2].map((n) => at[index.getX(t + n)]);
    a.subVectors(points[j], points[i]).cross(b.subVectors(points[k], points[i]));
    out[i].add(a);
    out[j].add(a);
    out[k].add(a);
  }
  return at.map((v) => out[v].clone().normalize());
}

/**
 * One limb laid along its way: the skin keeps its distance from the bone, so
 * nothing pinches in a fold. `from` and `to` are the heights of its toe and
 * root in the standing animal, `share` how much of each point is its own.
 */
function layLimb(
  points: readonly THREE.Vector3[],
  share: Float32Array,
  [from, to]: Point2,
  way: Way,
  side: number,
  z: number
) {
  const long = to - from;
  const curve = new THREE.CatmullRomCurve3(
    way.map(([out, up, ahead]) => new THREE.Vector3(out * side, up, z + ahead)),
    false,
    'centripetal'
  );
  const steps = 40;
  const spots = curve.getSpacedPoints(steps);
  const turns: THREE.Quaternion[] = [];
  const tangent = new THREE.Vector3(),
    before = new THREE.Vector3(0, -1, 0),
    turn = new THREE.Quaternion();
  for (let n = 0; n <= steps; n += 1) {
    tangent.subVectors(spots[Math.min(steps, n + 1)], spots[Math.max(0, n - 1)]).normalize();
    turn.setFromUnitVectors(before, tangent);
    turns.push(n ? turn.clone().multiply(turns[n - 1]) : turn.clone());
    before.copy(tangent);
  }
  // The middle line of the standing limb, a value every few centimetres of height.
  const rows = 8;
  const line = Array.from({ length: rows + 1 }, () => new THREE.Vector3());
  points.forEach((p, v) => {
    if (share[v] < 0.6 || p.y > to + long * 0.05) return;
    const row = line[THREE.MathUtils.clamp(Math.round(((p.y - from) / long) * rows), 0, rows)];
    row.x += p.x;
    row.z += p.z;
    row.y += 1;
  });
  line.forEach((row, n) => (row.y ? row.divideScalar(row.y) : n && row.copy(line[n - 1])));
  const q = new THREE.Quaternion(),
    middle = new THREE.Vector3();
  return (p: THREE.Vector3, out: THREE.Vector3) => {
    const up = THREE.MathUtils.clamp((p.y - from) / long, 0, 1);
    const r = Math.min(rows - 1, Math.floor(up * rows)),
      s = (1 - up) * steps,
      n = Math.min(steps - 1, Math.floor(s));
    middle.lerpVectors(line[r], line[r + 1], up * rows - r);
    q.slerpQuaternions(turns[n], turns[n + 1], s - n);
    // Past the root the skin runs on straight, into the body.
    out.set(p.x - middle.x, Math.max(0, p.y - to), p.z - middle.z).applyQuaternion(q);
    out.addScaledVector(spots[n], 1 - (s - n)).addScaledVector(spots[n + 1], s - n);
    out.y = Math.max(0.003, out.y);
    return out;
  };
}

/** Gives the matrix that takes one point of the skin from its file to the animal's metres. */
type SkinMatrix = (vertex: number, out: THREE.Matrix4) => THREE.Matrix4;

export interface LyingSkin {
  /** Rest skin in the animal's own metres, and its soles, left fore, right fore, left hind, right hind. */
  points: readonly THREE.Vector3[];
  soles: readonly THREE.Vector3[];
  /** How much of each point belongs to each leg, 0 to 1, and to the hanging tail. */
  legs: readonly Float32Array[];
  tail: Float32Array;
  /** How much of it follows the neck: that is posed by its joints alone. */
  neck: Float32Array;
  /** How much of it is the head itself. */
  head: Float32Array;
}

/** Where every point of the skin rests with the `side` hip uppermost. `joints` is where its bones put it. */
export function lieDown(
  skin: LyingSkin,
  joints: readonly THREE.Vector3[],
  shape: LyingShape,
  side: number
): THREE.Vector3[] {
  const { points, soles, legs } = skin;
  const [full, gone] = shape.leg;
  const long = (full + gone) / 2;
  const high = Math.max(...joints.map((p, v) => (skin.neck[v] < 0.1 ? p.y : 0)));
  const [front, back] = [soles[0].z, soles[2].z];
  const limbs = soles.map((sole, leg) => {
    const own = Math.sign(sole.x),
      free = own === side;
    const way = leg < 2 ? (free ? shape.foreFree : shape.fore) : free ? shape.hind : shape.under;
    return layLimb(points, legs[leg], [0, long], way, own, sole.z);
  });
  const spot = new THREE.Vector3();
  const laid = points.map((p, v) => {
    const out = joints[v].clone();
    const body = 1 - skin.neck[v];
    // The rump rolls further over than the shoulders.
    const aft = smooth(-p.z, -front, -back) * body;
    const roll = side * 0.13 * aft,
      [x, y] = [out.x, out.y - high * 0.3];
    out.x = x * Math.cos(roll) - y * Math.sin(roll);
    out.y = high * 0.3 + x * Math.sin(roll) + y * Math.cos(roll);
    out.y -= shape.sag * aft * (1 - smooth(out.y, high * 0.2, high));
    // Behind the hooks the back runs down to the tail, and the buttocks round off.
    const behind = smooth(-p.z, -back - 0.3, -back + 0.12) ** 2 * body;
    out.y -= shape.round * behind * smooth(out.y, high * 0.3, high);
    out.z += shape.round * behind * (1 - smooth(out.y, 0, high * 0.45)) * 0.6;
    // Pressed on the ground the barrel goes flat below and wide just above it.
    const low = out.y;
    const soft = 0.035;
    out.y = 0.004 + 0.5 * (low + Math.sqrt(low * low + soft * soft));
    const swell = 1 - smooth(low, high * 0.22, high * 0.8);
    out.x *= 1 + shape.spread * swell * body;
    // The upper thigh stands out over its hock.
    const thigh =
      Math.exp(-(((p.z - back - 0.13) / 0.2) ** 2)) *
      Math.exp(-(((low - high * 0.36) / (high * 0.3)) ** 2));
    if (Math.sign(out.x) === side)
      out.x += side * shape.thigh * thigh * smooth(Math.abs(out.x), 0.04, 0.14);
    for (let leg = 0; leg < 4; leg += 1) {
      const w = smooth(legs[leg][v], 0.25, 0.85) * (1 - smooth(p.y, full, gone));
      if (w <= 0) continue;
      out.lerp(limbs[leg](p, spot), w);
    }
    return out;
  });
  if (shape.tail) {
    // It hangs from wherever the rump now has its root.
    const { tip, root, way } = shape.tail;
    const from = new THREE.Vector3();
    let n = 0;
    points.forEach((p, v) => {
      if (skin.tail[v] <= 0 || Math.abs(p.y - root) > 0.04) return;
      from.add(laid[v]);
      n += 1;
    });
    from.divideScalar(Math.max(1, n));
    const start = [from.x * side, from.y, from.z - back] as const;
    const tail = layLimb(points, skin.tail, [tip, root], [start, ...way], side, back);
    points.forEach((p, v) => {
      if (skin.tail[v] > 0) laid[v].lerp(tail(p, spot), smooth(skin.tail[v], 0, 0.7));
    });
  }
  return laid;
}

/**
 * The fleece over a neck that reaches down. Joints pull the wool over the
 * withers into long streaks. Here the hide under it is found by smoothing the
 * curls away; the hide gives over the whole back, each part drawing towards its
 * own length; and the curls go back on to it at their own size.
 */
export function easeFleece(
  { points, legs, neck, head }: LyingSkin,
  joints: readonly THREE.Vector3[],
  index: THREE.BufferAttribute
): THREE.Vector3[] {
  const at = weld(points);
  const free = points.map((p, v) =>
    legs.some((share) => share[v] > 0.05)
      ? 0
      : (1 - smooth(head[v], 0.1, 0.6)) * Math.max(smooth(p.z, -0.45, -0.05), neck[v])
  );
  const near = points.map(() => new Set<number>());
  for (let t = 0; t < index.count; t += 3)
    for (let n = 0; n < 3; n += 1) {
      const a = at[index.getX(t + n)],
        b = at[index.getX(t + ((n + 1) % 3))];
      if (a === b) continue;
      near[a].add(b);
      near[b].add(a);
    }
  const hideOf = (skin: readonly THREE.Vector3[]) => {
    let hide = skin.map((p) => p.clone());
    for (let round = 0; round < 8; round += 1)
      hide = hide.map((p, v) => {
        if (!near[v].size) return p;
        const middle = new THREE.Vector3();
        for (const w of near[v]) middle.add(hide[w]);
        return middle.divideScalar(near[v].size).lerp(p, 0.35);
      });
    return hide;
  };
  const rest = hideOf(points),
    hide = hideOf(joints);
  const way = new THREE.Vector3();
  for (let round = 0; round < 40; round += 1)
    near.forEach((others, a) => {
      for (const b of others) {
        const give = free[a] + free[b];
        if (b < a || give === 0) continue;
        const own = rest[a].distanceTo(rest[b]),
          long = way.subVectors(hide[b], hide[a]).length();
        // What is stretched pulls; what is squeezed under the throat hardly pushes.
        const pull = ((long - own) / Math.max(1e-6, long)) * (long > own ? 0.5 : 0.05);
        way.multiplyScalar(pull / give);
        hide[a].addScaledVector(way, free[a]);
        hide[b].addScaledVector(way, -free[b]);
      }
    });
  const [before, after] = [rest, hide].map((skin) => normalsOf(skin, index, at));
  const turn = new THREE.Quaternion();
  return points.map((p, v) => {
    const w = at[v];
    turn.setFromUnitVectors(before[w], after[w]);
    way.subVectors(p, rest[w]).applyQuaternion(turn).add(hide[w]);
    return joints[v].clone().lerp(way, smooth(free[w], 0, 0.6));
  });
}

/**
 * Morph targets for a skinned surface, one for each pose: from where its joints
 * put each point in that pose to where that point belongs.
 */
export function shapeTargets(
  geometry: THREE.BufferGeometry,
  points: readonly THREE.Vector3[],
  /** The matrix of each point, standing and in each pose, and where it belongs then. */
  standing: SkinMatrix,
  poses: readonly {
    matrix: SkinMatrix;
    goal: (joints: readonly THREE.Vector3[]) => readonly THREE.Vector3[];
  }[]
): THREE.BufferGeometry['morphAttributes'] {
  const { position, normal } = geometry.attributes;
  const index = geometry.index!;
  const at = weld(points);
  const restNormals = normalsOf(points, index, at);
  const upright = new THREE.Matrix3().getNormalMatrix(standing(0, new THREE.Matrix4()));
  const m = new THREE.Matrix4(),
    p = new THREE.Vector3(),
    n = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    m3 = new THREE.Matrix3();
  const places: THREE.BufferAttribute[] = [],
    lights: THREE.BufferAttribute[] = [];
  for (const { matrix, goal: shape } of poses) {
    const goal = shape(
      points.map((_, v) =>
        new THREE.Vector3().fromBufferAttribute(position, v).applyMatrix4(matrix(v, m))
      )
    );
    const goalNormals = normalsOf(goal, index, at);
    const place = new Float32Array(position.count * 3),
      light = new Float32Array(position.count * 3);
    for (let v = 0; v < position.count; v += 1) {
      matrix(v, m).invert();
      p.copy(goal[v]).applyMatrix4(m);
      place[v * 3] = p.x - position.getX(v);
      place[v * 3 + 1] = p.y - position.getY(v);
      place[v * 3 + 2] = p.z - position.getZ(v);
      // The painted normal is turned as far as the surface under it has turned.
      n.fromBufferAttribute(normal, v);
      const [nx, ny, nz] = [n.x, n.y, n.z];
      q.setFromUnitVectors(restNormals[v], goalNormals[v]);
      n.applyMatrix3(upright).normalize().applyQuaternion(q);
      n.applyMatrix3(m3.setFromMatrix4(m)).normalize();
      light[v * 3] = n.x - nx;
      light[v * 3 + 1] = n.y - ny;
      light[v * 3 + 2] = n.z - nz;
    }
    places.push(new THREE.BufferAttribute(place, 3));
    lights.push(new THREE.BufferAttribute(light, 3));
  }
  return { position: places, normal: lights };
}
