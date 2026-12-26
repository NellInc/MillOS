/**
 * The yellow flag and the water lily (art entry G6), where a twelve-sided ball stood
 * for each. The helpers take the ball's radius and give a geometry with the same three
 * attributes and no index, so the plots pack, tint and batch it as they did the ball.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';

type P = readonly [number, number, number];
class Petals {
  private readonly at: number[] = [];
  /** A strip of rows, two edges and a raised or sunken middle, seen from both sides. */
  petal(rows: readonly (readonly [P, P, P])[]): this {
    const face = (a: P, b: P, c: P) => this.at.push(...a, ...b, ...c, ...a, ...c, ...b);
    for (let i = 1; i < rows.length; i++)
      for (const side of [0, 1] as const) {
        const [a, b, c, d] = [
          rows[i - 1][side],
          rows[i - 1][side + 1],
          rows[i][side],
          rows[i][side + 1],
        ];
        face(a, b, d);
        // The last row of a pointed petal is one point.
        if (c !== d) face(a, d, c);
      }
    return this;
  }
  done(size: number): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(this.at, 3);
    geometry.setAttribute('position', position);
    geometry.computeVertexNormals();
    // Light comes through a petal: both faces lean to the sky, so none is black from below.
    const normal = geometry.getAttribute('normal');
    const n = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i);
      n.y = Math.abs(n.y) + 0.45;
      n.normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    geometry.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(new Float32Array(position.count * 2), 2)
    );
    return geometry.scale(size, size, size);
  }
}
/** A petal by its middle line, `out` and `up`, and half its width, turned about the stem. */
function row(turn: number, out: number, up: number, wide: number, fold: number): [P, P, P] {
  const s = Math.sin(turn),
    c = Math.cos(turn);
  const spot = (side: number, lift: number): P => [
    s * out + c * side,
    up + lift,
    c * out - s * side,
  ];
  if (wide <= 0) {
    const tip = spot(0, 0);
    return [tip, tip, tip];
  }
  return [spot(-wide, fold), spot(0, 0), spot(wide, fold)];
}

/** Three broad falls that arch out and hang, three narrow standards between them. */
export function createFlagFlower(radius: number): THREE.BufferGeometry {
  const flower = new Petals();
  for (let i = 0; i < 3; i++) {
    const turn = (i * Math.PI * 2) / 3 + 0.3;
    flower.petal([
      row(turn, 0.05, -0.12, 0.16, 0.1),
      row(turn, 0.62, 0.36, 0.34, 0.1),
      row(turn, 1.22, 0.08, 0.56, -0.08),
      row(turn, 1.42, -0.55, 0.36, -0.1),
      row(turn, 1.38, -0.9, 0, 0),
    ]);
    flower.petal([
      row(turn + Math.PI / 3, 0.06, -0.1, 0.12, 0.06),
      row(turn + Math.PI / 3, 0.3, 0.75, 0.24, 0.08),
      row(turn + Math.PI / 3, 0.22, 1.32, 0, 0),
    ]);
  }
  return flower.done(radius * 1.15);
}

/** A low open cup: eight pointed petals outside, six that stand steeper within. */
export function createLilyFlower(radius: number): THREE.BufferGeometry {
  const flower = new Petals();
  for (const [count, start, reach, rise, wide] of [
    [8, 0, 1.62, 0.62, 0.42],
    [6, 0.3, 1.02, 0.98, 0.34],
  ] as const)
    for (let i = 0; i < count; i++) {
      const turn = start + (i * Math.PI * 2) / count;
      flower.petal([
        row(turn, 0.12, -0.42, 0.12, 0.04),
        row(turn, reach * 0.62, -0.42 + rise * 0.42, wide, 0.16),
        row(turn, reach, -0.42 + rise * 1.25, 0, 0),
      ]);
    }
  return flower.done(radius * 1.2);
}

/** ART G6: the balls go when G6 is on for good. */
const ball = (radius: number) => new THREE.DodecahedronGeometry(radius, 0);
export const flagBloom = (radius: number): THREE.BufferGeometry =>
  artOn('G6') ? createFlagFlower(radius) : ball(radius);
export const lilyBloom = (radius: number): THREE.BufferGeometry =>
  artOn('G6') ? createLilyFlower(radius) : ball(radius);
/** A round leaf on the water, with its one slit when G6 is on. */
export const lilyLeaf = (
  radius: number,
  thick: number,
  sides: number,
  turn = 0
): THREE.BufferGeometry =>
  artOn('G6')
    ? new THREE.CylinderGeometry(
        radius,
        radius,
        thick,
        sides + 4,
        1,
        false,
        turn + 0.17,
        Math.PI * 2 - 0.34
      )
    : new THREE.CylinderGeometry(radius, radius, thick, sides);
