/**
 * The canal's head, above the lock (ART E8boat): the mouth of the feeder that keeps the
 * upper pound full, the paddle over it with its rack and wheel, and the rushes that grow
 * in the still corners. Part of the lockside furniture's one mesh.
 */
import * as THREE from 'three';
import {
  CANAL_HALF_WATER,
  CANAL_LEVELS,
  CANAL_SOUTH,
  CANAL_X,
} from '../../constants/canalLockLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const STONE = ['#a79d8a', '#b0a692', '#93897a'] as const;
const IRON = '#242b2d';
const OAK = '#5d4c39';
const DARK = '#0b0e0d';
const RUSH = ['#4c6a35', '#5d7a3c', '#6f8242', '#3f5a30'] as const;

export function addCanalHead(g: PlotGeometry): void {
  const water = CANAL_LEVELS.high;
  const top = CANAL_LEVELS.highCoping;
  const face = CANAL_SOUTH;
  // The mouth: a flat arch, all but drowned, its ring of cut stones a little proud.
  const half = 0.95;
  const rise = 0.17;
  const height = (x: number) => water - 0.02 + rise * Math.sqrt(1 - (x / half) ** 2);
  const mouth = new THREE.Shape();
  mouth.moveTo(-half, water - 0.4);
  for (let i = 0; i <= 12; i++) {
    const x = -half * Math.cos((Math.PI * i) / 12);
    mouth.lineTo(x, height(x * 0.999));
  }
  mouth.lineTo(half, water - 0.4);
  g.add(
    new THREE.ShapeGeometry(mouth, 1).rotateY(Math.PI).translate(CANAL_X, 0, face - 0.012),
    DARK
  );
  const stones = 9;
  for (let i = 0; i < stones; i++) {
    const a = Math.PI * ((i + 0.5) / stones);
    const x = -(half + 0.06) * Math.cos(a);
    const key = i === (stones - 1) / 2;
    const y = water + (rise + 0.055) * Math.sin(a);
    g.add(
      new THREE.BoxGeometry(0.2, key ? 0.17 : 0.13, 0.12)
        .rotateZ(-Math.cos(a) * -0.5)
        .translate(CANAL_X + x, y, face - 0.035),
      STONE[i % 3]
    );
  }
  // Its paddle: two oak posts and a head beam, the iron rack up the middle, the wheel.
  const z = face - 0.13;
  for (const x of [-0.46, 0.46])
    g.box([0.13, 1.72, 0.13], [CANAL_X + x, top - 0.35 + 0.86, z], OAK);
  g.box([1.24, 0.15, 0.17], [CANAL_X, top + 1.3, z], OAK);
  g.box([0.84, 0.46, 0.05], [CANAL_X, water + 0.13, z], OAK);
  g.box([0.05, 1.75, 0.035], [CANAL_X, top + 0.72, z - 0.01], IRON);
  g.box([0.22, 0.26, 0.16], [CANAL_X + 0.04, top + 1.24, z - 0.12], IRON);
  g.add(
    new THREE.TorusGeometry(0.21, 0.016, 6, 20).translate(CANAL_X + 0.09, top + 1.24, z - 0.26),
    IRON
  );
  for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3])
    g.add(
      new THREE.BoxGeometry(0.4, 0.018, 0.014)
        .rotateZ(turn)
        .translate(CANAL_X + 0.09, top + 1.24, z - 0.26),
      IRON
    );
  // Iron straps tie the posts back to the coping.
  for (const x of [-0.46, 0.46]) g.box([0.06, 0.02, 0.5], [CANAL_X + x, top + 0.02, z + 0.3], IRON);
  // Rushes in both corners, thinning out from the bank.
  for (const side of [-1, 1] as const)
    for (let i = 0; i < 46; i++) {
      const chance = (k: number) => {
        const s = Math.sin(i * 12.9898 + k * 78.233 + side * 3.7) * 43758.5453;
        return s - Math.floor(s);
      };
      const out = 0.08 + 1.15 * chance(1) ** 1.6;
      const away = 0.1 + (1.5 - 0.9 * out) * chance(2);
      const tall = 0.55 + 0.75 * chance(3) - 0.2 * out;
      const lean = 0.26 * (chance(4) - 0.35);
      const blade = new THREE.ConeGeometry(0.021, tall, 3, 1, true).translate(0, tall / 2, 0);
      g.add(
        blade
          .rotateZ(side * lean)
          .rotateY(chance(5) * 1.2 - 0.6)
          .translate(CANAL_X + side * (CANAL_HALF_WATER - out), water - 0.05, face - away),
        RUSH[i % 4]
      );
      if (i % 7 === 0)
        g.add(
          new THREE.CylinderGeometry(0.021, 0.021, 0.13, 6)
            .translate(0, tall * 0.9, 0)
            .rotateZ(side * lean)
            .rotateY(chance(5) * 1.2 - 0.6)
            .translate(CANAL_X + side * (CANAL_HALF_WATER - out), water - 0.05, face - away),
          '#5b3d24'
        );
    }
}
