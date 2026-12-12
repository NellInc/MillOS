import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { groundPatch, groundStain, wearHash, wornBox } from '../props/wornPaint';
import { slotDrainBounds, YARD_DRAINS, yardIntakeBounds } from './serviceYardDressingLayout';

/**
 * WEAR ON THE SILO-SIDE APRON (round 3, blind round, `frmSiloApronWear`).
 *
 * In `yard` the baseline apron east of the silos carried a dozen replaced
 * slabs and oil stains; the final tree had two or three, and blind readers
 * preferred the baseline in both orders ("uniformly clean, flatter"). The
 * stains were never authored here: they came from `matHardstanding`'s slab
 * hash (`concreteSlab.ts`), and its second pass gathers oil and repairs where
 * a ~25 m use field is high. Over this apron (x 73-94, z 0-45) that field
 * averages 0.29 against 0.49 site-wide, so about 6% of its slabs carry oil
 * where the site carries 31%. A noise field cannot know where plant stands,
 * so this authors what the place itself implies: replaced slabs and cut
 * repairs on the slab grid, inspection covers, oil where trucks stand over the
 * intake grate and drips from the blowers, damp and algae at the silo feet,
 * and silt either side of the drains. Every size, tone, angle and alpha is
 * set or hashed per mark, so none repeats as a stamp. All flat, or 12 mm
 * proud for the covers. World metres.
 */

/** Top of the silo pad and the blower pads (`createSiloApronCraftGeometry`). */
export const SILO_PAD_TOP = 0.16;
/** Silo centres along x 65 and their skirt radius. */
const SILO_ZS = [59, 46, 33, 20, 7] as const;
const SILO_SKIRT_X = 71.1;
/** Blower pads on the silo pad's east edge (`createSiloEastApronCraftGeometry`). */
const BLOWER = { x: 71.55, zs: [52.5, 39.5, 26.5, 13.5] } as const;

const APRON_Y: number = EXTERIOR_LAYERS.groundOverlay;
const PAD_Y = SILO_PAD_TOP + 0.004;

/** Replaced slabs and cut repairs: centre, size, tone, alpha. */
export const SILO_APRON_PATCHES: readonly {
  x: number;
  z: number;
  w: number;
  d: number;
  hex: string;
  alpha: number;
  angle?: number;
}[] = [
  { x: 82.5, z: 17.5, w: 4.9, d: 4.9, hex: '#3c3b37', alpha: 0.3 },
  { x: 87.5, z: 7.5, w: 4.9, d: 4.9, hex: '#d9d4c6', alpha: 0.22 },
  { x: 92.05, z: 22.5, w: 3.9, d: 4.9, hex: '#45433d', alpha: 0.27 },
  { x: 77.95, z: 7.5, w: 4.1, d: 4.9, hex: '#403e39', alpha: 0.26 },
  { x: 87.5, z: 46.2, w: 4.9, d: 2.4, hex: '#d2cdc0', alpha: 0.2 },
  { x: 77.95, z: 37.5, w: 4.1, d: 4.9, hex: '#3f3d38', alpha: 0.24 },
  { x: 92.05, z: 12.5, w: 3.9, d: 2.45, hex: '#43413b', alpha: 0.28 },
  // A reinstated trench across two slabs, between the grate and the drain.
  { x: 85, z: 37.6, w: 9.6, d: 0.7, hex: '#4a4843', alpha: 0.28 },
  { x: 78.3, z: 27.4, w: 1.6, d: 1.1, hex: '#3a3a3c', alpha: 0.32 },
  { x: 90.4, z: 31.2, w: 2.2, d: 1.4, hex: '#cfcabd', alpha: 0.2 },
  { x: 88.6, z: 13.4, w: 1.1, d: 1.0, hex: '#3d3c38', alpha: 0.28, angle: 0.04 },
  { x: 80.9, z: 44.2, w: 1.3, d: 0.9, hex: '#3d3c38', alpha: 0.28 },
];

/** Inspection and valve covers, 12 mm proud: centre and plan size. */
export const SILO_APRON_COVERS: readonly { x: number; z: number; w: number; d: number }[] = [
  { x: 88.6, z: 13.4, w: 0.6, d: 0.6 },
  { x: 78.3, z: 21.5, w: 0.9, d: 0.6 },
  { x: 91.2, z: 38.6, w: 0.6, d: 0.6 },
  { x: 80.9, z: 44.2, w: 0.75, d: 0.5 },
  { x: 86.9, z: 24.6, w: 0.6, d: 0.6 },
  { x: 77.0, z: 33.0, w: 0.45, d: 0.45 },
];
const COVER_HEIGHT = 0.012;

interface Mark {
  x: number;
  z: number;
  r: number;
  alpha: number;
  hex: string;
  y: number;
  squash: number;
  angle: number;
}

const OIL = '#15130f';
const SILT = '#4b4535';
const DAMP = '#3e3b2c';
const RUST = '#4a3a28';

