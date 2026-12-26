import * as THREE from 'three';
import type { WorkerBodyType } from './workerTypes';
import { armAxis, CUTS } from './workerCut';

/**
 * Gloves with a cuff (art entry C7). The hand's own skin takes one even colour that
 * stops dead under a real cuff standing off the wrist; before, the colour faded into
 * the forearm like dye. Part of the arms' one mesh, so there is no draw more.
 *
 * Working if the edge of the glove is a line from every side and moves with the hand.
 */
const COLUMNS = 14;
const step = THREE.MathUtils.smoothstep;

function jointX(skeleton: THREE.Skeleton, name: string): number | null {
  const i = skeleton.bones.findIndex((bone) => bone.name === name);
  if (i < 0) return null;
  return Math.abs(
    new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[i].clone().invert()).x
  );
}

export function gloveHands(
  geometry: THREE.BufferGeometry,
  skeleton: THREE.Skeleton,
  body: WorkerBodyType,
  skin: THREE.Color,
  glove: THREE.Color,
  binding: THREE.Color,
  /** Under a coat's sleeve there is no room for a cuff: the sleeve is the edge. */
  sleeved: boolean
): THREE.BufferGeometry | null {
  const wrist = jointX(skeleton, 'WristL');
  const { position, normal, skinIndex, skinWeight } = geometry.attributes;
  if (!wrist || !position || !normal || !skinIndex || !skinWeight) return null;
  if (skin.toArray().some((c) => c <= 0)) return null;
  const over = (c: THREE.Color, tone = 1) =>
    [(c.r * tone) / skin.r, (c.g * tone) / skin.g, (c.b * tone) / skin.b] as const;
  const dyed = over(glove);
  const starts = wrist - (sleeved ? 0.02 : 0.034);
  const colour: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const s = Math.abs(position.getX(i));
    if (s < starts) colour.push(1, 1, 1);
    else {
      // The fold between the knuckles and the worn tips, and no second colour.
      const tone = 1 - 0.1 * Math.exp(-(((s - 0.713) / 0.02) ** 2)) - 0.12 * step(s, 0.79, 0.83);
      colour.push(dyed[0] * tone, dyed[1] * tone, dyed[2] * tone);
    }
  }
  const dressed = geometry.clone();
  dressed.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  if (sleeved) return dressed;

  // From the hand up over the wrist and back in under itself: distance along the arm,
  // how far off the skin, and how it is dyed.
  const trim = over(binding);
  const line: readonly (readonly [number, number, readonly number[]])[] = [
    [0.03, -0.001, over(glove, 0.8)],
    [0.018, 0.0045, dyed],
    [-0.006, 0.006, over(glove, 0.94)],
    [-0.034, 0.0095, dyed],
    [-0.05, 0.0125, over(glove, 1.06)],
    [-0.0505, 0.0145, trim],
    [-0.063, 0.0155, trim],
    [-0.0645, 0.011, over(binding, 0.6)],
    [-0.048, 0.001, over(binding, 0.4)],
  ];
  const p: number[] = [],
    tint: number[] = [],
    from: number[] = [],
    index: number[] = [];
  const axisY = CUTS[body].axisY;
  for (const side of [-1, 1]) {
    const near: number[] = [];
    for (let i = 0; i < position.count; i++)
      if (position.getX(i) * side > wrist - 0.11 && position.getX(i) * side < wrist + 0.07)
        near.push(i);
    if (near.length < 12) return dressed;
    // How far the arm goes out in each direction. Past the wrist only what lies behind
    // counts: the root of the thumb would draw the cuff out to a point.
    const reach = (x: number, a: number) => {
      const z = armAxis(body, x);
      const ahead = x > wrist - 0.01 ? 0.006 : 0.028;
      let out = 0.02;
      for (const i of near) {
        const d = position.getX(i) * side - x;
        if (d > -0.034 && d < ahead)
          out = Math.max(
            out,
            (position.getY(i) - axisY) * Math.cos(a) + (position.getZ(i) - z) * Math.sin(a)
          );
      }
      return Math.min(out, 0.06);
    };
    const start = p.length / 3;
    const turn = (Math.PI * 2) / COLUMNS;
    for (const [along, lift, dye] of line) {
      const x = wrist + along;
      let mean = 0;
      for (let c = 0; c < COLUMNS; c++) mean += reach(x, c * turn) / COLUMNS;
      for (let c = 0; c <= COLUMNS; c++) {
        const a = c * turn;
        // Evened out and held near a round, or one stray corner of the arm makes a spike.
        const even = (reach(x, a - turn) + 2 * reach(x, a) + reach(x, a + turn)) / 4;
        const r = Math.min(even, mean * 1.14) + lift;
        const at = [side * x, axisY + Math.cos(a) * r, armAxis(body, x) + Math.sin(a) * r];
        p.push(...at);
        tint.push(...dye);
        let best = near[0],
          least = Infinity;
        for (const i of near) {
          const d =
            (position.getX(i) - at[0]) ** 2 +
            (position.getY(i) - at[1]) ** 2 +
            (position.getZ(i) - at[2]) ** 2;
          if (d < least) {
            least = d;
            best = i;
          }
        }
        from.push(best);
      }
    }
    const width = COLUMNS + 1;
    for (let r = 1; r < line.length; r++)
      for (let c = 1; c < width; c++) {
        const d = start + r * width + c,
          b = d - width;
        if (side > 0) index.push(b - 1, d - 1, b, b, d - 1, d);
        else index.push(b - 1, b, d - 1, d - 1, b, d);
      }
  }
  const cuff = new THREE.BufferGeometry().setIndex(index);
  cuff.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  cuff.computeVertexNormals();
  const first = position.count,
    more = from.length;
  for (const [name, attribute] of Object.entries(dressed.attributes)) {
    const own = attribute as THREE.BufferAttribute;
    const array = new (own.array.constructor as new (n: number) => THREE.TypedArray)(
      own.itemSize * (first + more)
    );
    const grown = new THREE.BufferAttribute(array, own.itemSize, own.normalized);
    for (let i = 0; i < first + more; i++)
      for (let k = 0; k < own.itemSize; k++) {
        const c = i - first;
        grown.setComponent(
          i,
          k,
          c < 0
            ? own.getComponent(i, k)
            : name === 'position'
              ? p[c * 3 + k]
              : name === 'normal'
                ? cuff.attributes.normal.getComponent(c, k)
                : name === 'color'
                  ? tint[c * 3 + k]
                  : own.getComponent(from[c], k)
        );
      }
    dressed.setAttribute(name, grown);
  }
  cuff.dispose();
  const order = Array.from(
    dressed.index?.array ?? Array.from({ length: first }, (_, i) => i)
  ).concat(index.map((i) => i + first));
  dressed.setIndex(order);
  dressed.userData.workerCuffFrom = first;
  // How much of the index is cuffs, for whoever takes them off (C4).
  dressed.userData.gloveCuffs = index.length;
  dressed.computeBoundingBox();
  dressed.computeBoundingSphere();
  return dressed;
}

