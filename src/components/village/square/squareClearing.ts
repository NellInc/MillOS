import * as THREE from 'three';
import { carryGarden } from '../../garden/gardenPlot';

type Span = readonly [number, number];
interface Region {
  readonly x: Span;
  readonly y: Span;
  readonly z: Span;
}

/** What stood in the gap between the butcher and the baker, in the village's frame. */
const GONE: readonly Region[] = [
  // Where the bookshop and the post office stand now, and the ends of the old beds behind.
  { x: [17.72, 23.1], y: [0.05, 4], z: [-7.6, 2.6] },
  // The stepping stones as far as the arch's back: the way through is flagged (`post`).
  { x: [16.1, 22.95], y: [-0.01, 0.04], z: [-3.4, -1.6] },
  // The butcher's sign that reached across the bookshop's front.
  { x: [17.2, 17.78], y: [2.3, 3.2], z: [-7.62, -6.55] },
];
/** What stood in front of a new door, and how far it moves along the street. */
const MOVED: readonly (Region & { readonly by: number })[] = [
  // The delivery bicycle leans under the bookshop's window.
  { x: [16.8, 17.55], y: [0, 1], z: [-0.1, 1.5], by: -7.1 },
  // An urn stood in half of the bookshop's doorway.
  { x: [16.74, 17.46], y: [0, 1.4], z: [-4.76, -4.06], by: 0.22 },
  // The flower barrel stands between the post office and the baker.
  { x: [16, 16.95], y: [0, 1.4], z: [0.95, 1.95], by: 0.88 },
];

/** A copy of merged street furniture with those pieces taken out or moved along. */
export function clearedForFronts(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source;
  const at = flat.getAttribute('position');
  // A face belongs to a region by its plan and by its top: sides that run down to the ground
  // go with what they carry, and paving, which is lower than 5 cm, stays.
  const inside = (r: Region, i: number) => {
    let top = -Infinity;
    for (let k = i; k < i + 3; k++) {
      const [x, z] = [at.getX(k), at.getZ(k)];
      if (x < r.x[0] || x > r.x[1] || z < r.z[0] || z > r.z[1]) return false;
      top = Math.max(top, at.getY(k));
    }
    return top >= r.y[0] && top <= r.y[1];
  };
  const kept: number[] = [];
  const shift: number[] = [];
  for (let i = 0; i < at.count; i += 3) {
    if (GONE.some((r) => inside(r, i))) continue;
    kept.push(i, i + 1, i + 2);
    shift.push(MOVED.find((r) => inside(r, i))?.by ?? 0);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, from] of Object.entries(flat.attributes)) {
    const size = from.itemSize;
    const values = new Float32Array(kept.length * size);
    kept.forEach((i, j) => {
      for (let k = 0; k < size; k++) values[j * size + k] = from.getComponent(i, k);
    });
    if (name === 'position')
      kept.forEach((_, j) => {
        values[j * 3 + 2] += shift[Math.floor(j / 3)];
      });
    out.setAttribute(name, new THREE.BufferAttribute(values, size));
  }
  if (flat !== source) flat.dispose();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  carryGarden(out, source, (x, y, z) => {
    const holds = (r: Region) =>
      x >= r.x[0] && x <= r.x[1] && y >= r.y[0] && y <= r.y[1] && z >= r.z[0] && z <= r.z[1];
    return GONE.some(holds) ? null : [x, y, z + (MOVED.find(holds)?.by ?? 0)];
  });
  return out;
}
