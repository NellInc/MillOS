import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WorkerBodyType } from './workerTypes';

/**
 * Ear defenders for a hard hat (art entry C7): each cup on a sprung arm that clips into
 * the slot in the helmet's side. The old band went over the top and stood clear of the
 * shell like a hoop. Metres about the middle of the ears, where the cups hang.
 */
const SIDES = {
  masculine: { cup: 0.133, brim: 0.119, slot: 0.099, height: 0.058 },
  feminine: { cup: 0.123, brim: 0.12, slot: 0.099, height: 0.055 },
} as const;
const made = new Map<WorkerBodyType, THREE.BufferGeometry>();

export function helmetEarArms(body: WorkerBodyType): THREE.BufferGeometry {
  const known = made.get(body);
  if (known) return known;
  const { cup, brim, slot, height } = SIDES[body];
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    // A fork over the cup, then one flat arm up the outside of the brim to the slot.
    for (const z of [-0.022, 0.022])
      parts.push(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(side * (cup - 0.01), -0.002, z * 1.25),
            new THREE.Vector3(side * (cup + 0.003), 0.012, z * 1.1),
            new THREE.Vector3(side * (cup + 0.006), 0.034, z * 0.35),
          ]),
          6,
          0.0032,
          6
        )
      );
    const arm = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (cup + 0.006), 0.03, 0),
        new THREE.Vector3(side * (brim + 0.006), 0.048, 0),
        new THREE.Vector3(side * (slot + 0.013), height - 0.004, 0),
        new THREE.Vector3(side * (slot + 0.003), height + 0.012, 0),
      ]),
      8,
      0.0042,
      6
    );
    arm.scale(1, 1, 2.3);
    parts.push(
      arm,
      new RoundedBoxGeometry(0.016, 0.026, 0.036, 1, 0.004).translate(
        side * (slot + 0.002),
        height + 0.01,
        0
      )
    );
  }
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error('Ear defender arms need matching attributes');
  geometry.computeBoundingSphere();
  made.set(body, geometry);
  return geometry;
}
