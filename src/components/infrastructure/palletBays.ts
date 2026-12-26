/**
 * The packing floor's three pallet bays (`finFloor`, part 5): the loose stacks
 * gathered into straight rows, so that a clear way 10 m wide runs through the
 * middle of the floor, each bay with a worn painted outline and its number.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** Where the pieces of `hallDressingLayout.ts` go that stood about the floor, by id. */
export const TIDIED: Readonly<Record<string, { x: number; z: number; rotation?: number }>> = {
  // Bay 3, finished goods: three across and three deep, its last place empty.
  'sacks-mid-1': { x: 13.4, z: -0.2, rotation: 0 },
  'sacks-mid-2': { x: 10.4, z: 1.2, rotation: 0 },
  'sacks-part-built': { x: 11.9, z: 1.2 },
  'pallets-mid': { x: 8.85, z: -1.6, rotation: 0 },
  'pallets-staged': { x: 8.85, z: -0.2 },
  'pallet-jack-packing': { x: 13.4, z: 2.6 },
  'cart-packing-east': { x: 11.2, z: -3.8 },
  // Bay 2, held for the laboratory: its empties beside it.
  'pallets-hold': { x: -4.6, z: -2.4 },
  // Bay 1, the lane: its last place filled, its empties in one column.
  'sacks-line-2': { x: -11.2, z: 4.4 },
  'pallets-lane': { x: -9.6, z: 3 },
  'pallets-line': { x: -9.6, z: 4.4 },
  // Its cart by the wrapper.
  'cart-mid': { x: 16, z: 1.65 },
};
export const tidied = <T extends { readonly id: string; readonly rotation: number }>(
  pieces: readonly T[]
): readonly T[] => pieces.map((piece) => ({ ...piece, ...TIDIED[piece.id] }));

/** The bays' outlines, and where each number is painted and which way it is read (yaw of its foot). */
export const PALLET_BAYS = [
  { number: 1, minX: -15.2, maxX: -8.72, minZ: 2.15, maxZ: 5.25, mark: [-9.6, 5.62], yaw: 0 },
  { number: 2, minX: -8.58, maxX: -3.7, minZ: -3.45, maxZ: -0.15, mark: [-3.25, -1.8], yaw: 1 },
  { number: 3, minX: 7.95, maxX: 14.35, minZ: -2.48, maxZ: 2.05, mark: [7.5, -0.2], yaw: -1 },
] as const;

const chance = (a: number, b: number) => {
  const s = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
  return s - Math.floor(s);
};

/** A flat stroke of paint along points on the floor (x to the right, y up the figure), as a ribbon. */
function stroke(points: readonly THREE.Vector2[], width: number): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  points.forEach((p, i) => {
    const back = points[Math.max(0, i - 1)];
    const on = points[Math.min(points.length - 1, i + 1)];
    const along = on.clone().sub(back).normalize();
    for (const side of [-0.5, 0.5])
      position.push(p.x - along.y * side * width, 0, -(p.y + along.x * side * width));
    // `side` -0.5 lies to the right of the stroke.
    if (i) {
      const k = i * 2;
      index.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  });
  const geometry = new THREE.BufferGeometry().setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      points.flatMap(() => [0, 1, 0, 0, 1, 0]),
      3
    )
  );
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(points.length * 4), 2));
  return geometry;
}

const at = (x: number, y: number) => new THREE.Vector2(x, y);
const arc = (x: number, y: number, r: number, from: number, to: number, steps = 12) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return at(x + r * Math.cos(a), y + r * Math.sin(a));
  });
const RIGHT = 0;
const UP = Math.PI / 2;
/** Stencilled figures, a metre tall about their middle, each stroke cut where the stencil holds. */
const FIGURES: Readonly<Record<number, readonly (readonly THREE.Vector2[])[]>> = {
  1: [
    [at(-0.17, 0.27), at(0.03, 0.44)],
    [at(0.05, 0.5), at(0.05, -0.5)],
  ],
  2: [
    [...arc(0, 0.21, 0.225, Math.PI * 0.93, RIGHT - 0.62), at(-0.17, -0.31)],
    [at(-0.29, -0.435), at(0.28, -0.435)],
  ],
  3: [
    arc(-0.01, 0.235, 0.2, Math.PI * 0.86, -UP * 0.86),
    arc(-0.01, -0.21, 0.235, UP * 0.82, -Math.PI * 0.84),
  ],
};

/** Paint the bays: a line broken where trucks have crossed it, and the numbers. */
export function paintPalletBays(plot: PlotGeometry): void {
  const yellow = '#cfa32c';
  const worn = '#a88d44';
  for (const { number, minX, maxX, minZ, maxZ, mark, yaw } of PALLET_BAYS) {
    const line = (along: 'x' | 'z', from: number, to: number, across: number, salt: number) => {
      let t = from;
      for (let i = 0; t < to - 0.02; i++) {
        const length = Math.min(to - t, 0.5 + chance(i, salt) * 1.1);
        const half = 0.05 - 0.012 * chance(i, salt + 5);
        const middle = t + length / 2;
        plot.box(
          along === 'x' ? [length, 0.01, half * 2] : [half * 2, 0.01, length],
          along === 'x' ? [middle, 0.005, across] : [across, 0.005, middle],
          chance(i, salt + 9) > 0.62 ? worn : yellow
        );
        t += length + 0.02 + chance(i, salt + 3) * 0.16;
      }
    };
    line('x', minX, maxX, minZ, number * 7);
    line('x', minX, maxX, maxZ, number * 7 + 1);
    line('z', minZ, maxZ, minX, number * 7 + 2);
    line('z', minZ, maxZ, maxX, number * 7 + 3);
    for (const points of FIGURES[number])
      plot.add(
        stroke(points, 0.15)
          .scale(0.6, 1, 0.6)
          .rotateY((yaw * Math.PI) / 2)
          .translate(mark[0], 0.013, mark[1]),
        yellow
      );
  }
}
