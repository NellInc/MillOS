/**
 * Shapes of the garage with their finish and their lamplight in the corners (art
 * entry D12), so a whole room, its lorry and its tools are one mesh in one finish.
 *
 * `aBay` holds, for each corner: how much of the lamps' light reaches it, its own
 * glow (above 0 a lamp, below 0 a window full of day), roughness and metalness.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GARAGE, garageCeiling } from '../../../constants/garageLayout';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';

type V3 = readonly [number, number, number];

export interface BayFinish {
  readonly rough: number;
  readonly metal?: number;
  readonly glow?: number;
}
export const LIMEWASH: BayFinish = { rough: 0.94 };
export const MATT: BayFinish = { rough: 0.8 };
export const PAINT: BayFinish = { rough: 0.55 };
export const ENAMEL: BayFinish = { rough: 0.36 };
export const STEEL: BayFinish = { rough: 0.4, metal: 0.75 };
export const LAMP: BayFinish = { rough: 1, glow: 2.6 };
export const DAY: BayFinish = { rough: 1, glow: -1 };

interface BayLamp {
  readonly at: V3;
  readonly power: number;
  /** A shade throws its light down only. */
  readonly shaded: boolean;
}
/** Enamel shades under the roof, clear of the crane's bridge below them. */
export const SHADES: readonly V3[] = [
  [-3.4, 5.62, 2.5],
  [0.25, 5.8, 2.5],
  [4.2, 5.55, 3.7],
  [-3.4, 5.62, -1.1],
  [0.25, 5.8, -1.1],
  [4.2, 5.55, -3.9],
];
/** The two heads of the lamp on its stand, by the fitter. */
export const WORK_LAMP = { x: 1.08, z: 2.0, y: 1.78 } as const;
const LAMPS: readonly BayLamp[] = [
  ...SHADES.map((at) => ({ at, power: 7.4, shaded: true })),
  { at: [WORK_LAMP.x + 0.12, WORK_LAMP.y, WORK_LAMP.z - 0.1], power: 0.95, shaded: false },
];

/** Lamplight at a place, on a face turned this way. */
export function lampsAt(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  let sum = 0;
  for (const { at, power, shaded } of LAMPS) {
    const dx = at[0] - x;
    const dy = at[1] - y;
    const dz = at[2] - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2) || 1;
    // Wrapped a little: every wall in here is pale and throws light back.
    const facing = Math.max(0, ((nx * dx + ny * dy + nz * dz) / d) * 0.78 + 0.22);
    const out = shaded ? Math.min(1, Math.max(0, (dy / d - 0.12) * 2.4)) : 1;
    sum += (power * facing * out) / (d2 + 0.5);
  }
  return sum;
}

const step = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const { lorry, side, back, floor } = GARAGE;

/** How open a place in the room is: corners, the ground under the lorry, the roof. */
export function openness(x: number, y: number, z: number, ny: number): number {
  let open = 1;
  const corner = (metres: number, much: number) => {
    open *= 1 - much * Math.exp(-Math.max(0, metres) / 0.32);
  };
  if (ny > 0.5 && y < floor + 0.02) {
    corner(side - Math.abs(x), 0.4);
    corner(z - back, 0.4);
    const across = Math.abs(x - lorry.x) - 1.24;
    const along = Math.max(lorry.z - 1.2 - z, z - (lorry.z + 4.9));
    open *= 0.3 + 0.7 * step(-0.55, 0.5, Math.max(across, along));
  } else if (Math.abs(ny) < 0.5) {
    corner(y - floor, 0.34);
    corner(garageCeiling(x) - y, 0.3);
  } else if (ny < -0.5) open *= 0.72;
  return open;
}

/** Collects shapes by finish; `done` lays the light on them and joins them. */
export class BayKit {
  private readonly lots = new Map<BayFinish, PlotGeometry>();
  of(finish: BayFinish): PlotGeometry {
    let lot = this.lots.get(finish);
    if (!lot) this.lots.set(finish, (lot = new PlotGeometry()));
    return lot;
  }
  /**
   * `at` is where the shape stands in the room, for one that is made about its own
   * middle and moves; `lit` false leaves the room's own shade off it.
   */
  done(name: string, at: V3 = [0, 0, 0], lit = true): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (const [{ rough, metal = 0, glow = 0 }, lot] of this.lots) {
      const part = lot.finish({ keepIndices: true });
      const { position: p, normal: n, color: c } = part.attributes;
      const bay = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i += 1) {
        const [x, y, z] = [p.getX(i) + at[0], p.getY(i) + at[1], p.getZ(i) + at[2]];
        const [nx, ny, nz] = [n.getX(i), n.getY(i), n.getZ(i)];
        const open = lit && glow === 0 ? openness(x, y, z, ny) : 1;
        if (open < 1) c.setXYZ(i, c.getX(i) * open, c.getY(i) * open, c.getZ(i) * open);
        bay[i * 4] = glow === 0 ? lampsAt(x, y, z, nx, ny, nz) : 0;
        bay[i * 4 + 1] = glow;
        bay[i * 4 + 2] = rough;
        bay[i * 4 + 3] = metal;
      }
      part.setAttribute('aBay', new THREE.BufferAttribute(bay, 4));
      parts.push(part);
    }
    const whole = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    if (!whole) throw new Error(`Could not join ${name}`);
    whole.name = name;
    whole.computeBoundingBox();
    whole.computeBoundingSphere();
    return whole;
  }
}

/** A flat sheet in even squares between two corners, so lamplight can lie on it. */
export function sheet(
  from: V3,
  along: V3,
  up: V3,
  columns: number,
  rows: number,
  /** Moves the far edge: a gable's slope. */
  reach: (u: number) => number = () => 1
): THREE.BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j += 1)
    for (let i = 0; i <= columns; i += 1) {
      const u = i / columns;
      const v = (j / rows) * reach(u);
      for (let k = 0; k < 3; k += 1) positions.push(from[k] + along[k] * u + up[k] * v);
    }
  for (let j = 0; j < rows; j += 1)
    for (let i = 0; i < columns; i += 1) {
      const a = j * (columns + 1) + i;
      index.push(a, a + 1, a + columns + 2, a, a + columns + 2, a + columns + 1);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

export const cylinder = (radius: number, length: number, axis: 'x' | 'y' | 'z', at: V3, n = 14) => {
  const g = new THREE.CylinderGeometry(radius, radius, length, n);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g.translate(...at);
};
