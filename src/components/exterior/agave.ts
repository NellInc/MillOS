/**
 * An agave as it grows: a flat outer ring of broad leaves, each a gutter with a
 * dark point, round a tight cone of upright ones (finishing round, station 5).
 * The old ones were cones whose points leaned inward, like a folded umbrella.
 */
import * as THREE from 'three';

type AddPart = (geometry: THREE.BufferGeometry, colour: string) => unknown;

/**
 * One leaf from the heart out along +x, `rise` its angle at the foot and `end` at the
 * point, so that it arches. Four corners to a section: two edges, a gutter, a keel.
 */
function leaf(long: number, wide: number, rise: number, end: number): THREE.BufferGeometry {
  const sections = [
    [0, 0.62],
    [0.34, 1],
    [0.72, 0.68],
  ] as const;
  const points: number[] = [];
  let x = 0;
  let y = 0;
  let last = 0;
  const step = (t: number) => {
    const angle = rise + (end - rise) * ((t + last) / 2);
    x += Math.cos(angle) * long * (t - last);
    y += Math.sin(angle) * long * (t - last);
    last = t;
    return rise + (end - rise) * t;
  };
  for (const [t, w] of sections) {
    const angle = step(t);
    const half = (wide * w) / 2;
    const [ux, uy] = [-Math.sin(angle), Math.cos(angle)];
    const dip = half * 0.16;
    const keel = half * 0.52 * (1 - t * 0.5);
    points.push(x + ux * half * 0.24, y + uy * half * 0.24, -half);
    points.push(x - ux * dip, y - uy * dip, 0);
    points.push(x + ux * half * 0.24, y + uy * half * 0.24, half);
    points.push(x - ux * keel, y - uy * keel, 0);
  }
  step(1);
  points.push(x, y, 0);
  const index: number[] = [];
  for (let s = 0; s < 2; s++)
    for (let k = 0; k < 4; k++) {
      const a = s * 4 + k;
      const b = s * 4 + ((k + 1) % 4);
      index.push(a, b, a + 4, b, b + 4, a + 4);
    }
  for (let k = 0; k < 4; k++) index.push(8 + k, 8 + ((k + 1) % 4), 12);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(26).fill(0), 2));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

const OUTER = ['#6d9a8a', '#5f8c7d', '#79a596'];
const INNER = ['#86b0a0', '#93baa9'];

/** A rosette `size` metres from its heart to the points of its outer leaves, foot at `at`. */
export function addAgave(add: AddPart, at: readonly [number, number, number], size: number): void {
  const [x, y, z] = at;
  const from = Math.sin(x * 12.9 + z * 78.2) * 3;
  const put = (g: THREE.BufferGeometry, a: number, out: number, up: number, colour: string) =>
    add(g.translate(out, up, 0).rotateY(a).translate(x, y, z), colour);
  for (let i = 0; i < 7; i++) {
    const k = Math.abs(Math.sin(from + i * 2.7));
    put(
      leaf(size * (0.9 + 0.12 * k), size * 0.25, 0.34 + 0.16 * k, 0.72 + 0.2 * k),
      from + (i * Math.PI * 2) / 7,
      size * 0.05,
      size * 0.03,
      OUTER[i % 3]
    );
  }
  for (let i = 0; i < 6; i++) {
    const k = Math.abs(Math.sin(from + i * 1.9));
    put(
      leaf(size * (0.78 + 0.1 * k), size * 0.2, 0.92 + 0.1 * k, 1.22 + 0.12 * k),
      from + 0.3 + (i * Math.PI * 2) / 6,
      size * 0.03,
      size * 0.07,
      INNER[i % 2]
    );
  }
}
