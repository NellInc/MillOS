/**
 * WHAT WAITS OUT OF DOORS (art entry finYard): empties, a stack under a tied sheet, a wire
 * cage of folded sacks, a broken pallet. Flour never stands in the rain. They take the
 * places of the yard's five dressing loads, on the same footprints, so the layout and what
 * a walker meets are unchanged.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { DockDressingItem } from './dockYardDressingLayout';

/** Loads whose place is taken by a pile of so many empty pallets. */
const EMPTIES: Readonly<Record<string, number>> = {
  'load-waiting-a': 3,
  'lane-load-a': 2,
  'lane-load-b': 5,
};
const SHEETED = 'load-waiting-b';
const CAGE = 'load-waiting-c';
const BROKEN_ON = 'lane-load-a';

const PALLET = 0.146;
const TIMBER = ['#867a64', '#766b57', '#91856d', '#7e725d'];
const CANVAS = '#4c5a4b';
const ROPE = '#a8946a';
const STEEL = '#7f898c';
const KRAFT = ['#b99a6c', '#c2a577', '#ad8e62'];

function pallet(g: PlotGeometry, y: number, gone: readonly number[] = []): void {
  for (const [i, z] of [-0.5, 0, 0.5].entries()) {
    g.box([1.26, 0.022, 0.12], [0, y + 0.011, z], TIMBER[i % 4]);
    for (const x of [-0.56, 0, 0.56])
      g.box([0.12, 0.085, 0.12], [x, y + 0.065, z], TIMBER[(i + 1) % 4]);
  }
  for (let i = 0; i < 7; i++)
    if (!gone.includes(i))
      g.box([0.13, 0.024, 1.12], [-0.56 + i * 0.187, y + 0.12, 0], TIMBER[(i * 3) % 4]);
}

/** A canvas sheet over a full load, tied round the middle, its hem in points. */
function sheeted(g: PlotGeometry): void {
  pallet(g, 0);
  const around = 34;
  const rows = [
    // height, half width, half depth, how deep the folds are
    [1.47, 0.42, 0.36, 0],
    [1.475, 0.58, 0.52, 0.01],
    [1.43, 0.655, 0.585, 0.02],
    [1.1, 0.665, 0.595, 0.05],
    [0.79, 0.65, 0.58, 0.055],
    [0.74, 0.632, 0.562, 0.035],
    [0.69, 0.65, 0.58, 0.055],
    [0.4, 0.69, 0.62, 0.09],
    [0.16, 0.715, 0.645, 0.13],
  ] as const;
  const position: number[] = [0.04, 1.5, -0.03];
  const index: number[] = [];
  rows.forEach(([y, w, d, deep], row) => {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const square = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.84;
      // Folds gather at the corners, where the sheet has too much cloth.
      const corner = Math.abs(Math.sin(2 * a)) ** 3;
      const fold = 1 + deep * (0.3 + corner) * Math.sin(i * 1.71 + 0.6 * Math.sin(i));
      const hem = row === rows.length - 1 ? 0.05 * Math.sin(i * 0.9) - 0.07 * corner : 0;
      position.push(c * square * fold * w, y + hem, s * square * fold * d);
    }
    for (let i = 0; i < around; i++) {
      const next = (i + 1) % around;
      if (!row) index.push(0, 1 + next, 1 + i);
      else {
        const [u, l] = [1 + (row - 1) * around, 1 + row * around];
        index.push(u + i, u + next, l + i, u + next, l + next, l + i);
      }
    }
  });
  const sheet = new THREE.BufferGeometry().setIndex(index);
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  sheet.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2)
  );
  sheet.computeVertexNormals();
  g.add(sheet, CANVAS);
  // Rope round the waist with a knot and two ends.
  const corners = [
    [-0.655, -0.585],
    [0.655, -0.585],
    [0.655, 0.585],
    [-0.655, 0.585],
  ] as const;
  corners.forEach(([x, z], i) => {
    const [nx, nz] = corners[(i + 1) % 4];
    g.beam([x, 0.74, z], [nx, 0.74, nz], 0.022, ROPE);
  });
  g.round([0.2, 0.74, 0.605], [0.045, 0.035, 0.03], ROPE);
  g.beam([0.2, 0.74, 0.61], [0.15, 0.5, 0.63], 0.018, ROPE);
  g.beam([0.21, 0.74, 0.61], [0.27, 0.56, 0.63], 0.018, ROPE);
}

