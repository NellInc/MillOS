import * as THREE from 'three';

// The delivered helmets are single-joint HDPE shells, with a raised centre
// rib and a 6 mm return around the entire brim. Reconstruct the return from
// its actual edge pairs. All duplicated UV corners of an edge must land on
// the same point or the silhouette tears when the worker turns.
function rollBrim(g: THREE.BufferGeometry, joint: number) {
  const ix = g.index;
  const { position: p, normal: n, skinIndex: j, skinWeight: w } = g.attributes;
  if (!ix || ix.count !== 960 || !p || !n || !j || !w || Object.keys(g.morphAttributes).length)
    return null;

  const vertexCount = p.count;
  const vertexIds = new Map<string, number>(),
    ids: number[] = [],
    points: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    if (j.getX(i) !== joint || w.getX(i) !== 1) return null;
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const key = v.toArray().join(',');
    let id = vertexIds.get(key);
    if (id === undefined) {
      id = points.length;
      points.push(v);
      vertexIds.set(key, id);
    }
    ids.push(id);
  }
  if (points.length !== 175) return null;
  const edge = (a: number, b: number) => Math.min(a, b) * points.length + Math.max(a, b);
  const edges = new Set<number>(),
    pairs = new Map<number, number>();
  for (let i = 0; i < ix.count; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = ids[ix.getX(i + k)],
        b = ids[ix.getX(i + ((k + 1) % 3))];
      const u = points[a],
        v = points[b];
      edges.add(edge(a, b));
      if (
        Math.abs(u.x - v.x) < 0.0005 &&
        Math.abs(v.y - u.y) > 0.005 &&
        u.distanceToSquared(v) < 0.008 ** 2
      )
        pairs.set(u.y < v.y ? a : b, u.y < v.y ? b : a);
    }
  if (pairs.size !== 20 || edges.size !== 492) return null;
  const centre = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
  const angle = (v: THREE.Vector3) => Math.atan2(v.z - centre.z, v.x - centre.x);
  const bottom = [...pairs.keys()].sort((a, b) => angle(points[a]) - angle(points[b]));
  const top = bottom.map((i) => pairs.get(i)!);
  // Ease the polygon corners using neighbouring chord lengths, without
  // letting short edges pull the long peak off centre.
  for (const ring of [bottom, top]) {
    const arc = ring.map((i) => points[i].clone());
    for (let i = 0; i < ring.length; i++) {
      const prev = arc[(i + ring.length - 1) % ring.length],
        next = arc[(i + 1) % ring.length];
      const here = arc[i];
      const t = here.distanceTo(prev) / (here.distanceTo(prev) + here.distanceTo(next));
      points[ring[i]].lerp(prev.clone().lerp(next, t), 0.48);
    }
  }
  const course = new Map<number, number>();
  const midway = new Map<number, THREE.Vector3>();
  const rings: THREE.Vector3[][] = [];
  for (const ring of [bottom, top]) {
    const curve = new THREE.CatmullRomCurve3(
      ring.map((i) => points[i]),
      true
    );
    const samples = curve.getPoints(2 * ring.length);
    samples.pop();
    rings.push(samples);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      if (!edges.has(edge(a, b)) || course.has(a)) return null;
      course.set(a, rings.length);
      midway.set(edge(a, b), samples[2 * i + 1]);
    }
  }

  const position: number[] = [],
    normal: number[] = [],
    colours: number[] = [],
    index: number[] = [];
  function put(v: THREE.Vector3, dir: THREE.Vector3, tint = 1) {
    position.push(v.x, v.y, v.z);
    normal.push(dir.x, dir.y, dir.z);
    colours.push(tint, tint, tint);
    return position.length / 3 - 1;
  }
  const normals = ids.map((_, i) => new THREE.Vector3().fromBufferAttribute(n, i).normalize());
  // Keep the sharp underside break. A broad curved return rolls the edge
  // highlight away from the peak; a dark underlip keeps it legible in sky fill.
  const [low, high] = rings;
  for (let k = 0; k < low.length; k++) {
    const tangent = high[(k + 1) % low.length].clone().sub(high[(k + low.length - 1) % low.length]);
    const up = high[k].clone().sub(low[k]).normalize();
    const out = up.clone().cross(tangent).normalize();
    const a = put(low[k], out.clone().addScaledVector(up, -1.1).normalize(), 0.29);
    put(low[k].clone().lerp(high[k], 0.35).addScaledVector(out, 0.0018), out, 0.44);
    put(low[k].clone().lerp(high[k], 0.73).addScaledVector(out, 0.00165), out, 1);
    put(high[k], out.clone().lerp(up, 0.67).normalize(), 1.13);
    const b = (a + 4) % (4 * low.length);
    for (let row = 0; row < 3; row++)
      index.push(a + row, a + row + 1, b + row, b + row, a + row + 1, b + row + 1);
  }
  const originals = new Map<number, number>(),
    splits = new Map<number, number>();
  const corner = (i: number) => {
    let v = originals.get(i);
    if (v === undefined) {
      v = put(points[ids[i]], normals[i], course.get(ids[i]) === 1 ? 0.5 : 1);
      originals.set(i, v);
    }
    return v;
  };
  function split(i: number, k: number) {
    const side = Math.min(i, k) * vertexCount + Math.max(i, k);
    const cached = splits.get(side);
    if (cached !== undefined) return cached;
    const a = ids[i],
      b = ids[k],
      key = edge(a, b);
    let v = midway.get(key);
    if (
      !v &&
      (course.has(a) ||
        course.has(b) ||
        Math.min(points[a].y, points[b].y) < centre.y - 0.032 ||
        points[a].distanceToSquared(points[b]) < 0.028 ** 2)
    )
      return -1;
    const dir = normals[i].clone().add(normals[k]).normalize();
    if (!v) {
      const d = points[b].clone().sub(points[a]);
      v = points[a].clone().lerp(points[b], 0.5);
      // Project the quadratic midpoint towards the two endpoint tangent
      // planes. Limit the crown's growth to leave the headband clearance.
      if (normals[i].dot(normals[k]) > 0.52) {
        const rise = d.dot(normals[k].clone().sub(normals[i])) * 0.125;
        v.addScaledVector(dir, THREE.MathUtils.clamp(rise, 0, 0.0026));
      }
      midway.set(key, v);
    }
    const at = put(v, dir, course.get(a) === 1 && course.get(b) === 1 ? 0.5 : 1);
    splits.set(side, at);
    return at;
  }
  // Split the broad crown panels, matching every neighbouring edge.
  // Keep the small panels and the flat underside on the original budget.
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i),
      b = ix.getX(i + 1),
      c = ix.getX(i + 2);
    const u = course.get(ids[a]),
      v = course.get(ids[b]),
      r = course.get(ids[c]);
    if (u && v && r && (u !== v || u !== r)) continue;
    const verts = [corner(a), corner(b), corner(c)];
    const mid = [split(a, b), split(b, c), split(c, a)];
    if (mid.every((k) => k < 0)) index.push(...verts);
    else if (mid.every((k) => k >= 0)) {
      for (let j = 0; j < 3; j++) index.push(verts[j], mid[j], mid[(j + 2) % 3]);
      index.push(...mid);
    } else {
      const k = mid.findIndex((m, slot) => m >= 0 && mid[(slot + 2) % 3] < 0);
      const start = verts[k],
        middle = verts[(k + 1) % 3],
        end = verts[(k + 2) % 3];
      const ab = mid[k],
        bc = mid[(k + 1) % 3];
      index.push(start, ab, end);
      if (bc < 0) index.push(ab, middle, end);
      else index.push(ab, middle, bc, ab, bc, end);
    }
  }
  if (index.length !== 968 * 3) return null;
  const count = position.length / 3;
  const joints = new Uint16Array(count * 4),
    weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    joints[4 * i] = joint;
    weights[4 * i] = 1;
  }
  const result = new THREE.BufferGeometry().setIndex(index);
  result.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  result.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  result.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  result.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  result.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

