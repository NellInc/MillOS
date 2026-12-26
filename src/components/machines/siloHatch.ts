/**
 * The silo's ground hatch as a galvanised door (art entry finYard): a frame on the sheet, a
 * door a finger proud of it, two hinges on the ladder's side and four clamps.
 *
 * It is a unit box to the instance matrix, which makes it about 1.07 m wide, 1.2 m high and
 * 0.107 m thick (`SILO_ACCESS_LAYOUT.hatchSize` through the silo's own scale), so what must
 * look square or round is drawn in those proportions here.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const [WIDE, HIGH, THICK] = [1.067, 1.2, 0.107];

export function siloHatchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  /** A box in metres from the hatch's middle, front at `z`. */
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    parts.push(
      new THREE.BoxGeometry(w / WIDE, h / HIGH, d / THICK).translate(
        x / WIDE,
        y / HIGH,
        (z - d / 2) / THICK
      )
    );
  const [w, h] = [0.86, 1.0];
  const face = THICK / 2;
  box(w + 0.16, h + 0.16, 0.07, 0, 0, face - 0.045);
  box(w, h, 0.09, 0, 0, face - 0.018);
  // A pressed cross stiffens the door; the caution plate sits in its middle.
  for (const y of [-0.36, 0.36]) box(w - 0.12, 0.045, 0.02, 0, y, face - 0.004);
  for (const x of [-0.34, 0.34]) box(0.045, h - 0.24, 0.02, x, 0, face - 0.004);
  for (const y of [-0.32, 0.32]) {
    box(0.2, 0.07, 0.03, -w / 2 - 0.01, y, face);
    parts.push(
      new THREE.CylinderGeometry(0.024 / WIDE, 0.024 / WIDE, 0.13 / HIGH, 8)
        .scale(1, 1, WIDE / THICK)
        .translate((-w / 2 - 0.05) / WIDE, y / HIGH, (face - 0.006) / THICK)
    );
  }
  for (const [x, y] of [
    [w / 2, 0.32],
    [w / 2, -0.32],
    [0, h / 2],
    [0, -h / 2],
  ]) {
    const upright = x === 0;
    box(upright ? 0.06 : 0.17, upright ? 0.17 : 0.06, 0.028, x, y, face + 0.006);
    box(0.045, 0.045, 0.04, x * 1.07, y * 1.06, face + 0.02);
  }
  const g = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  g.name = 'silo-hatch-door';
  return g;
}
