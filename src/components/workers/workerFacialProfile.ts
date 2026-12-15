import * as THREE from 'three';
import type { WorkerBodyType } from './workerTypes';

// Sections through the bridge, wings, columella and philtrum. Distances
// in mm from the nostril line on the original skin, from centre to cheek.
// The final column returns to the exact cheek with a horizontal tangent.
const span = [0, 3.8, 7.2, 11, 15.5, 21];
const cuts = [
  [-18, 0, 0, 0, 0, 0, 0],
  [-10, 0.25, 0.46, 0.08, 0, 0, 0],
  [-6, 1.5, 0.8, 0.04, 0.32, 0.1, 0],
  [-3, 6.5, 2.8, 0.35, 2.3, 1.1, 0],
  [0, 10.8, 8.3, 2.8, 5.3, 2.4, 0],
  [4, 13.25, 12.1, 8.1, 6.4, 2.9, 0],
  [8, 13, 11.7, 8.7, 5.6, 2.1, 0],
  [14, 11.9, 10.3, 6.5, 3.5, 1.1, 0],
  [23, 9.65, 7.9, 4.5, 2, 0.4, 0],
  [32, 7.1, 6.1, 3.9, 1.5, 0.2, 0],
  [42, 3.7, 3.1, 2.1, 0.7, 0.08, 0],
  [51, 0, 0, 0, 0, 0, 0],
];

/** Replace a detached prism AND the skin it crossed. The new skin shares
 * the original ten-edge perimeter, before closure, expression binding and LOD.
 * Unknown exports keep their unmodified topology. No per-frame tessellation. */
