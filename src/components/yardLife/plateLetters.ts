/**
 * NUMBER PLATES YOU CAN READ (art entry D9): letters of straight strokes, as they
 * are pressed on a real plate, for a few triangles each. Two letters, two digits,
 * three letters, pale in front and yellow behind.
 */
import * as THREE from 'three';

/** Strokes on a grid two wide and four high: x, y, x, y ... for each run of the pen. */
const STROKES: Readonly<Record<string, readonly (readonly number[])[]>> = {
  A: [
    [0, 0, 0, 3.2, 0.7, 4, 1.3, 4, 2, 3.2, 2, 0],
    [0, 1.7, 2, 1.7],
  ],
  B: [
    [0, 0, 0, 4, 1.5, 4, 1.9, 3.5, 1.9, 2.6, 1.5, 2.1, 0, 2.1],
    [1.5, 2.1, 2, 1.6, 2, 0.5, 1.5, 0, 0, 0],
  ],
  C: [[2, 3.1, 1.4, 4, 0.6, 4, 0, 3.2, 0, 0.8, 0.6, 0, 1.4, 0, 2, 0.9]],
  D: [[0, 0, 0, 4, 1.2, 4, 2, 3.1, 2, 0.9, 1.2, 0, 0, 0]],
  E: [
    [2, 4, 0, 4, 0, 0, 2, 0],
    [0, 2.1, 1.6, 2.1],
  ],
  F: [
    [2, 4, 0, 4, 0, 0],
    [0, 2.1, 1.6, 2.1],
  ],
  G: [[2, 3.2, 1.4, 4, 0.6, 4, 0, 3.2, 0, 0.8, 0.6, 0, 1.4, 0, 2, 0.8, 2, 1.8, 1.1, 1.8]],
  H: [
    [0, 0, 0, 4],
    [2, 0, 2, 4],
    [0, 2, 2, 2],
  ],
  I: [[1, 0, 1, 4]],
  J: [[2, 4, 2, 0.8, 1.4, 0, 0.6, 0, 0, 0.8]],
  K: [
    [0, 0, 0, 4],
    [2, 4, 0.1, 1.8],
    [0.8, 2.5, 2, 0],
  ],
  L: [[0, 4, 0, 0, 1.9, 0]],
  M: [[0, 0, 0, 4, 1, 1.9, 2, 4, 2, 0]],
  N: [[0, 0, 0, 4, 2, 0, 2, 4]],
  O: [[0, 0.8, 0, 3.2, 0.6, 4, 1.4, 4, 2, 3.2, 2, 0.8, 1.4, 0, 0.6, 0, 0, 0.8]],
  P: [[0, 0, 0, 4, 1.4, 4, 2, 3.4, 2, 2.4, 1.4, 1.8, 0, 1.8]],
  R: [
    [0, 0, 0, 4, 1.4, 4, 2, 3.4, 2, 2.5, 1.4, 1.9, 0, 1.9],
    [1.1, 1.9, 2, 0],
  ],
  S: [[2, 3.3, 1.4, 4, 0.6, 4, 0, 3.3, 0, 2.6, 2, 1.5, 2, 0.7, 1.4, 0, 0.6, 0, 0, 0.7]],
  T: [
    [0, 4, 2, 4],
    [1, 4, 1, 0],
  ],
  U: [[0, 4, 0, 0.8, 0.6, 0, 1.4, 0, 2, 0.8, 2, 4]],
  V: [[0, 4, 1, 0, 2, 4]],
  W: [[0, 4, 0.4, 0, 1, 2.2, 1.6, 0, 2, 4]],
  X: [
    [0, 0, 2, 4],
    [0, 4, 2, 0],
  ],
  Y: [
    [0, 4, 1, 1.9, 2, 4],
    [1, 1.9, 1, 0],
  ],
  '&': [
    [
      2, 0, 0.3, 2.9, 0.4, 3.6, 0.9, 4, 1.4, 3.5, 1.3, 2.9, 0, 1.4, 0, 0.6, 0.6, 0, 1.3, 0.2, 2,
      1.5,
    ],
  ],
  '\u00a3': [
    [2, 3.3, 1.5, 4, 0.9, 4, 0.5, 3.3, 0.5, 0.9, 0, 0, 2, 0],
    [0, 2, 1.4, 2],
  ],
  '.': [[0.9, 0, 1.1, 0]],
  0: [[0, 0.8, 0, 3.2, 0.6, 4, 1.4, 4, 2, 3.2, 2, 0.8, 1.4, 0, 0.6, 0, 0, 0.8]],
  1: [[0.4, 3.3, 1.2, 4, 1.2, 0]],
  2: [[0, 3.2, 0.6, 4, 1.4, 4, 2, 3.3, 2, 2.6, 0, 0, 2, 0]],
  3: [[0, 4, 2, 4, 1, 2.4, 1.6, 2.4, 2, 1.8, 2, 0.7, 1.4, 0, 0.6, 0, 0, 0.7]],
  4: [[1.5, 0, 1.5, 4, 0, 1.2, 2.1, 1.2]],
  5: [[1.9, 4, 0.1, 4, 0, 2.3, 1.4, 2.4, 2, 1.8, 2, 0.7, 1.4, 0, 0.5, 0, 0, 0.6]],
  6: [[1.8, 4, 0.7, 3.2, 0, 1.6, 0, 0.7, 0.6, 0, 1.4, 0, 2, 0.7, 2, 1.6, 1.4, 2.2, 0.3, 2.2]],
  7: [[0, 4, 2, 4, 0.8, 0]],
  8: [
    [1, 2.1, 0.1, 2.8, 0.1, 3.4, 0.7, 4, 1.3, 4, 1.9, 3.4, 1.9, 2.8, 1, 2.1],
    [1, 2.1, 0, 1.4, 0, 0.6, 0.6, 0, 1.4, 0, 2, 0.6, 2, 1.4, 1, 2.1],
  ],
  9: [[0.2, 0, 1.3, 0.8, 2, 2.4, 2, 3.3, 1.4, 4, 0.6, 4, 0, 3.3, 0, 2.4, 0.6, 1.8, 1.7, 1.8]],
};

