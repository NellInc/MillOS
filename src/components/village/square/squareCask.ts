import * as THREE from 'three';
import type { HouseMesh } from './houseMesh';

/** A cask with four hoops, standing on its end. */
export function cask(m: HouseMesh, x: number, z: number, height = 0.82, colour = '#8a5d36') {
  const r = height * 0.33;
  const swell = (t: number) => r * (0.8 + 0.2 * Math.sin(Math.PI * t));
  const line = [0, 0.18, 0.5, 0.82, 1].map((t) => new THREE.Vector2(swell(t), t * height));
  m.add(new THREE.LatheGeometry(line, 11).translate(x, 0, z), colour);
  m.add(
    new THREE.CircleGeometry(r * 0.76, 11).rotateX(-Math.PI / 2).translate(x, height - 0.03, z),
    '#6d4829'
  );
  for (const t of [0.06, 0.27, 0.73, 0.94]) {
    const q = swell(t) + 0.006;
    m.add(
      new THREE.CylinderGeometry(q, q, 0.04, 11, 1, true).translate(x, t * height, z),
      '#4b4f50'
    );
  }
}
