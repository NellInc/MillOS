/**
 * THE VILLAGE BENCHES' CAST-IRON ENDS (endStreet).
 *
 * Some twenty benches stood on two solid slabs, black from the ground to the seat. A real
 * bench end is an open casting: two bowed legs on small feet, a rail between them, and
 * two openings under the seat with a bar down the middle. It fills the slab's box exactly,
 * so whatever touched the slab (seat, rail, tie bar) still touches iron.
 */
import * as THREE from 'three';

type P = readonly [z: number, y: number];
/** In halves of the box: z from back to front, y from the ground to the seat. */
const OUTLINE: readonly P[] = [
  [-1, -1],
  [-0.78, -1],
  [-0.7, -0.44],
  [0.7, -0.44],
  [0.78, -1],
  [1, -1],
  [0.92, -0.6],
  [0.76, -0.1],
  [0.8, 0.5],
  [1, 0.82],
  [1, 1],
  [-1, 1],
  [-1, 0.82],
  [-0.8, 0.5],
  [-0.76, -0.1],
  [-0.92, -0.6],
];
const OPENING: readonly P[] = [
  [0.1, -0.26],
  [0.62, -0.26],
  [0.56, -0.02],
  [0.6, 0.46],
  [0.34, 0.74],
  [0.1, 0.5],
];

/** One bench end in the box `width` (across the bench) by `height` by `depth`, centred. */
export function benchEnd(width: number, height: number, depth: number): THREE.BufferGeometry {
  const to = ([z, y]: P, side = 1) => new THREE.Vector2((side * z * depth) / 2, (y * height) / 2);
  const shape = new THREE.Shape(OUTLINE.map((p) => to(p)));
  shape.holes = [1, -1].map((side) => new THREE.Path(OPENING.map((p) => to(p, side))));
  const thick = width * 0.62;
  const plate = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
  // Drawn in x and y with its thickness along z; it stands across the bench.
  plate.translate(0, 0, -thick / 2).rotateY(-Math.PI / 2);
  const count = plate.attributes.position.count;
  plate.setIndex(Array.from({ length: count }, (_, i) => i));
  return plate;
}
