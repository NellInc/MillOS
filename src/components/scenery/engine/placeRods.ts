import type * as THREE from 'three';
import { createRodPose, ENGINE, sampleRods } from './engineLayout';
import type { RodsGeometry } from './engineShapes';

const _rod = createRodPose();

/**
 * Carry the rods to where the wheels have turned them. Each part is rigid: the
 * coupling rod goes round with the pins and stays level, the connecting rod
 * swings about the pin, the crosshead slides. The swing is under nine degrees,
 * so the normals are left as they were made.
 * Working if every pin stays in its boss through a whole turn.
 */
export function placeRods({ geometry, ranges, rest }: RodsGeometry, turn: number): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const to = position.array as Float32Array;
  const axleY = ENGINE.wheelRadius;
  for (let r = 0; r < ranges.length; r++) {
    const range = ranges[r];
    const { pinY, pinZ, crossheadZ, tilt } = sampleRods(turn, range.side, _rod);
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const bigEndZ = ENGINE.drivers[1] + pinZ;
    for (let i = range.coupling * 3; i < range.connecting * 3; i += 3) {
      to[i + 1] = rest[i + 1] + axleY + pinY;
      to[i + 2] = rest[i + 2] + pinZ;
    }
    for (let i = range.connecting * 3; i < range.crosshead * 3; i += 3) {
      const y = rest[i + 1];
      const z = rest[i + 2];
      // Tilted so that its far end comes down to the axle's height.
      to[i + 1] = axleY + pinY + y * c - z * s;
      to[i + 2] = bigEndZ + y * s + z * c;
    }
    for (let i = range.crosshead * 3; i < range.end * 3; i += 3) {
      to[i + 1] = rest[i + 1] + axleY;
      to[i + 2] = rest[i + 2] + crossheadZ;
    }
  }
  position.needsUpdate = true;
}
