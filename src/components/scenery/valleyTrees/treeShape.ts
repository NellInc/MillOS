/**
 * What a branching tree is made of: its limbs as centre lines with a girth,
 * and where its leaves are. The near, middle and far trees are all built from
 * this (`treeLevels.ts`), so a tree keeps its outline when it changes level.
 *
 * Eight kinds are read out of the GLBs the valley already ships
 * (`ProcFloraDressing`), and two are grown in code (`grownTrees.ts`).
 */

import * as THREE from 'three';

/** A centre line from root to tip: x, y, z and radius for each ring, in metres. */
export interface Limb {
  readonly rings: Float32Array;
  /** Bark area, which decides which limbs a lighter tree keeps. */
  readonly area: number;
}

export interface TreeShape {
  /** Largest first; the first is the bole. */
  readonly limbs: readonly Limb[];
  /** x, y, z and half size of every leaf. */
  readonly leaves: Float32Array;
  readonly height: number;
  /** Greatest reach of the crown from the bole's foot, metres on the plan. */
  readonly radius: number;
  readonly crown: CrownBox;
}

/** The ellipsoid the crown fills. */
export interface CrownBox {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfY: number;
  readonly halfZ: number;
}

/** Which connected piece each vertex belongs to, by shared index. */
function pieces(index: ArrayLike<number>, count: number): { piece: Int32Array; total: number } {
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]);
    const b = find(index[t + 1]);
    if (a !== b) parent[b] = a;
    const c = find(index[t + 2]);
    const d = find(a);
    if (c !== d) parent[c] = d;
  }
  const piece = new Int32Array(count).fill(-1);
  let total = 0;
  for (let i = 0; i < count; i++) {
    const root = find(i);
    if (piece[root] < 0) piece[root] = total++;
    piece[i] = piece[root];
  }
  return { piece, total };
}

const indexOf = (geometry: THREE.BufferGeometry): ArrayLike<number> =>
  geometry.index?.array ??
  Uint32Array.from({ length: geometry.attributes.position.count }, (_, i) => i);

/**
 * Leaf quads to centres. A baked leaf is one quad in its own four vertices, so
 * each connected piece is a leaf.
 */
export function leafPoints(geometry: THREE.BufferGeometry): Float32Array {
  const position = geometry.attributes.position;
  const { piece, total } = pieces(indexOf(geometry), position.count);
  const sum = new Float32Array(total * 4);
  for (let i = 0; i < position.count; i++) {
    const k = piece[i] * 4;
    sum[k] += position.getX(i);
    sum[k + 1] += position.getY(i);
    sum[k + 2] += position.getZ(i);
    sum[k + 3] += 1;
  }
  const leaves = new Float32Array(total * 4);
  for (let p = 0; p < total; p++)
    for (let a = 0; a < 3; a++) leaves[p * 4 + a] = sum[p * 4 + a] / sum[p * 4 + 3];
  for (let i = 0; i < position.count; i++) {
    const k = piece[i] * 4;
    leaves[k + 3] = Math.max(
      leaves[k + 3],
      Math.hypot(
        position.getX(i) - leaves[k],
        position.getY(i) - leaves[k + 1],
        position.getZ(i) - leaves[k + 2]
      )
    );
  }
  return leaves;
}

/** Rings cut through a limb, by its share of the tree's bark. */
const RINGS = { bole: 9, limb: 6, twig: 4 } as const;

/**
 * Bark tubes to centre lines. Every baked branch is one connected tube, cut
 * here by planes across its long axis: the crossing points of a plane are the
 * tube's own outline there, so their middle and mean distance are exact at any
 * tessellation. Keeps the `most` largest.
 */