const FIRST = 'BCDEFHKLMNPRSTVWY';
const LAST = 'ABCDEFHJKLMNPRSTVWXY';
/** One car's number: the same for the same seed, and no two seeds near each other alike. */
export function registration(seed: number): string {
  const at = (from: string, step: number, more: number) => from[(seed * step + more) % from.length];
  const year = 10 + ((seed * 7 + 3) % 16);
  // The last three stand a fixed way apart, so that they are never the same letter.
  const end = [2, 9, 15].map((more) => at(LAST, 7, more)).join('');
  return `${at(FIRST, 5, 5)}${at(LAST, 3, 8)}${year} ${end}`;
}

/** `words` as flat strokes about (0, 0), read from +z, `height` tall. Plain corners, no index. */
export function strokedLetters(words: string, height: number, bold = 0.62): THREE.BufferGeometry {
  const unit = height / (4 + bold);
  const position: number[] = [];
  let x = 0;
  const half = bold / 2;
  for (const letter of words) {
    const runs = STROKES[letter];
    if (!runs) {
      x += 1.5;
      continue;
    }
    for (const run of runs)
      for (let i = 0; i + 3 < run.length; i += 2) {
        const [ax, ay, bx, by] = [run[i], run[i + 1], run[i + 2], run[i + 3]];
        const long = Math.hypot(bx - ax, by - ay);
        // Along the stroke, and across it to the left.
        const [ux, uy] = [((bx - ax) / long) * half, ((by - ay) / long) * half];
        const [sx, sy] = [-uy, ux];
        // Only the free ends and the straight corners reach past their points.
        const p = [
          [ax - ux * 0.7 - sx, ay - uy * 0.7 - sy],
          [bx + ux * 0.7 - sx, by + uy * 0.7 - sy],
          [bx + ux * 0.7 + sx, by + uy * 0.7 + sy],
          [ax - ux * 0.7 + sx, ay - uy * 0.7 + sy],
        ];
        for (const k of [0, 1, 2, 0, 2, 3]) position.push(x + p[k][0], p[k][1], 0);
      }
    x += 2 + bold + 0.62;
  }
  const wide = x - 0.62 - bold;
  for (let i = 0; i < position.length; i += 3) {
    position[i] = (position[i] - wide / 2) * unit;
    position[i + 1] = (position[i + 1] - 2) * unit;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      position.map((_, i) => (i % 3 === 2 ? 1 : 0)),
      3
    )
  );
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array(position.length / 1.5), 2)
  );
  return g;
}