/** Every stain: where, how big, how dark, which way it ran. */
export function siloApronStains(): Mark[] {
  const marks: Mark[] = [];
  const at = (
    x: number,
    z: number,
    r: number,
    alpha: number,
    hex = OIL,
    y = APRON_Y,
    squash = 1,
    angle = 0
  ) => marks.push({ x, z, r, alpha, hex, y, squash, angle });

  // Trucks stand over the intake grate along z: drips off each end and the
  // tyre-dirt either side of the approach.
  at(84.3, 25.6, 0.9, 0.3, OIL, APRON_Y, 0.6, 0.1);
  at(83.6, 34.6, 0.7, 0.26, OIL, APRON_Y, 0.8, -0.3);
  at(85.1, 35.8, 0.38, 0.32);
  at(84.0, 23.2, 0.33, 0.24, OIL, APRON_Y, 0.7, 1.1);
  for (const x of [82.9, 85.15]) at(x, 22.4, 3.0, 0.1, OIL, APRON_Y, 0.14, Math.PI / 2);
  // Where vans and the loader park on the open apron: the old, wide stains.
  at(88.9, 27.2, 1.05, 0.42, OIL, APRON_Y, 0.75, 0.6);
  at(79.6, 16.4, 0.85, 0.38, OIL, APRON_Y, 0.9, -0.4);
  at(90.7, 44.1, 0.95, 0.4, OIL, APRON_Y, 0.65, 1.3);
  at(86.2, 9.8, 0.7, 0.45, OIL, APRON_Y, 0.85, 0.2);
  at(80.3, 30.6, 0.6, 0.36, OIL, APRON_Y, 0.7, 2.1);
  // The hydrant cabinet weeps.
  at(80.4, 36.95, 0.45, 0.24, RUST, APRON_Y, 0.55, 0.3);

  // Blowers drip on their pads, and their wash runs off the silo pad's edge.
  BLOWER.zs.forEach((bz, i) => {
    at(BLOWER.x + 0.25, bz + 0.95, 0.2 + 0.05 * i, 0.4, OIL, PAD_Y, 0.6, 0.4 * i);
    at(BLOWER.x - 0.3, bz - 0.95, 0.15 + 0.03 * i, 0.33, OIL, PAD_Y, 0.8, -0.5 * i);
    at(73.7 + 0.15 * (i % 2), bz + 0.3 * (i - 1.5), 0.5 + 0.1 * i, 0.2, OIL, APRON_Y, 0.4, 0.2);
  });

  // Damp and algae where the silo skirts meet the pad.
  SILO_ZS.forEach((sz, i) => {
    for (const side of [-1, 1])
      at(
        SILO_SKIRT_X + 0.25,
        sz + side * (1.2 + 0.4 * wearHash(sz, side, 3)),
        0.55 + 0.35 * wearHash(sz, side, 5),
        0.2 + 0.08 * wearHash(i, side, 7),
        DAMP,
        PAD_Y,
        0.35,
        Math.PI / 2 + side * 0.3
      );
  });

  // Silt either side of the drains, in runs of varied length and tone.
  for (const drain of YARD_DRAINS) {
    const dx = drain.to[0] - drain.from[0];
    const dz = drain.to[1] - drain.from[1];
    const length = Math.hypot(dx, dz);
    const alongZ = Math.abs(dz) > Math.abs(dx);
    let s = 1.2;
    let k = 0;
    while (s < length - 1) {
      const t = s / length;
      const side = k % 2 === 0 ? 1 : -1;
      const off = 0.55 + 0.25 * wearHash(s, k, 11);
      const cx = drain.from[0] + dx * t + (alongZ ? side * off : 0);
      const cz = drain.from[1] + dz * t + (alongZ ? 0 : side * off);
      at(
        cx,
        cz,
        0.5 + 0.7 * wearHash(k, s, 13),
        0.14 + 0.14 * wearHash(s, 17, k),
        k % 3 === 0 ? DAMP : SILT,
        APRON_Y,
        0.22 + 0.25 * wearHash(19, k, s),
        (alongZ ? Math.PI / 2 : 0) + (wearHash(k, 23, s) - 0.5) * 0.3
      );
      s += 2.1 + 2.4 * wearHash(k, 29, s);
      k++;
    }
  }

  // Odd drips across the open apron, kept off the grate and drains.
  const keepOut = [yardIntakeBounds(), ...YARD_DRAINS.map(slotDrainBounds)];
  for (let i = 0; marks.length < 64 && i < 200; i++) {
    const x = 76.5 + 16.5 * wearHash(i, 31, 3.7);
    const z = 3 + 42 * wearHash(37, i, 1.9);
    const r = 0.2 + 0.75 * wearHash(i, 41, z) ** 2;
    if (keepOut.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r))
      continue;
    at(
      x,
      z,
      r,
      0.3 + 0.25 * wearHash(43, i, x),
      wearHash(i, 47, x) > 0.8 ? RUST : OIL,
      APRON_Y,
      0.5 + 0.5 * wearHash(i, 53, z),
      Math.PI * wearHash(59, i, r)
    );
  }
  return marks;
}

/** The marks as one RGBA decal draw, and the covers as one solid draw. */
export function createSiloApronWearGeometry(): {
  marks: THREE.BufferGeometry;
  covers: THREE.BufferGeometry;
} {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of SILO_APRON_PATCHES)
    parts.push(groundPatch(p.x, p.z, p.w, p.d, p.hex, p.alpha, APRON_Y, p.angle ?? 0));
  for (const m of siloApronStains())
    parts.push(groundStain(m.x, m.z, m.r, m.alpha, m.hex, m.y, m.squash, m.angle));
  const marks = mergeGeometries(
    parts.map((g) => {
      const plain = g.toNonIndexed();
      g.dispose();
      return plain;
    }),
    false
  );
  const covers = mergeGeometries(
    SILO_APRON_COVERS.map(({ x, z, w, d }, i) =>
      wornBox([w, COVER_HEIGHT, d], {
        colour: '#5f625f',
        wear: '#6b4a32',
        chips: 0.5,
        grime: 0.25,
        grimeHeight: 0.02,
        chamfer: 0.006,
        seed: 70 + i,
      }).translate(x, EXTERIOR_LAYERS.ground + COVER_HEIGHT / 2, z)
    ),
    false
  );
  if (!marks || !covers) throw new Error('Could not merge the silo apron wear');
  marks.name = 'silo-apron-wear-marks';
  covers.name = 'silo-apron-covers';
  marks.computeBoundingSphere();
  covers.computeBoundingSphere();
  return { marks, covers };
}
