import * as THREE from 'three';
import type { Skin } from './bodyShape';

/**
 * The same skin with fewer triangles (art entry G7): one place after another is
 * drawn into a neighbour, the flattest first, and the coat's seams stay seams,
 * so the picture still lies where it lay. A lamb of half a metre needs no six
 * thousand triangles, and a hen no more than four.
 */

/** Ragged cracks in a skin: places on an open edge that face each other become one place. */
export function closeCracks(skin: Skin, index: THREE.BufferAttribute, reach: number): number {
  const edges = new Map<string, [number, number, number]>();
  for (let t = 0; t < index.count; t += 3)
    for (let n = 0; n < 3; n += 1) {
      const a = skin.at[index.getX(t + n)],
        b = skin.at[index.getX(t + ((n + 1) % 3))];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const edge = edges.get(key);
      if (edge) edge[2] += 1;
      else edges.set(key, [a, b, 1]);
    }
  const open = new Set<number>();
  for (const [a, b, n] of edges.values()) if (n === 1) open.add(a).add(b);
  const to = new Map<number, number>();
  for (const a of open) {
    if (to.has(a)) continue;
    let best = -1,
      far = reach;
    for (const b of open) {
      if (b === a || to.has(b) || skin.near.get(a)?.has(b)) continue;
      const d = skin.points[a].distanceTo(skin.points[b]);
      if (d < far) [best, far] = [b, d];
    }
    if (best >= 0) to.set(best, a);
  }
  const goal = new Map<number, THREE.Vector3>();
  for (const [b, a] of to) goal.set(a, skin.points[a].clone().lerp(skin.points[b], 0.5));
  skin.at.forEach((head, v) => {
    const own = to.get(head) ?? head;
    skin.at[v] = own;
    const place = goal.get(own);
    if (place) skin.points[v].copy(place);
  });
  relink(skin, index);
  return to.size;
}

/** The neighbours again, after places have been joined. */
function relink(skin: Skin, index: THREE.BufferAttribute) {
  skin.near.clear();
  for (let t = 0; t < index.count; t += 3)
    for (let n = 0; n < 3; n += 1) {
      const a = skin.at[index.getX(t + n)],
        b = skin.at[index.getX(t + ((n + 1) % 3))];
      if (a === b) continue;
      if (!skin.near.has(a)) skin.near.set(a, new Set());
      if (!skin.near.has(b)) skin.near.set(b, new Set());
      skin.near.get(a)!.add(b);
      skin.near.get(b)!.add(a);
    }
}

/**
 * The corners of the triangles that are left. `care` says how dear a place is:
 * 1 anywhere, more where the shape must hold, on a face or a foot. It runs while
 * the page loads, so it keeps to plain numbers.
 */
