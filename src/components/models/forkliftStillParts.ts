import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createForkliftForks } from './forkliftForks';

/**
 * Small parts of forklift.glb that never move against each other, drawn as one
 * (art D1). The file has a draw, and a shadow, for each lever, knob, pump and
 * bolt set; these four groups replace sixteen of them, which pays for the new
 * wheel, lamp and floor spot. Every part keeps its place, shape and material.
 */
const STILL_PARTS = [
  {
    under: null,
    names: [
      'forklift-handle-pole-01-29',
      'forklift-handle-end-01-30',
      'forklift-handle-pole-02-31',
      'forklift-handle-end-02-32',
      'forklift-hydraulic01-pumps-34',
      'forklift-hydraulic02-pumps-35',
      'forklift-steering-wheel-pole-40',
    ],
  },
  { under: null, names: ['forklift-chair-37', 'forklift-chair-sides-38'] },
  { under: null, names: ['forklift-base-parts-01-33', 'forklift-base-accent-01-36'] },
  {
    // The fork carriage: it lifts and tilts as one.
    under: 'metal_pole_03_8',
    names: [
      'forklift-fork-10',
      'forklift-fork-grills-01-11',
      'forklift-metal-bolts-12',
      'forklift-metal-plates-06-13',
      'forklift-metal-plates-01-15',
    ],
  },
] as const;

const LEVER = /^forklift-handle-(pole|end)-/;

/** The file packs its corners into small whole numbers, which can't hold a moved part. */
function inFloats(packed: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const loose = new Float32Array(packed.count * 3);
  for (let i = 0; i < packed.count; i += 1)
    loose.set([packed.getX(i), packed.getY(i), packed.getZ(i)], i * 3);
  return new THREE.BufferAttribute(loose, 3);
}

/** Both forklifts are the one model, so they share what was merged from it. */
const mergedFrom = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const forkedFrom = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/**
 * Hides each group's parts in a fresh clone and hangs the merged one in their
 * place. World matrices must be current; a file without a part is left as it is.
 * `ownLevers` (art D2) hides the file's two levers; `ownForks` (art endCars) puts
 * forged forks and a load rest where the file's carriage was.
 */
export function joinForkliftStillParts(
  root: THREE.Object3D,
  ownLevers = false,
  ownForks = false
): void {
  if (ownLevers)
    root.traverse((child) => {
      if (LEVER.test(child.name)) child.visible = false;
    });
  const parts: THREE.Mesh[] = [];
  for (const { under, names: all } of STILL_PARTS) {
    // With D2 the levers stand on the dash's console instead of the bare toe board.
    const names = ownLevers ? all.filter((name) => !LEVER.test(name)) : all;
    const holder = under ? root.getObjectByName(under) : root;
    parts.length = 0;
    for (const name of names) {
      const part = root.getObjectByName(name) as THREE.Mesh | undefined;
      if (part?.isMesh) parts.push(part);
    }
    if (!holder || parts.length !== names.length) continue;
    const forged = ownForks && under !== null;
    let geometry = (forged ? forkedFrom : mergedFrom).get(parts[0].geometry);
    if (!geometry && forged) {
      geometry = createForkliftForks().applyMatrix4(holder.matrixWorld.clone().invert());
      geometry.computeBoundingSphere();
      forkedFrom.set(parts[0].geometry, geometry);
    }
    if (!geometry) {
      const toHolder = holder.matrixWorld.clone().invert();
      const placed = parts.map((part) => {
        const plain = new THREE.BufferGeometry();
        for (const key of ['position', 'normal'])
          plain.setAttribute(key, inFloats(part.geometry.getAttribute(key)));
        plain.setIndex(part.geometry.getIndex()?.clone() ?? null);
        return plain.applyMatrix4(toHolder.clone().multiply(part.matrixWorld));
      });
      const joined = mergeGeometries(placed, false);
      placed.forEach((part) => part.dispose());
      if (!joined) continue;
      joined.computeBoundingSphere();
      geometry = joined;
      mergedFrom.set(parts[0].geometry, geometry);
    }
    const mesh = new THREE.Mesh(geometry, parts[0].material);
    mesh.name = `forklift-still-${parts[0].name}`;
    mesh.castShadow = mesh.receiveShadow = true;
    parts.forEach((part) => (part.visible = false));
    holder.add(mesh);
  }
}