/** A wire cage on feet, half full of sacks folded flat and tied in tens. */
function cageOfSacks(g: PlotGeometry): void {
  const [w, d, low, high] = [0.6, 0.5, 0.14, 1.02];
  for (const x of [-w, w])
    for (const z of [-d, d]) {
      g.box([0.045, high, 0.045], [x, high / 2, z], STEEL);
      g.box([0.1, 0.015, 0.1], [x, 0.0075, z], STEEL);
    }
  for (const y of [low, high]) {
    for (const z of [-d, d]) g.box([2 * w, 0.035, 0.035], [0, y, z], STEEL);
    for (const x of [-w, w]) g.box([0.035, 0.035, 2 * d], [x, y, 0], STEEL);
  }
  // The front lets down to half its height.
  const wires = (n: number, make: (t: number) => void) => {
    for (let i = 1; i < n; i++) make(i / n);
  };
  wires(9, (t) => {
    for (const z of [-d, d])
      g.box(
        [0.008, (z > 0 ? 0.5 : 1) * (high - low), 0.008],
        [-w + 2 * w * t, low + ((z > 0 ? 0.5 : 1) * (high - low)) / 2, z],
        STEEL
      );
  });
  wires(8, (t) => {
    for (const x of [-w, w])
      g.box([0.008, high - low, 0.008], [x, (high + low) / 2, -d + 2 * d * t], STEEL);
  });
  wires(8, (t) => {
    const y = low + (high - low) * t;
    for (const z of t <= 0.5 ? [-d, d] : [-d]) g.box([2 * w, 0.008, 0.008], [0, y, z], STEEL);
    for (const x of [-w, w]) g.box([0.008, 0.008, 2 * d], [x, y, 0], STEEL);
  });
  g.box([2 * w, 0.02, 2 * d], [0, low, 0], '#6d7678');
  [
    [-0.3, -0.24, 9],
    [0.28, -0.24, 7],
    [-0.3, 0.24, 6],
    [0.28, 0.24, 8],
  ].forEach(([x, z, tall], pile) => {
    for (let k = 0; k < tall; k++) {
      const slip = Math.sin(pile * 5.1 + k * 2.3);
      g.box(
        [0.52, 0.052, 0.4],
        [x + slip * 0.012, low + 0.04 + k * 0.058, z + Math.cos(k * 1.7 + pile) * 0.012],
        KRAFT[(k + pile) % 3],
        slip * 0.05
      );
    }
    g.box([0.03, tall * 0.058 + 0.006, 0.42], [x, low + 0.012 + (tall * 0.058) / 2, z], '#e6dfcc');
  });
}

/** A pallet with its boards off, leaned over the pile it was thrown on, and one board beside it. */
function broken(g: PlotGeometry, y: number): void {
  const own = new PlotGeometry();
  pallet(own, 0, [1, 2, 5]);
  own.box([0.13, 0.022, 0.62], [-0.2, 0.125, -0.21], TIMBER[1], 0.5);
  for (const part of own.parts)
    g.parts.push(
      part
        .rotateZ(0.05)
        .rotateY(0.5)
        .translate(0.06, y + 0.03, 0.03)
    );
}

function empties(g: PlotGeometry, count: number): void {
  for (let i = 0; i < count; i++) {
    const own = new PlotGeometry();
    pallet(own, i * PALLET);
    const [turn, dx, dz] = [
      Math.sin(i * 2.9) * 0.09,
      Math.sin(i * 2.3) * 0.05,
      Math.cos(i * 1.7) * 0.04,
    ];
    for (const part of own.parts) g.parts.push(part.rotateY(turn).translate(dx, 0, dz));
  }
}

/** Everything of the yard's own in one mesh. `y` is the ground an item stands on. */
export function yardStock(
  items: readonly { readonly item: DockDressingItem; readonly y: number }[]
): THREE.BufferGeometry {
  const all = new PlotGeometry();
  for (const { item, y } of items) {
    if (item.kind !== 'load') continue;
    const own = new PlotGeometry();
    if (item.id === SHEETED) sheeted(own);
    else if (item.id === CAGE) cageOfSacks(own);
    else empties(own, EMPTIES[item.id] ?? 3);
    if (item.id === BROKEN_ON) broken(own, EMPTIES[item.id] * PALLET);
    for (const part of own.parts)
      all.parts.push(part.rotateY(item.rotation).translate(item.at[0], y, item.at[1]));
  }
  const g = all.finish({ keepIndices: true });
  g.name = 'yard-stock';
  return g;
}
