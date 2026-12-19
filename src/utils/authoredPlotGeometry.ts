import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
type Point = readonly [number, number, number];

// Same vertex-colour / premerge construction as AuthoredPropTrim. All static
// detail enters the existing village batch; only live glazing stays separate.
// The common plot layout can go straight into its final GPU buffers. Avoid
// allocating a JS array for every unindexed piece and another for the lot.
function plainChannel(
  a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  size: number,
  count: number
) {
  return (
    a instanceof THREE.BufferAttribute &&
    a.array instanceof Float32Array &&
    !a.normalized &&
    a.itemSize === size &&
    a.count === count &&
    a.gpuType === THREE.FloatType
  );
}
function packPlot(parts: THREE.BufferGeometry[]) {
  let vertices = 0,
    corners = 0;
  for (const part of parts) {
    const a = part.attributes;
    const n = a.position?.count;
    if (
      !n ||
      !plainChannel(a.position, 3, n) ||
      !plainChannel(a.normal, 3, n) ||
      !plainChannel(a.color, 3, n) ||
      !plainChannel(a.uv, 2, n) ||
      Object.keys(a).length !== 4 ||
      Object.keys(part.morphAttributes).length ||
      part.morphTargetsRelative
    )
      return;
    vertices += n;
    corners += part.index?.count ?? n;
  }
  if (!vertices) return;
  const g = new THREE.BufferGeometry();
  const positions = new Float32Array(vertices * 3),
    normals = new Float32Array(vertices * 3),
    colours = new Float32Array(vertices * 3),
    uv = new Float32Array(vertices * 2);
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const indices = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let base = 0,
    at = 0;
  for (const part of parts) {
    const n = part.attributes.position.count;
    const a = part.attributes;
    positions.set(a.position.array, base * 3);
    normals.set(a.normal.array, base * 3);
    colours.set(a.color.array, base * 3);
    uv.set(a.uv.array, base * 2);
    const source = part.index;
    if (source) {
      for (let i = 0; i < source.count; i++) indices[at++] = base + source.getX(i);
    } else {
      for (let i = 0; i < n; i++) indices[at++] = base + i;
    }
    base += n;
  }
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  return g;
}

export class PlotGeometry {
  parts: THREE.BufferGeometry[] = [];
  add(geometry: THREE.BufferGeometry, colour: string) {
    const c = new THREE.Color(colour);
    const values = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < values.length; i += 3) c.toArray(values, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
    this.parts.push(geometry);
  }
  box(size: Point, at: Point, colour: string, yaw = 0) {
    this.add(new THREE.BoxGeometry(...size).rotateY(yaw).translate(...at), colour);
  }
  // Six panels, twelve rolled edges and eight corner caps. Reuse the
  // face normals across each radius: 44 triangles instead of 108, with
  // the same outside dimensions and a little return shade below the lip.
  rolled(size: Point, at: Point, colour: string, radius: number, crown = 0.035) {
    const cut = Math.min(radius, 0.46 * Math.min(...size));
    const positions: number[] = [],
      normals: number[] = [],
      indices: number[] = [];
    const sign = (corner: number, axis: number) => (corner & (1 << axis) ? 1 : -1);
    const face = (a: number, b: number, c: number, d: number, facing: number) => {
      if (facing > 0) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    };
    const length = Math.hypot(1, crown, crown);
    for (let corner = 0; corner < 8; corner++) {
      const base = 3 * corner;
      for (let i = 0; i < 3; i++) {
        for (let axis = 0; axis < 3; axis++) {
          const s = sign(corner, axis);
          positions.push(at[axis] + s * (size[axis] / 2 - (i === axis ? 0 : cut)));
          normals.push((s * (i === axis ? 1 : crown)) / length);
        }
        const j = (i + 1) % 3,
          k = (i + 2) % 3;
        const a = 3 * (1 << j),
          b = 3 * (1 << k);
        if (sign(corner, k) < 0) {
          face(base + i, base + j, base + j + b, base + i + b, sign(corner, i) * sign(corner, j));
          if (sign(corner, j) < 0)
            face(base + i, base + i + a, base + i + a + b, base + i + b, sign(corner, i));
        }
      }
      if (sign(corner, 0) * sign(corner, 1) * sign(corner, 2) > 0)
        indices.push(base, base + 1, base + 2);
      else indices.push(base, base + 2, base + 1);
    }
    const g = new THREE.BufferGeometry().setIndex(indices);
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(48), 2));
    this.add(g, colour);
    const paint = g.getAttribute('color');
    for (let i = 0; i < paint.count; i++) {
      const y = (positions[3 * i + 1] - at[1]) / size[1];
      const gain = 0.92 + 0.26 * y;
      paint.setXYZ(i, paint.getX(i) * gain, paint.getY(i) * gain, paint.getZ(i) * gain);
    }
  }
  round(at: Point, scale: Point, colour: string) {
    this.add(new THREE.IcosahedronGeometry(1, 0).scale(...scale).translate(...at), colour);
  }
  beam(a: Point, b: Point, width: number, colour: string) {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const g = new THREE.BoxGeometry(width, direction.length(), width);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
    );
    this.add(g.translate(...start.add(end).multiplyScalar(0.5).toArray()), colour);
  }
  // Default consumers traverse consecutive triangle corners. A large assembly
  // can instead retain each part's own sharing, without welding seams or
  // changing hard normals. Three needs all inputs to use the same convention.
  finish({ keepIndices = false } = {}) {
    if (keepIndices) {
      const packed = packPlot(this.parts);
      if (packed) {
        new Set(this.parts).forEach((g) => g.dispose());
        packed.computeBoundingBox();
        packed.computeBoundingSphere();
        return packed;
      }
    }
    const parts = this.parts.map((g) => {
      if (!keepIndices) return g.index ? g.toNonIndexed() : g;
      if (g.index) return g;
      const count = g.getAttribute('position').count;
      return g.setIndex(Array.from({ length: count }, (_, i) => i));
    });
    const merged = mergeGeometries(parts);
    new Set([...this.parts, ...parts]).forEach((g) => g.dispose());
    if (!merged) throw new Error('Village plot geometry must have matching attributes');
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }
}