/** The elbow bends over a hand's breadth of the bare arm, not between two rings of it. */
export function easeElbows(geometry: THREE.BufferGeometry, skeleton: THREE.Skeleton): void {
  const elbow = jointX(skeleton, 'LowerArmL');
  const { position, skinIndex, skinWeight } = geometry.attributes;
  if (!elbow || !position || !skinIndex || !skinWeight) return;
  const bone = (name: string) => skeleton.bones.findIndex((b) => b.name === name);
  for (const side of ['L', 'R'] as const) {
    const upper = bone(`UpperArm${side}`),
      lower = bone(`LowerArm${side}`);
    if (upper < 0 || lower < 0) continue;
    for (let i = 0; i < position.count; i++) {
      const s = position.getX(i) * (side === 'L' ? 1 : -1);
      if (s < elbow - 0.05 || s > elbow + 0.07) continue;
      let only = true;
      for (let k = 0; k < 4; k++) {
        const j = skinIndex.getComponent(i, k);
        if (skinWeight.getComponent(i, k) > 0.001 && j !== upper && j !== lower) only = false;
      }
      if (!only) continue;
      const bend = step(s, elbow - 0.05, elbow + 0.055);
      skinIndex.setXYZW(i, upper, lower, 0, 0);
      skinWeight.setXYZW(i, 1 - bend, bend, 0, 0);
    }
  }
}
