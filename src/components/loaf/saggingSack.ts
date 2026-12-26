/**
 * The mill's sack as it hangs over two arms (art entry C13): its ends droop, the flour goes
 * down into its lower half, and the upper half is slack. One shape for the one sack that is
 * carried, bent from the shared one while it is lifted.
 */
import type * as THREE from 'three';
import { getMillSackGeometry, MILL_SACK } from '../../utils/millSack';

const HALF_LONG = MILL_SACK.length / 2;
const HALF_WIDE = MILL_SACK.width / 2;
/** How far the ends hang below the middle, m of the full-size sack. */
const DROOP = 0.13;

const flat = getMillSackGeometry('strong', false, true);
const geometry = flat.clone();
geometry.name = 'loaf-sack-held';
const at = flat.getAttribute('position') as THREE.BufferAttribute;
const bent = geometry.getAttribute('position') as THREE.BufferAttribute;
let share = 0;

export const sagging = {
  geometry,
  /** 0 lying flat, 1 hanging. The sack is carried on its long edge: its own -x is down. */
  by(to: number) {
    if (Math.abs(to - share) < 1e-4) return;
    share = to;
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const end = (z / HALF_LONG) ** 2;
      const low = -x / HALF_WIDE;
      const full = low > 0 ? 1 + 0.34 * low : 1 + 0.3 * low;
      bent.setXYZ(
        i,
        x - share * (DROOP * end + (low < 0 ? 0.05 * (1 - end) * -low : 0)),
        y * (1 + (full * (1 - 0.18 * end) - 1) * share),
        z * (1 - 0.05 * share)
      );
    }
    bent.needsUpdate = true;
  },
};
