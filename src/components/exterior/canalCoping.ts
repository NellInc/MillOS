/**
 * The canal's coping (finWater): one row of long stones along the water, each cut by
 * itself, with the joint between them open to the bed. They take the place of the wall's
 * own courses laid flat, which looked like a second wall lying on its back.
 *
 * Their tops lie exactly where the old top lay, so all that stands on the banks still
 * stands on them. Each stone wears one block of the wall's own maps, so nothing is
 * bound or drawn that was not before.
 */
import * as THREE from 'three';
import { CANAL_LAID_BLOCKS } from '../../textures/canalMasonry';
import type { PlanPoint } from '../../constants/canalLockLayout';

export interface StoneMesh {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}
type Vec = readonly [number, number, number];

/** A stone's reach over the water and over the bank, its thickness, its worn edge, its joint. */
interface StoneShape {
  lip: number;
  back: number;
  thick: number;
  chamfer: number;
  gap: number;
}
const COPING: StoneShape = { lip: 0.035, back: 1.02, thick: 0.19, chamfer: 0.024, gap: 0.014 };
/** Blocks of the map that are long enough to be a coping stone without a stretch. */
const LONG = CANAL_LAID_BLOCKS.filter(([u0, u1]) => u1 - u0 >= 0.31);

export const stoneChance = (n: number, k: number) => {
  const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** One flat face from its corners in order, facing `normal`; `uv` a corner each. */
export function flat(
  into: StoneMesh,
  corners: readonly Vec[],
  normal: Vec,
  uv: readonly (readonly [number, number])[]
) {
  const base = into.positions.length / 3;
  corners.forEach((c, i) => {
    into.positions.push(...c);
    into.normals.push(...normal);
    into.uvs.push(uv[i][0], uv[i][1]);
  });
  const [a, b, c] = corners;
  const cross: Vec = [
    (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
    (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
  ];
  const right = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2] > 0;
  for (let i = 1; i < corners.length - 1; i++)
    into.indices.push(base, base + (right ? i : i + 1), base + (right ? i + 1 : i));
}

/** The corners of block `n` in map units, shrunk clear of its joints. */
export function blockFace(n: number, scale: number) {
  const [u0, u1, v0, v1] = LONG[Math.floor(stoneChance(n, 3) * LONG.length) % LONG.length];
  const inU = 0.016;
  const inV = 0.02;
  return (s: number, t: number): readonly [number, number] => [
    (u0 + inU + (u1 - u0 - 2 * inU) * s) / scale,
    v0 + inV + (v1 - v0 - 2 * inV) * t,
  ];
}

/**
 * Stones along the water's edge. `turn` is 1 when the land is on the left hand of
 * somebody walking the points. `scale` is the map's repeat along u. `ends` closes the
 * two outer ends of the row, where nothing stands against them.
 */
export function layCoping(
  into: StoneMesh,
  edge: readonly PlanPoint[],
  turn: number,
  top: number,
  scale: number,
  { ends = false, shape = COPING }: { ends?: boolean; shape?: StoneShape } = {}
) {
  const along = [0];
  for (let i = 1; i < edge.length; i++)
    along.push(along[i - 1] + Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]));
  const whole = along[along.length - 1];
  const at = (s: number) => {
    let i = 1;
    while (i < along.length - 1 && along[i] < s) i++;
    const t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
    return [
      edge[i - 1][0] + (edge[i][0] - edge[i - 1][0]) * t,
      edge[i - 1][1] + (edge[i][1] - edge[i - 1][1]) * t,
    ] as const;
  };
  /** A place `back` metres landward of the water's edge. */
  const place = (s: number, back: number, y: number): Vec => {
    const [px, pz] = at(Math.max(0, s - 0.2));
    const [qx, qz] = at(Math.min(whole, s + 0.2));
    const span = Math.hypot(qx - px, qz - pz) || 1;
    const [x, z] = at(s);
    return [x + (turn * (qz - pz) * back) / span, y, z - (turn * (qx - px) * back) / span];
  };
  const { lip, back, thick, chamfer, gap } = shape;
  // Lengths of 1.15 to 1.9 m, as they came from the quarry.
  const cuts = [0];
  for (let k = 0; cuts[k] < whole - 1.9; k++)
    cuts.push(cuts[k] + 1.15 + 0.75 * stoneChance(k + edge[0][1], top));
  // What is left over is shared with the stone before it, or goes with it: nobody lays a sliver.
  const last = cuts.length - 1;
  if (last > 0 && whole - cuts[last] < 1.05) {
    const middle = (cuts[last - 1] + whole) / 2;
    if (whole - middle >= 1.05) cuts[last] = middle;
    else cuts.pop();
  }
  cuts.push(whole);
  for (let k = 0; k < cuts.length - 1; k++) {
    const seed = k * 1.7 + edge[0][1] + edge[0][0];
    const [s0, s1] = [cuts[k] + gap / 2, cuts[k + 1] - gap / 2];
    // Worn and settled: no two quite level, none higher than the old top.
    const y = top - 0.007 * stoneChance(seed, 1);
    const face = blockFace(seed, scale);
    const bend =
      edge.length > 2 && Math.abs(turnBetween(at, s0, s1, whole)) > 0.02
        ? Math.ceil((s1 - s0) / 0.4)
        : 1;
    for (let j = 0; j < bend; j++) {
      const [a, b] = [j / bend, (j + 1) / bend];
      const [sa, sb] = [s0 + (s1 - s0) * a, s0 + (s1 - s0) * b];
      const [A, B] = [place(sa, back - chamfer, y), place(sb, back - chamfer, y)];
      const [D, C] = [place(sa, chamfer - lip, y), place(sb, chamfer - lip, y)];
      const span = Math.hypot(C[0] - B[0], C[2] - B[2]) || 1;
      const out: Vec = [(C[0] - B[0]) / span, 0, (C[2] - B[2]) / span];
      flat(into, [A, B, C, D], [0, 1, 0], [face(a, 1), face(b, 1), face(b, 0), face(a, 0)]);
      // The worn edge and the face under it, over the water and then over the bank.
      for (const [e, f, reach, way] of [
        [D, C, -lip, 1],
        [A, B, back, -1],
      ] as const) {
        const [g, h] = [place(sa, reach, y - chamfer), place(sb, reach, y - chamfer)];
        const [k0, k1] = [place(sa, reach, y - thick), place(sb, reach, y - thick)];
        const edgeUv = [face(a, 0.06), face(b, 0.06), face(b, 0), face(a, 0)];
        flat(into, [e, f, h, g], [out[0] * way * 0.7071, 0.7071, out[2] * way * 0.7071], edgeUv);
        flat(
          into,
          [g, h, k1, k0],
          [out[0] * way, 0, out[2] * way],
          [face(a, 0.4), face(b, 0.4), face(b, 0), face(a, 0)]
        );
      }
      if (!ends) continue;
      for (const [open, at0, way] of [
        [k === 0 && j === 0, sa, -1],
        [k === cuts.length - 2 && j === bend - 1, sb, 1],
      ] as const) {
        if (!open) continue;
        const run: Vec = [((B[0] - A[0]) / (sb - sa)) * way, 0, ((B[2] - A[2]) / (sb - sa)) * way];
        flat(
          into,
          [
            place(at0, -lip, y - thick),
            place(at0, -lip, y - chamfer),
            place(at0, chamfer - lip, y),
            place(at0, back - chamfer, y),
            place(at0, back, y - chamfer),
            place(at0, back, y - thick),
          ],
          run,
          [
            face(0, 0),
            face(0, 0.35),
            face(0.02, 0.4),
            face(0.68, 0.4),
            face(0.7, 0.35),
            face(0.7, 0),
          ]
        );
      }
    }
  }
}

