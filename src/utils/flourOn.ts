import * as THREE from 'three';

/** Dry flour as paint: a warm white, the same on steel, cloth and boots (B4). */
export const FLOUR_PAINT = new THREE.Color('#ece4d1');

/** Smooth, repeatable 0 to 1 from a place: for the ragged edge of a dusting. */
export function flourGrain(x: number, y: number, z: number): number {
  const n =
    Math.sin(x * 5.1 + 1.3 * Math.sin(y * 4.3 + z)) +
    Math.sin(y * 7.7 + 1.7 * Math.sin(z * 5.9 + x * 2.1)) +
    Math.sin(z * 9.1 + 1.1 * Math.sin(x * 8.3 - y * 3.7));
  return 0.5 + n / 6;
}

/**
 * Dusts a vertex-coloured shape. `cover` gives each corner 0 (clean) to 1 (white).
 * `paint` is the material's own colour, which the corner's colour is multiplied by.
 */
export function flourOn(
  geometry: THREE.BufferGeometry,
  cover: (x: number, y: number, z: number, i: number) => number,
  paint?: THREE.Color
): void {
  const position = geometry.getAttribute('position');
  const prior = geometry.getAttribute('color');
  // In place where it can be: others keep hold of a garment's colours.
  const own =
    prior instanceof THREE.BufferAttribute &&
    prior.array instanceof Float32Array &&
    prior.itemSize === 3;
  const colour = own ? (prior.array as Float32Array) : new Float32Array(position.count * 3);
  const part = (c: number) => Math.max(c, 0.004);
  const r = FLOUR_PAINT.r / part(paint?.r ?? 1);
  const g = FLOUR_PAINT.g / part(paint?.g ?? 1);
  const b = FLOUR_PAINT.b / part(paint?.b ?? 1);
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp(
      cover(position.getX(i), position.getY(i), position.getZ(i), i),
      0,
      1
    );
    colour[i * 3] = (prior?.getX(i) ?? 1) * (1 - t) + r * t;
    colour[i * 3 + 1] = (prior?.getY(i) ?? 1) * (1 - t) + g * t;
    colour[i * 3 + 2] = (prior?.getZ(i) ?? 1) * (1 - t) + b * t;
  }
  if (own) prior.needsUpdate = true;
  else geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
}