// The actual capsules and yoke sliders of the ear defenders went through
// the original brim. Arch up over the cups, draw in around the sliders and
// clear the headband. Transform the normal by the local deformation too.
function fitReturn(geometry: THREE.BufferGeometry, toHead: THREE.Matrix4, earZ: number) {
  const p = geometry.getAttribute('position'),
    n = geometry.getAttribute('normal');
  const inverse = toHead.clone().invert();
  const map = (v: THREE.Vector3) => {
    v.applyMatrix4(toHead);
    const u = Math.abs(v.x);
    const s = THREE.MathUtils.smoothstep;
    const cut = (1 - s(Math.abs(v.z - earZ), 0.028, 0.106)) * (1 - s(v.y, 0.147, 0.221));
    v.y += 0.023 * s(u, 0.038, 0.082) * cut;
    v.x -= 0.009 * Math.sign(v.x) * s(u, 0.082, 0.12) * cut;
    v.x -=
      0.0026 *
      Math.sign(v.x) *
      s(u, 0.032, 0.083) *
      (1 - s(Math.abs(v.z - earZ), 0.023, 0.094)) *
      s(v.y, 0.155, 0.207);
    return v.applyMatrix4(inverse);
  };
  const point = new THREE.Vector3(),
    shift = new THREE.Vector3(),
    v = new THREE.Vector3();
  const x = new THREE.Vector3(),
    y = new THREE.Vector3(),
    z = new THREE.Vector3(),
    basis = new THREE.Matrix4(),
    normal = new THREE.Matrix3();
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i);
    map(shift.copy(point));
    map(x.set(0.00005, 0, 0).add(point)).sub(shift);
    map(y.set(0, 0.00005, 0).add(point)).sub(shift);
    map(z.set(0, 0, 0.00005).add(point)).sub(shift);
    normal.getNormalMatrix(basis.makeBasis(x, y, z));
    v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
    p.setXYZ(i, shift.x, shift.y, shift.z);
    n.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