export function thinSkin(
  { points, at }: Skin,
  index: ArrayLike<number>,
  goal: number,
  care: (p: THREE.Vector3) => number
): number[] {
  // Each triangle's corners, and the place each corner stands on.
  const corner = new Int32Array(index.length);
  const place = new Int32Array(index.length);
  /** The triangles round a place, oldest first. */
  const round: number[][] = [];
  const heads: number[] = [];
  let tris = 0;
  for (let t = 0; t < index.length; t += 3) {
    const a = at[index[t]],
      b = at[index[t + 1]],
      c = at[index[t + 2]];
    if (a === b || b === c || c === a) continue;
    for (let n = 0; n < 3; n += 1) {
      const h = at[index[t + n]];
      corner[tris * 3 + n] = index[t + n];
      place[tris * 3 + n] = h;
      if (!round[h]) {
        round[h] = [];
        heads.push(h);
      }
      round[h].push(tris);
    }
    tris += 1;
  }
  const gone = new Uint8Array(tris);
  const count = points.length;
  const at3 = new Float64Array(count * 3);
  points.forEach((p, v) => p.toArray(at3, v * 3));

  const ab = new THREE.Vector3(),
    ac = new THREE.Vector3(),
    before = new THREE.Vector3(),
    after = new THREE.Vector3();
  /** A triangle's slope, with the place `u` moved to `v`. */
  const slope = (t: number, u: number, v: number, out: THREE.Vector3) => {
    const a = place[t * 3],
      b = place[t * 3 + 1],
      c = place[t * 3 + 2];
    const from = points[a === u ? v : a];
    out.subVectors(points[b === u ? v : b], from);
    return out.cross(ac.subVectors(points[c === u ? v : c], from));
  };

  // What leaving a triangle's plane costs a place: ten numbers of a square form each.
  const form = new Float64Array(count * 10);
  const add = new Float64Array(10);
  for (let t = 0; t < tris; t += 1) {
    slope(t, -1, -1, ab);
    const area = ab.length();
    if (area < 1e-14) continue;
    const { x, y, z } = before.copy(ab).divideScalar(area);
    const d = -before.dot(points[corner[t * 3]]);
    add.set([x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d]);
    for (let n = 0; n < 3; n += 1)
      for (let i = 0, q = place[t * 3 + n] * 10; i < 10; i += 1) form[q + i] += add[i] * area;
  }

  const dear = new Float64Array(count);
  for (const h of heads) dear[h] = care(points[h]);
  /** The place each place would be drawn into, and what that costs. */
  const into = new Int32Array(count);
  const cost = new Float64Array(count);
  const wish = (u: number) => {
    const q = u * 10,
      ux = at3[u * 3],
      uy = at3[u * 3 + 1],
      uz = at3[u * 3 + 2];
    let best = -1,
      least = Infinity;
    for (const t of round[u])
      for (let n = t * 3; n < t * 3 + 3; n += 1) {
        const w = place[n];
        if (w === u) continue;
        const x = at3[w * 3],
          y = at3[w * 3 + 1],
          z = at3[w * 3 + 2];
        const dx = ux - x,
          dy = uy - y,
          dz = uz - z;
        const c =
          (form[q] * x * x +
            2 * form[q + 1] * x * y +
            2 * form[q + 2] * x * z +
            2 * form[q + 3] * x +
            form[q + 4] * y * y +
            2 * form[q + 5] * y * z +
            2 * form[q + 6] * y +
            form[q + 7] * z * z +
            2 * form[q + 8] * z +
            form[q + 9] +
            2e-6 * (dx * dx + dy * dy + dz * dz)) *
          dear[u];
        if (c < least) {
          best = w;
          least = c;
        }
      }
    into[u] = best;
    cost[u] = least;
  };

  /** A place marked with the present number belongs to the ring being looked at. */
  const mark = new Int32Array(count);
  let turn = 0;
  const markRing = (h: number) => {
    turn += 1;
    for (const t of round[h])
      for (let n = t * 3; n < t * 3 + 3; n += 1) if (place[n] !== h) mark[place[n]] = turn;
  };
  const cornerOn = (t: number, h: number) => {
    const n = t * 3;
    return corner[place[n] === h ? n : place[n + 1] === h ? n + 1 : n + 2];
  };
  const touches = (t: number, h: number) =>
    place[t * 3] === h || place[t * 3 + 1] === h || place[t * 3 + 2] === h;
  /** The two triangles between `u` and `v`, and the corners that take the place of those of `u`. */
  const shared = [0, 0],
    leaves = [0, 0],
    takes = [0, 0];
  /** Whether `u` can be drawn into `v`. */
  const fits = (u: number, v: number) => {
    // An edge between two triangles, and no other way from the one to the other.
    let sides = 0;
    for (const t of round[u])
      if (touches(t, v)) {
        if (sides === 2) return false;
        leaves[sides] = cornerOn(t, u);
        takes[sides] = cornerOn(t, v);
        shared[sides] = t;
        sides += 1;
      }
    if (sides !== 2) return false;
    markRing(u);
    let common = 0;
    for (const t of round[v])
      for (let n = t * 3; n < t * 3 + 3; n += 1)
        if (mark[place[n]] === turn && place[n] !== v) {
          mark[place[n]] = 0;
          common += 1;
        }
    if (common !== 2) return false;
    for (const t of round[u]) {
      if (t === shared[0] || t === shared[1]) continue;
      const own = cornerOn(t, u);
      if (own !== leaves[0] && own !== leaves[1]) return false;
      slope(t, -1, -1, before);
      slope(t, u, v, after);
      if (before.dot(after) < 0.25 * before.length() * after.length() || after.lengthSq() < 1e-16)
        return false;
    }
    return true;
  };

  const still = new Uint8Array(count);
  let left = tris;
  while (left > goal) {
    const wishes: number[] = [];
    for (const u of heads) {
      if (!round[u].length) continue;
      wish(u);
      if (into[u] >= 0) wishes.push(u);
    }
    wishes.sort((a, b) => cost[a] - cost[b]);
    still.fill(0);
    let done = 0;
    const most = Math.max(8, wishes.length * 0.12);
    for (const u of wishes) {
      if (left <= goal || done >= most) break;
      const v = into[u];
      if (still[u] || still[v] || !fits(u, v)) continue;
      for (const t of round[u])
        for (let n = t * 3; n < t * 3 + 3; n += 1) if (place[n] !== u) still[place[n]] = 1;
      for (const t of shared) {
        for (let n = t * 3; n < t * 3 + 3; n += 1) {
          const own = round[place[n]];
          own.splice(own.indexOf(t), 1);
        }
        gone[t] = 1;
        left -= 1;
      }
      for (const t of round[u]) {
        const n = place[t * 3] === u ? t * 3 : place[t * 3 + 1] === u ? t * 3 + 1 : t * 3 + 2;
        // Two seams can leave from one corner: the later one is the one that counts.
        corner[n] = corner[n] === leaves[1] ? takes[1] : takes[0];
        place[n] = v;
        round[v].push(t);
      }
      round[u] = [];
      for (let i = 0; i < 10; i += 1) form[v * 10 + i] += form[u * 10 + i];
      done += 1;
    }
    if (!done) break;
  }
  const corners: number[] = [];
  for (let t = 0; t < tris; t += 1)
    if (!gone[t]) corners.push(corner[t * 3], corner[t * 3 + 1], corner[t * 3 + 2]);
  return corners;
}

/** A geometry with only the corners that are left, every attribute as it was. */
export function keepCorners(source: THREE.BufferGeometry, corners: readonly number[]) {
  const place = new Map<number, number>();
  const kept: number[] = [];
  const index = corners.map((v) => {
    let n = place.get(v);
    if (n === undefined) {
      n = kept.length;
      place.set(v, n);
      kept.push(v);
    }
    return n;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.name = source.name;
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const size = attribute.itemSize;
    const From = name === 'skinIndex' ? Uint16Array : Float32Array;
    const values = new From(kept.length * size);
    kept.forEach((v, n) => {
      for (let i = 0; i < size; i += 1) values[n * size + i] = attribute.getComponent(v, i);
    });
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
  }
  geometry.setIndex(new THREE.BufferAttribute(Uint16Array.from(index), 1));
  return { geometry, kept };
}