export function sculptWorkerProfile(
  g: THREE.BufferGeometry,
  frame: THREE.Matrix4,
  body: WorkerBodyType
) {
  const { position, normal, skinIndex, skinWeight } = g.attributes;
  const male = body === 'masculine',
    index = g.index;
  if (
    !index ||
    index.count !== (male ? 924 : 882) ||
    position?.count !== (male ? 606 : 594) ||
    position.itemSize !== 3 ||
    normal?.itemSize !== 3 ||
    skinIndex?.itemSize !== 4 ||
    skinWeight?.itemSize !== 4 ||
    g.attributes.uv?.itemSize !== 2 ||
    Object.values(g.attributes).some((a) => a.count !== position.count) ||
    Object.keys(g.attributes).length !== 5 ||
    g.groups.length ||
    Object.keys(g.morphAttributes).length ||
    Math.abs(frame.determinant()) < 1e-10
  )
    return;

  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(frame)
  );
  const keep: number[] = [],
    patch: number[][] = [];
  const nose = new Set<number>(),
    ring = new Map<string, number>();
  let shell = 0;
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.some((j) => !points[j])) return;
    if (t.every((j) => points[j].y > 0.013 && points[j].y < 0.141 && points[j].z > 0.094)) {
      if (t.every((j) => Math.abs(points[j].x) < 0.018)) {
        t.forEach((j) => nose.add(j));
        shell++;
        continue;
      }
      if (t.some((j) => Math.abs(points[j].x) < 0.002)) {
        patch.push(t);
        for (const j of t) {
          const p = points[j];
          ring.set(Math.round(1e5 * p.x) + ':' + Math.round(1e5 * p.y), j);
        }
        continue;
      }
    }
    keep.push(...t);
  }
  if (
    shell !== (male ? 12 : 52) ||
    nose.size !== (male ? 24 : 104) ||
    patch.length !== 12 ||
    ring.size !== 12 ||
    keep.some((i) => nose.has(i))
  )
    return;
  const byHeight = (a: number, b: number) => points[a].y - points[b].y;
  const ids = Array.from(ring.values()).sort(byHeight);
  const middle = ids.filter((i) => Math.abs(points[i].x) < 0.002);
  const sides = [-1, 1].map((sign) => ids.filter((i) => points[i].x * sign > 0.022));
  if (middle.length !== 4 || sides.some((row) => row.length !== 4)) return;
  const head = skinIndex.getX(middle[0]),
    neck = skinIndex.getY(middle[0]);
  for (const t of patch)
    for (const i of t) {
      if (
        skinIndex.getX(i) !== head ||
        (skinWeight.getY(i) > 0 && skinIndex.getY(i) !== neck) ||
        Math.abs(skinWeight.getX(i) + skinWeight.getY(i) - 1) > 1e-5
      )
        return;
    }
  const half = span.length - 1,
    columns = 2 * half + 1;
  const slots = [...nose];
  let count = position.count;
  while (slots.length < columns * cuts.length) slots.push(count++);
  const attributes: Record<string, THREE.BufferAttribute> = {};
  for (const [key, original] of Object.entries(g.attributes)) {
    const size = original.itemSize;
    const Ctor = original.array.constructor as { new (length: number): THREE.TypedArray };
    const attr = new THREE.BufferAttribute(new Ctor(size * count), size, original.normalized);
    if (original instanceof THREE.InterleavedBufferAttribute) {
      for (let i = 0; i < position.count; i++)
        for (let c = 0; c < size; c++) attr.setComponent(i, c, original.getComponent(i, c));
    } else {
      attr.array.set(original.array);
      attr.setUsage(original.usage);
      attr.gpuType = original.gpuType;
    }
    attr.name = original.name;
    attributes[key] = attr;
  }
  const back = frame.clone().invert(),
    toHead = new THREE.Matrix3().getNormalMatrix(frame),
    toLocal = new THREE.Matrix3().getNormalMatrix(back);
  const P = new THREE.Vector3(),
    N = new THREE.Vector3(),
    q = new THREE.Vector3();
  const grid = (row: number, k: number) => slots[row * columns + half + k];
  for (let r = 0; r < cuts.length; r++) {
    const row = cuts[r],
      prev = cuts[Math.max(0, r - 1)],
      next = cuts[Math.min(cuts.length - 1, r + 1)];
    for (let k = -half; k <= half; k++) {
      const j = grid(r, k),
        col = Math.abs(k);
      const x = points[middle[0]].x + Math.sign(k) * span[col] * 0.001,
        y = ((male ? 63 : 55) + row[0]) * 0.001;
      // Barycentric material and joint binding to the uncut cheek.
      let found = false;
      for (const [i0, i1, i2] of patch) {
        const a = points[i0],
          b = points[i1],
          c = points[i2];
        const det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (det < 1e-9) continue;
        const u = ((x - a.x) * (c.y - a.y) - (y - a.y) * (c.x - a.x)) / det;
        const v = ((y - a.y) * (b.x - a.x) - (x - a.x) * (b.y - a.y)) / det;
        const w = 1 - u - v;
        if (Math.min(w, u, v) < -1e-6) continue;
        const z = w * a.z + u * b.z + v * c.z + 0.001 * row[1 + col];
        P.set(x, y, z).applyMatrix4(back);
        attributes.position.setXYZ(j, P.x, P.y, P.z);
        const weight = THREE.MathUtils.clamp(
          w * skinWeight.getX(i0) + u * skinWeight.getX(i1) + v * skinWeight.getX(i2),
          0,
          1
        );
        attributes.skinIndex.setXYZW(j, head, neck, 0, 0);
        attributes.skinWeight.setXYZW(j, weight, 1 - weight, 0, 0);
        const uv = g.attributes.uv;
        attributes.uv.setXY(
          j,
          w * uv.getX(i0) + u * uv.getX(i1) + v * uv.getX(i2),
          w * uv.getY(i0) + u * uv.getY(i1) + v * uv.getY(i2)
        );
        N.fromBufferAttribute(normal, i0)
          .multiplyScalar(w)
          .addScaledVector(q.fromBufferAttribute(normal, i1), u)
          .addScaledVector(q.fromBufferAttribute(normal, i2), v)
          .applyMatrix3(toHead);
        if (col > 0 && col < half)
          N.x -= (N.z * Math.sign(k) * (row[col + 2] - row[col])) / (span[col + 1] - span[col - 1]);
        if (r > 0 && r < cuts.length - 1)
          N.y -= (N.z * (next[col + 1] - prev[col + 1])) / (next[0] - prev[0]);
        N.applyMatrix3(toLocal).normalize();
        attributes.normal.setXYZ(j, N.x, N.y, N.z);
        found = true;
        break;
      }
      if (!found) return;
    }
  }
  const last = cuts.length - 1;
  for (let k = -half; k < half; k++) {
    keep.push(middle[0], grid(0, k + 1), grid(0, k), middle[3], grid(last, k), grid(last, k + 1));
    for (let r = 0; r < last; r++) {
      const a = grid(r, k),
        b = grid(r, k + 1),
        c = grid(r + 1, k + 1),
        d = grid(r + 1, k);
      keep.push(a, b, d, d, b, c);
    }
  }
  // Zip to the existing sides. No new point splits a shared outer edge.
  sides.forEach((side, i) => {
    const at = (r: number) => grid(r, i ? half : -half);
    const join = (a: number, b: number, c: number) => keep.push(a, i ? b : c, i ? c : b);
    join(middle[0], side[0], at(0));
    let r = 0,
      j = 0;
    while (r < last || j < 3) {
      if (
        j < 3 &&
        (r === last || points[side[j + 1]].y < ((male ? 63 : 55) + cuts[r + 1][0]) * 0.001)
      ) {
        join(side[j], side[j + 1], at(r));
        j++;
      } else {
        join(side[j], at(r + 1), at(r));
        r++;
      }
    }
    join(middle[3], at(last), side[3]);
  });
  // Ease the two jaw corners into the cheeks. The exported masculine
  // chin ends on a broad shelf; keep the jaw square under the ears.
  // Give coincident corners a shared light response. The original normals
  // describe the broad, flat exported chin, even after the profile changes.
  const corners = new Map<string, THREE.Vector3>();
  const at = new Map<number, { normal: THREE.Vector3; weight: number }>();
  const source = attributes.position;
  for (let i = 0; i < source.count; i++) {
    P.fromBufferAttribute(source, i).applyMatrix4(frame);
    const w =
      THREE.MathUtils.smoothstep(P.z, 0.069, 0.092) *
      (1 - THREE.MathUtils.smoothstep(P.y, 0, 0.023));
    if (!w) continue;
    const key = P.toArray()
      .map((v) => Math.round(v * 1e5))
      .join(',');
    if (!corners.has(key)) corners.set(key, new THREE.Vector3());
    at.set(i, { normal: corners.get(key)!, weight: w });
    const corner = w * THREE.MathUtils.smoothstep(Math.abs(P.x), 0.011, 0.043);
    P.x *= 1 - (male ? 0.103 : 0.028) * corner;
    P.y += (male ? 0.0038 : 0.0016) * corner;
    P.z -= (male ? 0.007 : 0.0022) * corner;
    P.applyMatrix4(back);
    source.setXYZ(i, P.x, P.y, P.z);
  }
  for (let j = 0; j < keep.length; j += 3) {
    const a = keep[j],
      b = keep[j + 1],
      c = keep[j + 2];
    if (!at.has(a) && !at.has(b) && !at.has(c)) continue;
    P.fromBufferAttribute(source, a);
    N.fromBufferAttribute(source, b).sub(P);
    q.fromBufferAttribute(source, c).sub(P);
    N.cross(q).normalize();
    at.get(a)?.normal.add(N);
    at.get(b)?.normal.add(N);
    at.get(c)?.normal.add(N);
  }
  for (const [i, { normal: v, weight }] of at) {
    N.fromBufferAttribute(attributes.normal, i);
    if (v.lengthSq() > 0) N.lerp(v.normalize(), 0.86 * weight).normalize();
    attributes.normal.setXYZ(i, N.x, N.y, N.z);
  }
  for (const [key, attr] of Object.entries(attributes)) g.setAttribute(key, attr);
  g.setIndex(keep);
  g.computeBoundingBox();
  g.computeBoundingSphere();
}