type Shell = { near: THREE.BufferGeometry; far: THREE.BufferGeometry };
const moulds = new WeakMap<THREE.BufferGeometry, Map<number | undefined, Shell>>();

/** Key by the validated soft template, which changes if the underlying export
 * or its attributes change. No actor, renderer or disposer gets a template. */
export function createWorkerHelmet(
  template: THREE.BufferGeometry,
  frame: THREE.Matrix4,
  joint: number,
  earZ?: number
): Shell | null {
  if (
    (earZ !== undefined && !Number.isFinite(earZ)) ||
    joint < 0 ||
    template.getAttribute('skinIndex')?.getX(0) !== joint
  )
    return null;
  // Both authored bind frames are in metres with the same up/forward.
  const e = frame.elements;
  if (
    !e.every(Number.isFinite) ||
    Math.abs(frame.determinant() - 1) > 0.002 ||
    Math.abs(e[0] - 1) > 0.002 ||
    Math.abs(e[5] - 1) > 0.002 ||
    Math.abs(e[10] - 1) > 0.002 ||
    Math.abs(e[12]) > 0.002 ||
    Math.abs(e[13] + 1.587) > 0.002 ||
    Math.abs(e[14] + 0.043) > 0.002
  )
    return null;
  let variants = moulds.get(template);
  if (!variants) moulds.set(template, (variants = new Map()));
  let fitted = variants.get(earZ);
  if (!fitted) {
    const near = rollBrim(template, joint);
    if (!near) return null;
    const far = earZ === undefined ? template : template.clone();
    if (earZ !== undefined) {
      fitReturn(far, frame, earZ);
      fitReturn(near, frame, earZ);
    }
    fitted = { near, far };
    variants.set(earZ, fitted);
  }
  return { near: fitted.near.clone(), far: fitted.far.clone() };
}