export function barkLimbs(geometry: THREE.BufferGeometry, most: number): Limb[] {
  const position = geometry.attributes.position;
  const index = indexOf(geometry);
  const { piece, total } = pieces(index, position.count);
  const area = new Float64Array(total);
  const px = (i: number) => position.getX(i),
    py = (i: number) => position.getY(i),
    pz = (i: number) => position.getZ(i);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t],
      b = index[t + 1],
      c = index[t + 2];
    const ux = px(b) - px(a),
      uy = py(b) - py(a),
      uz = pz(b) - pz(a),
      vx = px(c) - px(a),
      vy = py(c) - py(a),
      vz = pz(c) - pz(a);
    area[piece[a]] += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  const order = Array.from({ length: total }, (_, i) => i)
    .sort((a, b) => area[b] - area[a])
    .slice(0, most);
  const slot = new Int32Array(total).fill(-1);
  order.forEach((p, i) => (slot[p] = i));
  const triangles: number[][] = order.map(() => []);
  for (let t = 0; t < index.length; t += 3) {
    const s = slot[piece[index[t]]];
    if (s >= 0) triangles[s].push(index[t], index[t + 1], index[t + 2]);
  }

  const limbs: Limb[] = [];
  const origin = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    far = new THREE.Vector3(),
    at = new THREE.Vector3();
  triangles.forEach((tri, rank) => {
    // The long axis: from the vertex farthest from the middle to the one
    // farthest from that, which is a curved tube's own two ends.
    origin.set(0, 0, 0);
    for (const i of tri) origin.add(at.set(px(i), py(i), pz(i)));
    origin.divideScalar(tri.length);
    const farthest = (from: THREE.Vector3, out: THREE.Vector3) => {
      let best = -1;
      for (const i of tri) {
        const d = (px(i) - from.x) ** 2 + (py(i) - from.y) ** 2 + (pz(i) - from.z) ** 2;
        if (d > best) {
          best = d;
          out.set(px(i), py(i), pz(i));
        }
      }
    };
    farthest(origin, far);
    farthest(far, at);
    axis.copy(at).sub(far);
    const length = axis.length();
    if (length < 0.05) return;
    axis.divideScalar(length);
    origin.copy(far);
    const share = area[order[rank]] / area[order[0]];
    const count = rank === 0 ? RINGS.bole : share > 0.05 ? RINGS.limb : RINGS.twig;
    const rings: number[] = [];
    for (let r = 0; r < count; r++) {
      const cut = length * (0.02 + (0.96 * r) / (count - 1));
      const xs: number[] = [];
      for (let t = 0; t < tri.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const a = tri[t + e],
            b = tri[t + ((e + 1) % 3)];
          const da =
            (px(a) - origin.x) * axis.x +
            (py(a) - origin.y) * axis.y +
            (pz(a) - origin.z) * axis.z -
            cut;
          const db =
            (px(b) - origin.x) * axis.x +
            (py(b) - origin.y) * axis.y +
            (pz(b) - origin.z) * axis.z -
            cut;
          if (da > 0 === db > 0) continue;
          const k = da / (da - db);
          xs.push(
            px(a) + (px(b) - px(a)) * k,
            py(a) + (py(b) - py(a)) * k,
            pz(a) + (pz(b) - pz(a)) * k
          );
        }
      if (xs.length < 9) continue;
      let x = 0,
        y = 0,
        z = 0;
      for (let i = 0; i < xs.length; i += 3) {
        x += xs[i];
        y += xs[i + 1];
        z += xs[i + 2];
      }
      const n = xs.length / 3;
      x /= n;
      y /= n;
      z /= n;
      let radius = 0;
      for (let i = 0; i < xs.length; i += 3)
        radius += Math.hypot(xs[i] - x, xs[i + 1] - y, xs[i + 2] - z);
      rings.push(x, y, z, radius / n);
    }
    const kept = rings.length / 4;
    if (kept < 2) return;
    // Root first. The bole's root is its low end; a limb's is its thick end.
    const flip =
      rank === 0 ? rings[1] > rings[rings.length - 3] : rings[3] < rings[rings.length - 1];
    const out = new Float32Array(rings.length);
    for (let i = 0; i < kept; i++)
      out.set(rings.slice((flip ? kept - 1 - i : i) * 4, (flip ? kept - i : i + 1) * 4), i * 4);
    // A hooked withy crosses a plane twice and reads as a fat ring there.
    let widest = out[3];
    for (let i = 1; i < kept; i++) {
      out[i * 4 + 3] = Math.min(out[i * 4 + 3], widest);
      widest = Math.max(0.004, out[i * 4 + 3]);
    }
    limbs.push({ rings: out, area: area[order[rank]] });
  });
  return limbs;
}

/** Height, reach and crown of a tree from its leaves. */
export function measureTree(limbs: readonly Limb[], leaves: Float32Array): TreeShape {
  let top = 0,
    low = Infinity,
    radius = 0;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0; i < leaves.length; i += 4) {
    const [x, y, z, half] = leaves.subarray(i, i + 4);
    top = Math.max(top, y + half * 0.7);
    low = Math.min(low, y);
    radius = Math.max(radius, Math.hypot(x, z));
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  return {
    limbs,
    leaves,
    height: top,
    radius,
    crown: {
      x: (x0 + x1) / 2,
      y: (low + top) / 2,
      z: (z0 + z1) / 2,
      halfX: Math.max(0.1, (x1 - x0) / 2),
      halfY: Math.max(0.1, (top - low) / 2),
      halfZ: Math.max(0.1, (z1 - z0) / 2),
    },
  };
}

/** Where a baked tree's bole meets the ground, in the bake's own frame. */
export function boleFoot(limbs: readonly Limb[]): readonly [number, number] {
  const { rings } = limbs[0];
  return [rings[0], rings[2]];
}

/**
 * Read a baked tree's bark and leaves, moved so the bole stands on the origin:
 * the bake centres the crown there, which left an old oak's bole 1.4 m from
 * the spot it was planted on.
 */
export function shapeFromBark(
  bark: THREE.BufferGeometry,
  leafCards: THREE.BufferGeometry,
  mostLimbs = 150
): { shape: TreeShape; foot: readonly [number, number] } {
  const limbs = barkLimbs(bark, mostLimbs);
  const leaves = leafPoints(leafCards);
  const foot = boleFoot(limbs);
  for (const list of [leaves, ...limbs.map((limb) => limb.rings)])
    for (let i = 0; i < list.length; i += 4) {
      list[i] -= foot[0];
      list[i + 2] -= foot[1];
    }
  return { shape: measureTree(limbs, leaves), foot };
}
