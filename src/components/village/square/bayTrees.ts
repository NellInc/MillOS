/**
 * The clipped bays by the shop doors as plants of the garden (finShops, on E3): small
 * mounds close together round a dark heart, and bedding at the foot, where a smooth
 * ball stood on a stick with six cut stones under it.
 */
import * as THREE from 'three';
import { artOn } from '../../../runtime/artSwitches';
import { SPECIES } from '../../garden/plantMarks';
import { PotPlants } from '../../garden/potPlants';

export const BAYS_GROW = artOn('finShops') && artOn('E3');
/** Metres: the middle of the crown and its half width, and the earth in the pot. */
export const BAY = { crown: 1.18, round: 0.3, earth: 0.41 } as const;

/** Where a bay stands in its house's frame, and its number. */
export type Bay = readonly [x: number, z: number, seed: number];

const FEET = ['#d8413f', '#f1e7dc', '#e8b440'];

export function plantBays(plants: PotPlants, bays: readonly Bay[], place: THREE.Matrix4) {
  const p = new THREE.Vector3();
  for (const [x, z, seed] of bays) {
    p.set(x, 0, z).applyMatrix4(place);
    for (let i = 0; i < 12; i++) {
      const h = 0.95 - (1.8 * (i + 0.5)) / 12;
      const r = Math.sqrt(1 - h * h) * BAY.round * 0.6;
      const a = seed + i * 2.39996;
      const size = BAY.round * 0.46;
      plants.leaves(
        [p.x + Math.cos(a) * r, p.y + BAY.crown + h * BAY.round * 0.6, p.z + Math.sin(a) * r],
        [size, size, size],
        i % 3 ? '#3f7236' : '#4d8241',
        SPECIES.box
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = seed * 1.3 + i * 1.257;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      plants.leaves(
        [p.x + c * 0.15, p.y + BAY.earth + 0.045, p.z + s * 0.15],
        [0.09, 0.07, 0.09],
        '#5d8f58',
        SPECIES.rose
      );
      plants.bloom(
        [p.x + c * 0.17, p.y + BAY.earth + 0.115, p.z + s * 0.17],
        0.034,
        FEET[(i + seed) % 3],
        [c * 0.6, 1, s * 0.6]
      );
    }
  }
}