/** How far the edge turns between two places on it, radians. */
function turnBetween(
  at: (s: number) => readonly [number, number],
  s0: number,
  s1: number,
  whole: number
) {
  const way = (s: number) => {
    const [ax, az] = at(Math.max(0, s - 0.1));
    const [bx, bz] = at(Math.min(whole, s + 0.1));
    return Math.atan2(bz - az, bx - ax);
  };
  const d = way(s1) - way(s0);
  return Math.atan2(Math.sin(d), Math.cos(d));
}

/** What lies under the stones and shows in the joints between them: a dark line of bed. */
export function layBed(
  into: StoneMesh,
  edge: readonly PlanPoint[],
  back: readonly PlanPoint[],
  top: number,
  scale: number
) {
  const y = top - COPING_BED;
  // One strip on a straight; round a bay both outlines have the same number of places.
  for (let i = 0; i < edge.length - 1; i++) {
    const [a, b, c, d] = [edge[i], edge[i + 1], back[i + 1], back[i]];
    const [u, w] = [a[1] / 2 / scale, b[1] / 2 / scale];
    flat(
      into,
      [a, b, c, d].map(([x, z]): Vec => [x, y, z]),
      [0, 1, 0],
      [
        [u, 0],
        [w, 0],
        [w, 0.002],
        [u, 0.002],
      ]
    );
  }
}
/** How deep the joints are open, and where the wall's two faces stop. */
export const COPING_BED = 0.05;

/**
 * The coping of one of the overflow's walls, in place of a single slab as long as the
 * wall: `width`, `height` and `depth` are the slab's, and the row lies in the same box.
 */
export function createOutletCoping(width: number, height: number, depth: number) {
  const stone: StoneMesh = { positions: [], normals: [], uvs: [], indices: [] };
  const alongX = width >= depth;
  const [long, across] = alongX ? [width, depth] : [depth, width];
  const edge: PlanPoint[] = alongX
    ? [
        [-long / 2, -across / 2],
        [long / 2, -across / 2],
      ]
    : [
        [-across / 2, long / 2],
        [-across / 2, -long / 2],
      ];
  const shape = { lip: 0, back: across, thick: height, chamfer: 0.026, gap: 0.016 };
  layCoping(stone, edge, -1, height / 2, 1, { ends: true, shape });
  // The underside, which reaches out over the wall's face and is seen from the river.
  const [x, z] = [width / 2, depth / 2];
  const under = [
    [-x, z],
    [x, z],
    [x, -z],
    [-x, -z],
  ].map(([px, pz]): Vec => [px, -height / 2, pz]);
  const uv = under.map(() => [0.3, 0.001] as const);
  flat(stone, under, [0, -1, 0], uv);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-outlet-coping';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(stone.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(stone.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(stone.uvs, 2));
  geometry.setAttribute(
    'color',
    new THREE.BufferAttribute(new Float32Array(stone.positions.length).fill(1), 3)
  );
  geometry.setIndex(stone.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
