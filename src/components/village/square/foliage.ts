import * as THREE from 'three';
import { chance, type HouseMesh, type V3 } from './houseMesh';

const GREENS = ['#2f5b32', '#3d7040', '#4d8247', '#5e9150', '#36663a'] as const;
export const ROSES = ['#d8576a', '#e9a0ae', '#f0dfd2', '#c93f4d'] as const;
export const MIXED = ['#d8413f', '#f1e7dc', '#e08aa6', '#e8b440', '#8a6cc0'] as const;

const unit = ([x, y, z]: V3): V3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** One leaf or petal: a pointed quad that looks along `out`. Two triangles. */
function leaf(
  m: HouseMesh,
  at: V3,
  out: V3,
  length: number,
  width: number,
  turn: number,
  colour: string,
  shade: number,
  uv?: [number, number, number, number]
) {
  const n = unit(out);
  const flat = unit(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n));
  const up = cross(n, flat);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const along: V3 = [flat[0] * c + up[0] * s, flat[1] * c + up[1] * s, flat[2] * c + up[2] * s];
  const side = cross(n, along);
  const to = (u: number, v: number): V3 => [
    at[0] + along[0] * u + side[0] * v,
    at[1] + along[1] * u + side[1] * v,
    at[2] + along[2] * u + side[2] * v,
  ];
  // Broadest a third of the way from its stem, as a leaf is.
  const broad = -0.16 * length;
  m.quad(
    to(length / 2, 0),
    to(broad, width / 2),
    to(-length / 2, 0),
    to(broad, -width / 2),
    colour,
    shade,
    uv
  );
}

/** The mark of a leaf that is gone in winter (E17); the leaves have no picture that would read it. */
const SHED: [number, number, number, number] = [2, 2, 2, 2];

export interface Planting {
  readonly leaves: number;
  readonly blooms: number;
  readonly colours: readonly string[];
  readonly seed: number;
  /** The size of a leaf, and of a bloom. */
  readonly leaf?: number;
  readonly bloom?: number;
  /** A climber on a wall: with a season on it only its canes stand in winter. */
  readonly sheds?: boolean;
}

/**
 * Leaves and blooms where `spot` puts them: it gets two fractions and says where the
 * plant's outside is there and which way it faces. Every leaf turns its own way, which
 * is what tells a rose from a green lump.
 */
export function planting(
  m: HouseMesh,
  o: Planting,
  spot: (u: number, v: number) => readonly [V3, V3]
) {
  const { leaves, blooms, colours, seed, leaf: size = 0.1, bloom = 0.06 } = o;
  let mark: typeof SHED | undefined;
  if (m.growing) {
    m.growing.frame.copy(m.frame);
    m = m.growing;
    if (o.sheds) mark = SHED;
  }
  for (let i = 0; i < leaves + blooms; i++) {
    const flower = i >= leaves;
    // Low-discrepancy steps, so that no leaf hides another and no gap opens.
    const u = (0.5 + i * 0.7548776662 + chance(i, seed) * 0.03) % 1,
      v = (0.5 + i * 0.5698402909 + chance(i, seed + 1) * 0.03) % 1;
    const [at, out] = spot(u, v);
    const n = unit(out);
    const wild = flower ? 0.45 : 0.95;
    const face: V3 = [
      n[0] + wild * (chance(i, seed + 2) - 0.5),
      n[1] + wild * (chance(i, seed + 3) - 0.35),
      n[2] + wild * (chance(i, seed + 4) - 0.5),
    ];
    const lift = flower ? 0.03 : 0.045 * (chance(i, seed + 5) - 0.4);
    const k = 0.75 + 0.5 * chance(i, seed + 6);
    const on: V3 = [at[0] + n[0] * lift, at[1] + n[1] * lift, at[2] + n[2] * lift];
    const turn = chance(i, seed + 7) * Math.PI * 2;
    if (flower) {
      // Two crossed pairs of petals, the upper pair smaller and lighter.
      const colour = colours[Math.floor(chance(i, seed + 8) * colours.length)];
      leaf(m, on, face, bloom * k, bloom * k, turn, colour, 0.86, mark);
      const top: V3 = [on[0] + n[0] * 0.008, on[1] + n[1] * 0.008, on[2] + n[2] * 0.008];
      leaf(m, top, face, bloom * k * 0.84, bloom * k * 0.84, turn + 0.8, colour, 1.06, mark);
      continue;
    }
    const colour = GREENS[Math.floor(chance(i, seed + 9) * GREENS.length)];
    const shade = 0.72 + 0.5 * chance(i, seed + 10);
    leaf(m, on, face, size * k, size * 0.7 * k, turn, colour, shade, mark);
  }
}

/**
 * Each leaf and petal is one quad. In winter it goes half way to its root: a trough's root is
 * the leaf's own middle, so it stands small and brown, and a climber's lies as far beyond the
 * middle, so nothing is left but the canes.
 */
export function rootLeaves(g: THREE.BufferGeometry) {
  const { position, uv } = g.attributes;
  const root = new Float32Array(position.count * 3);
  for (let i = 0; i < root.length; i += 12)
    for (let k = 0; k < 3; k++) {
      let sum = 0;
      for (let c = 0; c < 4; c++) sum += position.array[i + 3 * c + k];
      const gone = uv.getX(i / 3) === SHED[0];
      for (let c = 0; c < 4; c++)
        root[i + 3 * c + k] = gone ? sum / 2 - position.array[i + 3 * c + k] : sum / 4;
    }
  // The mark has done its work; the corners go back to what `quad` gives them.
  for (let i = 0; i < uv.count; i++) uv.setXY(i, +(i % 4 === 1 || i % 4 === 2), +(i % 4 > 1));
  g.setAttribute('seasonRoot', new THREE.BufferAttribute(root, 3));
  return g;
}

/** A planted trough seen from the front: `x` its middle, `y` its rim, `z` its line. */
export function trough(
  m: HouseMesh,
  x: number,
  y: number,
  z: number,
  w: number,
  seed: number,
  colours: readonly string[] = MIXED
) {
  const round = (u: number, v: number): readonly [V3, V3] => {
    const a = (-0.12 + 0.95 * v) * Math.PI;
    const high = 0.1 + 0.06 * Math.sin(u * 23 + seed);
    return [
      [x + (u - 0.5) * w, y + Math.sin(a) * high, z + Math.cos(a) * 0.11],
      [(u - 0.5) * 0.5, Math.sin(a) + 0.2, Math.cos(a)],
    ];
  };
  const dense = Math.round(w * 52);
  planting(m, { leaves: dense, blooms: Math.round(w * 21), colours, seed, bloom: 0.062 }, round);
  // What trails over the edge.
  planting(
    m,
    {
      leaves: Math.round(w * 19),
      blooms: Math.round(w * 6),
      colours,
      seed: seed + 40,
      leaf: 0.085,
    },
    (u, v) => [
      [
        x + (u - 0.5) * w,
        y - 0.02 - v * (0.1 + 0.12 * Math.abs(Math.sin(u * 13 + seed))),
        z + 0.12,
      ],
      [0, 0.15, 1],
    ]
  );
}
