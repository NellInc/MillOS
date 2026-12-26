/**
 * The two flower beds at the bus stop (finWater). Each was a row of boxes with a slab of
 * soil lying on top and six paper flowers in it, like a tray. A bed is a trough: a dressed
 * stone kerb all round, the soil a hand below its rim, and plants close enough to touch,
 * tall ones down the middle and low ones that lean over the stone.
 */
import * as THREE from 'three';
import type { GardenPlot } from '../garden/gardenPlot';
import { SPECIES } from '../garden/plantMarks';

const chance = (n: number, k: number) => {
  const v = Math.sin(n * 57.3 + k * 131.9) * 43758.5453;
  return v - Math.floor(v);
};

/** Outside of the walls and of the coping, the coping's top, and the soil's. */
const WALL = 0.57,
  COPING = 0.61,
  RIM = 0.2625,
  SOIL = 0.2,
  THICK = 0.15;
const STONES = ['#969083', '#9d9789', '#8d877a', '#a19a8b'] as const;
/** What grows along a run: a drift of one kind gives way to the next. */
const LOW = [
  ['#5b8a3f', '#e2473a', SPECIES.geranium],
  ['#6b9448', '#f0a52c', SPECIES.rose],
  ['#5f9145', '#f3ead9', SPECIES.geranium],
  ['#739a55', '#d9628a', SPECIES.herb],
] as const;

/** One bed round x, from `from` to `to` along z. */
export function stopBed(g: GardenPlot, x: number, from: number, to: number, seed: number) {
  const long = to - from;
  const middle = (from + to) / 2;
  for (const side of [-1, 1]) {
    g.box(
      [THICK - 0.02, RIM - 0.045, long - 0.04],
      [x + side * (WALL - THICK / 2), (RIM - 0.045) / 2, middle],
      '#746f64'
    );
    g.box(
      [WALL * 2 - 0.02, RIM - 0.045, THICK - 0.02],
      [x, (RIM - 0.045) / 2, middle + side * (long / 2 - THICK / 2 - 0.02)],
      '#746f64'
    );
    // Coping stones a stride long, no two quite alike, with open joints.
    const count = Math.round(long / 0.92);
    for (let i = 0; i < count; i++)
      g.box(
        [THICK + 0.03, 0.045, long / count - 0.012],
        [
          x + side * (COPING - (THICK + 0.03) / 2),
          RIM - 0.0225 + 0.002 * chance(i, side),
          from + ((i + 0.5) * long) / count,
        ],
        STONES[Math.floor(chance(i + seed, side + 3) * 3.999)]
      );
    g.box(
      [(COPING - THICK - 0.03) * 2 - 0.012, 0.044, THICK + 0.03],
      [x, RIM - 0.0225, middle + side * (long / 2 - (THICK + 0.03) / 2)],
      STONES[(seed + side + 1) % 4]
    );
  }
  // Tilled earth: a sheet a little higher along the middle.
  const earth = new THREE.PlaneGeometry(2 * (WALL - THICK) + 0.04, long - 2 * THICK, 2, 1)
    .rotateX(-Math.PI / 2)
    .translate(x, SOIL - 0.02, middle);
  const at = earth.getAttribute('position');
  for (let i = 0; i < at.count; i++) if (Math.abs(at.getX(i) - x) < 0.1) at.setY(i, SOIL + 0.035);
  earth.computeVertexNormals();
  g.add(earth, '#3a2b20');

  const rows = Math.round((long - 0.36) / 0.31);
  for (let r = 0; r < rows; r++) {
    const z = from + 0.18 + ((r + 0.5) * (long - 0.36)) / rows;
    const n = seed * 31 + r;
    // Down the middle, lavender and blue salvia stand in clumps of three rows.
    const tall = 0.24 + 0.1 * chance(n, 1);
    const [mx, mz] = [x + 0.12 * (chance(n, 2) - 0.5), z + 0.08 * (chance(n, 3) - 0.5)];
    const violet = Math.floor(r / 3) % 2 === 0;
    g.leaves(
      [mx, SOIL + tall * 0.52, mz],
      [0.17, tall * 0.58, 0.17],
      violet ? '#7f9a78' : '#5d8a48',
      SPECIES.herb
    );
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + n;
      const out = 0.09 + 0.05 * chance(n, k + 5);
      g.spike(
        [mx + Math.cos(a) * out, SOIL + tall + 0.05, mz + Math.sin(a) * out],
        0.2 + 0.07 * chance(n, k + 9),
        violet ? (k % 2 ? '#8f7cc6' : '#a08fd6') : k % 2 ? '#5b6fc0' : '#7c8bd2',
        [Math.cos(a) * 0.22, 1, Math.sin(a) * 0.22]
      );
    }
    for (const side of [-1, 1]) {
      // Low mounds along the stone, some of them over it.
      const m = n * 2 + side;
      const [leaf, flower, species] = LOW[(Math.floor((r + (side > 0 ? 2 : 0)) / 3) + seed) % 4];
      const high = 0.1 + 0.045 * chance(m, 1);
      const wide = 0.155 + 0.03 * chance(m, 2);
      const spot = [
        x + side * (0.31 + 0.07 * chance(m, 3)),
        SOIL + high * 0.75,
        z + 0.1 * (chance(m, 4) - 0.5),
      ] as const;
      const half = [wide, high, wide] as const;
      g.leaves(spot, half, leaf, species);
      if (chance(m, 5) < 0.8)
        g.flowers(spot, half, [spot[0] + side * 0.05, spot[1] + high, spot[2]], 0.046, flower, 2);
    }
  }
}
