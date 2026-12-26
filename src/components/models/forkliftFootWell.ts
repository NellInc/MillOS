import * as THREE from 'three';
import { FORKLIFT_CAB_CHAIR, FORKLIFT_CAB_FLOOR } from '../../constants/forkliftCab';

/**
 * The forklift's foot well (art D1), in vehicle metres: a ribbed rubber-black
 * floor plate in front of the seat box, a toe board rising to the cowl, side
 * sills, and a brake and an accelerator on their arms. Merged into the guard
 * (`createForkliftGuardGeometry`), so it costs no draw of its own.
 */
export function createForkliftFootWell(): THREE.BufferGeometry[] {
  const F = FORKLIFT_CAB_FLOOR;
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, lean = 0) =>
    parts.push(new THREE.BoxGeometry(w, h, d).rotateX(lean).translate(x, y, z));
  const depth = F.maxZ - F.minZ;
  box(F.halfWidth * 2, 0.02, depth, 0, F.top - 0.016, (F.maxZ + F.minZ) / 2);
  // Ribs across the plate, for boots with flour on them.
  for (let i = 0; i < 9; i += 1)
    box(F.halfWidth * 2 - 0.05, 0.006, 0.014, 0, F.top - 0.003, F.minZ + 0.03 + i * 0.033);
  // Toe board: up and forward from the plate's front edge to the cowl.
  const rise = F.toeTop - F.top;
  const run = 0.13;
  const lean = -Math.atan2(run, rise);
  box(
    F.halfWidth * 2,
    Math.hypot(rise, run) + 0.01,
    0.014,
    0,
    F.top + rise / 2,
    F.maxZ + run / 2,
    -lean
  );
  // A lip over its top edge, and a sill either side that boots step over.
  box(F.halfWidth * 2 + 0.05, 0.022, 0.05, 0, F.toeTop + 0.006, F.maxZ + run + 0.005);
  for (const side of [-1, 1])
    box(0.018, 0.045, depth, side * (F.halfWidth + 0.004), F.top + 0.008, (F.maxZ + F.minZ) / 2);
  // Pedals: a pad on an arm that comes down off the toe board.
  for (const { x, width } of F.pedals) {
    const padZ = F.maxZ - 0.025;
    box(width, 0.085, 0.012, x, F.top + 0.075, padZ, 0.62);
    for (const rib of [-0.024, 0, 0.024])
      box(width - 0.008, 0.007, 0.008, x, F.top + 0.075 + rib, padZ - 0.008 + rib * 0.71, 0.62);
    box(0.014, 0.1, 0.014, x, F.top + 0.135, padZ + 0.05, 0.75);
  }
  // The chair's plinth: a runner each side and a bellows between them.
  const C = FORKLIFT_CAB_CHAIR;
  for (const side of [-1, 1])
    box(0.03, C.up + 0.006, 0.34, side * 0.115, C.base + C.up / 2, -0.19 - C.back);
  for (let i = 0; i < 3; i += 1)
    box(
      0.2 - (i % 2) * 0.02,
      C.up / 3,
      0.28 - (i % 2) * 0.02,
      0,
      C.base + (C.up / 3) * (i + 0.5),
      -0.19 - C.back
    );
  return parts;
}
