import * as THREE from 'three';
import { CANAL_FOOTBRIDGE_ACCESS, type CANAL_VERGE } from '../../constants/publicRealmLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { waysideFlowers } from './waysideFlowers';

type Fitting = (typeof CANAL_VERGE)[keyof typeof CANAL_VERGE];
type Flowers = ReturnType<typeof waysideFlowers>;
const ground = SITE_LAYOUT.datum.terrain;
const iron = '#203734';
const summer = ['#db3537', '#ffc245', '#fff2c9', '#9671d8', '#ea516b'];

// Retain the dark mortar behind the staggered faces and a separate soil
// surface inside the rim. All four borders use the existing scenery batch.
export function towpathBed(g: PlotGeometry, flowers: Flowers, bed: Fitting, seed: number) {
  const { x, z, width: w, depth: d, height: h } = bed;
  const top = ground + h;
  const run = d - 0.08;
  const count = Math.ceil(run / 0.53);
  const step = run / count;
  g.box([w - 0.106, h - 0.063, run - 0.012], [x, ground + (h - 0.063) * 0.5, z], '#756454');
  for (let row = 0; row < 2; row++) {
    const rise = (h - 0.063) / 2;
    const y = ground + (row + 0.5) * rise;
    for (let i = 0; i < count + row; i++) {
      const a = Math.max(0, (i - row * 0.5) * step);
      const b = Math.min(run, (i + 1 - row * 0.5) * step);
      g.box(
        [w - 0.08, rise - 0.008, b - a - 0.01],
        [x, y, z - run / 2 + (a + b) / 2],
        ['#bfa477', '#a79576', '#ccbb9d', '#b5a893'][(i + row + seed) % 4]
      );
    }
  }
  g.rolled([w, 0.063, d], [x, top - 0.0315, z], '#d5c6a4', 0.013);
  g.box([w - 0.205, 0.018, d - 0.21], [x, top + 0.005, z], '#392a21');
  const n = Math.floor((d - 0.38) / 0.29);
  for (let i = 0; i < n; i++) {
    const phase = (i + seed) % summer.length;
    flowers.plant(
      x + (i % 2 ? -0.14 : 0.14),
      top + 0.012,
      z + (d - 0.51) * (i / (n - 1) - 0.5),
      1.15 + 0.17 * Math.sin(seed + i * 2.37),
      i + seed,
      summer[phase],
      phase === 3
    );
  }
}

// The seats face the water. Raked oak backs, three seat slats and an
// open iron casting at each end, with a timber arm over the arch.
export function towpathSeat(g: PlotGeometry, seat: Fitting) {
  const { x, z, width, depth, height } = seat;
  const half = width / 2;
  for (const end of [-1, 1]) {
    const leg = z + end * (depth / 2 - 0.105);
    for (const side of [-1, 1]) {
      const foot = x + side * (half - 0.053);
      g.box([0.101, 0.03, 0.092], [foot, ground + 0.015, leg], iron);
      g.beam([foot, ground + 0.024, leg], [x + side * 0.098, ground + 0.419, leg], 0.049, iron);
    }
    g.box([width - 0.04, 0.047, 0.056], [x, ground + 0.403, leg], iron);
    g.beam(
      [x + 0.115, ground + 0.413, leg],
      [x + half - 0.028, ground + height - 0.028, leg],
      0.044,
      iron
    );
    g.beam([x - 0.148, ground + 0.425, leg], [x - 0.122, ground + 0.661, leg], 0.037, iron);
    g.rolled([0.375, 0.045, 0.069], [x - 0.018, ground + 0.68, leg], '#8c4d25', 0.013);
    for (const dx of [-0.122, 0.121])
      g.round([x + dx, ground + 0.703, leg], [0.012, 0.004, 0.012], '#cc954f');
  }
  for (let i = -1; i <= 1; i++)
    g.rolled(
      [0.121, 0.043, depth],
      [x - 0.033 + i * 0.13, ground + 0.448, z],
      i ? '#b3703e' : '#9b572b',
      0.008
    );
  for (const rise of [height - 0.211, height - 0.0686]) {
    const centre = x + half - 0.075 - (height - rise) * 0.154;
    g.add(
      new THREE.BoxGeometry(0.044, 0.132, depth)
        .rotateZ(-0.154)
        .translate(centre, ground + rise, z),
      rise > 0.79 ? '#b8753f' : '#93522d'
    );
  }
}

// Alternating bays leave the turned post caps visible from either bank.
// The mounting plates bear on the OUTSIDE of the existing rail, with the
// planting above it, so that neither flower boxes nor hooks narrow the deck.
export function bridgeBaskets(g: PlotGeometry, flowers: Flowers) {
  const bridge = CANAL_FOOTBRIDGE_ACCESS;
  const centre = (bridge.minX + bridge.maxX) / 2;
  const rim = bridge.deckY + 1.01;
  for (let i = 0; i < 7; i++) {
    const side = i % 2 ? -1 : 1;
    const x = centre - 4.25 + i * 1.5;
    const z = bridge.z + side * 1.745;
    g.rolled([1.17, 0.23, 0.316], [x, rim - 0.154, z], '#95512f', 0.015);
    g.rolled([1.213, 0.048, 0.356], [x, rim - 0.024, z], '#66371d', 0.009);
    g.box([1.124, 0.032, 0.266], [x, rim - 0.013, z], '#392418');
    for (const end of [-1, 1]) {
      const at = x + end * 0.439;
      g.box([0.062, 0.098, 0.134], [at, rim - 0.064, bridge.z + side * 1.532], iron);
      g.box([0.045, 0.252, 0.02], [at, rim - 0.164, z + side * 0.16], iron);
      g.box([0.045, 0.032, 0.389], [at, rim - 0.277, z - side * 0.026], iron);
      g.beam([at, rim - 0.057, z - side * 0.203], [at, rim - 0.279, z - side * 0.18], 0.035, iron);
      g.round([at, rim - 0.09, z + side * 0.171], [0.014, 0.014, 0.01], '#d7aa58');
    }
    for (let j = 0; j < 4; j++) {
      const phase = (i * 3 + j) % summer.length;
      flowers.plant(
        x + (j - 1.5) * 0.283,
        rim,
        z + (j % 2 ? -0.021 : 0.021),
        1.02 + 0.12 * Math.cos(i + j * 1.35),
        i * 13 + j,
        summer[phase],
        phase === 3
      );
    }
    for (const drift of [-0.23, 0.17])
      flowers.trail(x + drift, rim, z, side, i + drift * 16, i % 2 ? '#e84765' : '#fff2cf');
  }
}

export function towpathLantern(g: PlotGeometry, { x, z }: Fitting) {
  g.add(new THREE.CylinderGeometry(0.15, 0.2, 0.26, 10).translate(x, ground + 0.13, z), iron);
  g.add(new THREE.CylinderGeometry(0.055, 0.085, 2.34, 10).translate(x, ground + 1.42, z), iron);
  g.box([0.32, 0.045, 0.32], [x, ground + 2.61, z], iron);
  for (const dx of [-0.13, 0.13])
    for (const dz of [-0.13, 0.13])
      g.box([0.024, 0.32, 0.024], [x + dx, ground + 2.79, z + dz], iron);
  g.add(
    new THREE.ConeGeometry(0.24, 0.19, 4).rotateY(Math.PI / 4).translate(x, ground + 3.05, z),
    iron
  );
  g.add(new THREE.SphereGeometry(0.045, 8, 5).translate(x, ground + 3.17, z), '#c49a3a');
}
