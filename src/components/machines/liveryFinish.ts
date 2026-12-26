import * as THREE from 'three';
import { millOn } from '../../constants/millFinish';

/** [roughness, metalness] of what the machines are made of. */
export const LIVERY_FINISH = {
  /** Brushed paint on sheet and castings. */
  paint: [0.52, 0.04],
  /** What hands polish. */
  brass: [0.3, 0.62],
  /** Beads, bands and hinges nobody touches. */
  dullBrass: [0.52, 0.42],
  steel: [0.42, 0.5],
  /** Bare iron, rubber, and whatever is black. */
  iron: [0.8, 0.12],
} as const;

/** What a part is made of, told from the colour it is painted (linear). */
export function liveryStuff(r: number, g: number, b: number): keyof typeof LIVERY_FINISH {
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  if (high < 0.045 || (high < 0.085 && low > high * 0.3)) return 'iron';
  // Steel is a cold grey; stone and flour are warm ones.
  if (high < low * 1.32 && b > r * 0.92) return high > 0.3 ? 'steel' : 'iron';
  // Brass is a warm yellow with some blue left in it; ochre paint, signal yellow and red have less.
  if (r === high && g > r * 0.42 && g < r * 0.72 && b > r * 0.09 && b < r * 0.34)
    return r > 0.55 ? 'brass' : 'dullBrass';
  return 'paint';
}

/**
 * Gives every corner of a machine's shape the finish of its own colour, in the
 * attribute the static batches already carry theirs in (`finishStream.ts`): one
 * paint and one draw, but brass, enamel, iron and steel each shine in their own way.
 * Whatever wears `LIVERY` has to pass through here.
 */
export function dressLivery<T extends THREE.BufferGeometry | null>(geometry: T): T {
  // ART finMills: this line goes when finMills is on for good
  if (!millOn(2)) return geometry;
  const colour = geometry?.getAttribute('color');
  if (!geometry || !colour || geometry.hasAttribute('millFinish')) return geometry;
  const finish = new Float32Array(colour.count * 2);
  for (let i = 0; i < colour.count; i++)
    finish.set(LIVERY_FINISH[liveryStuff(colour.getX(i), colour.getY(i), colour.getZ(i))], i * 2);
  geometry.setAttribute('millFinish', new THREE.BufferAttribute(finish, 2));
  return geometry;
}
