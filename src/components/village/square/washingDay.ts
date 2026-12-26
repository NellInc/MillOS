/**
 * Washing on a line (finShops): cloth that sags between its pegs, folds softly down to a
 * hem that is nowhere straight, and moves off the line a little with the air. Among the
 * sheets and towels hang a shirt and a row of socks.
 */
import * as THREE from 'three';
import { chance, type HouseMesh, type V3 } from './houseMesh';

const LINE_SAG = 0.26;
/** Metres the top of a cloth hangs down between two pegs. */
const BETWEEN_PEGS = 0.03;
const PEG = '#c79c66';
const PIECES = ['sheet', 'shirt', 'towel', 'socks', 'cloth'] as const;

const shaded = (colour: string, k: number) =>
  `#${new THREE.Color(colour).multiplyScalar(k).getHexString()}`;

export function hangWashing(m: HouseMesh, a: V3, b: V3, cloths: readonly string[]) {
  const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const along: V2 = [(b[0] - a[0]) / run, (b[2] - a[2]) / run];
  /** A place on the line, `d` metres from its first post, `off` metres out from it. */
  const at = (d: number, y: number, off: number): V3 => {
    const t = d / run;
    return [
      a[0] + along[0] * d - along[1] * off,
      a[1] + (b[1] - a[1]) * t - LINE_SAG * Math.sin(Math.PI * t) + y,
      a[2] + along[1] * d + along[0] * off,
    ];
  };
  for (let i = 0; i < 10; i++)
    m.bar(at((run * i) / 10, 0, 0), at((run * (i + 1)) / 10, 0, 0), 0.01, '#d8d0bd');
  const peg = (d: number) => {
    const [x, y, z] = at(d, 0, 0);
    m.block(x - 0.011, x + 0.011, y - 0.05, y + 0.03, z - 0.011, z + 0.011, PEG, 'b');
  };
  /** A cloth as a grid; `place` gives a corner from its shares across and down. Both faces. */
  const cloth = (
    across: number,
    down: number,
    colour: string,
    place: (u: number, v: number) => V3
  ) => {
    const g = new THREE.PlaneGeometry(1, 1, across, down);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...place(p.getX(i) + 0.5, 0.5 - p.getY(i)));
    g.computeVertexNormals();
    const back = g.clone();
    const index = back.index!;
    for (let i = 0; i < index.count; i += 3) {
      const c = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, c);
    }
    back.computeVertexNormals();
    m.add(g, colour);
    // Light comes through thin cloth: the far face is hardly darker.
    m.add(back, shaded(colour, 0.94));
  };
  const n = cloths.length;
  const share = run / n;
  cloths.forEach((colour, i) => {
    const kind = PIECES[i % PIECES.length];
    const from = share * (i + 0.12);
    const wide = share * 0.76;
    const phase = chance(i, 14) * 6;
    const wind = 0.05 + 0.07 * chance(i, 15);
    if (kind === 'socks') {
      const pairs = Math.max(4, Math.floor(wide / 0.115));
      for (let k = 0; k < pairs; k++)
        sock(m, at, from + (wide * (k + 0.5)) / pairs, k, colour, peg);
      return;
    }
    if (kind === 'shirt') {
      shirt(at, from + wide / 2, colour, cloth, peg, phase);
      return;
    }
    const long = { sheet: 0.98, towel: 0.62, cloth: 0.44 }[kind] * (0.94 + 0.12 * chance(i, 16));
    const gaps = kind === 'sheet' ? 3 : 2;
    for (let k = 0; k <= gaps; k++) peg(from + (wide * k) / gaps);
    cloth(kind === 'sheet' ? 14 : 10, 5, colour, (u, v) => {
      const sag = BETWEEN_PEGS * Math.abs(Math.sin(Math.PI * u * gaps));
      const fold = Math.sin(u * 11 + phase) + 0.45 * Math.sin(u * 23 + phase * 2);
      const off = (0.006 + 0.036 * v) * fold + wind * v * v;
      // The corners hang lower than the middle, and one of them lower than the other.
      const hem =
        0.05 * (2 * u - 1) ** 2 +
        0.045 * u * (chance(i, 17) - 0.3) +
        0.014 * Math.sin(u * 17 + phase);
      return at(
        from + wide * (u + 0.02 * v * Math.sin(phase + u * 5)),
        -sag * (1 - 0.5 * v) - v * (long + hem),
        off
      );
    });
  });
}
type V2 = readonly [number, number];
type At = (d: number, y: number, off: number) => V3;

/** Pegged at its shoulders, the sleeves hanging. */
function shirt(
  at: At,
  middle: number,
  colour: string,
  cloth: (
    across: number,
    down: number,
    colour: string,
    place: (u: number, v: number) => V3
  ) => void,
  peg: (d: number) => void,
  phase: number
) {
  const [half, long] = [0.235, 0.66];
  peg(middle - 0.17);
  peg(middle + 0.17);
  cloth(10, 6, colour, (u, v) => {
    const s = 2 * u - 1;
    // Shoulders slope from a neck that dips; the tails are cut round.
    const top = 0.075 * Math.max(0, 1 - (s / 0.42) ** 2) + 0.05 * Math.max(0, Math.abs(s) - 0.45);
    const tails = 0.07 * (1 - s * s);
    const y = -top - v * (long - top + tails);
    const width = half * (1 - 0.07 * Math.sin(Math.PI * v));
    return at(middle + s * width, y, (0.01 + 0.035 * v) * Math.sin(u * 9 + phase) + 0.06 * v * v);
  });
  const darker = shaded(colour, 0.93);
  for (const side of [-1, 1])
    cloth(3, 5, darker, (u, v) => {
      const across = (u - 0.5) * (0.15 - 0.05 * v);
      // Out over the shoulder, then straight down, swinging a little.
      const out = half - 0.03 + 0.13 * Math.sin(Math.min(1, v * 1.6) * 1.2);
      return at(
        middle + side * (out + across * (0.45 + 0.55 * v)),
        -0.05 - 0.52 * v - (0.5 - u) * 0.12 * (1 - v) * -1,
        0.02 + 0.05 * v * v + 0.02 * Math.sin(u * Math.PI) + 0.015 * Math.sin(v * 7 + phase)
      );
    });
}

const SOCKS = ['#4c5a6b', '#a4574c', '#e4dcc8', '#5f7358'] as const;
/** One sock by its toe: a foot, a heel and a leg with a striped top at the bottom. */
function sock(
  m: HouseMesh,
  at: At,
  d: number,
  k: number,
  colour: string,
  peg: (d: number) => void
) {
  const pair = k >> 1;
  const paint = pair % 2 ? colour : SOCKS[pair % SOCKS.length];
  const leg = 0.21 + 0.05 * chance(pair, 24);
  const swing = 0.03 * (chance(k, 25) - 0.5);
  peg(d);
  const outline: V2[] = [
    [-0.026, 0],
    [0.02, -0.005],
    [0.036, -0.1],
    [0.062, -0.15],
    [0.05, -0.19],
    [0.024, -0.2],
  ];
  const w = 0.033;
  // The foot down to the heel, the leg below it, and its top.
  const quads: [V2, V2, V2, V2, number][] = [
    [[-0.034, -0.12], [0.04, -0.12], outline[1], outline[0], 1],
    [[-0.03, -0.18], [0.058, -0.17], [0.04, -0.12], [-0.034, -0.12], 0.86],
    [[-w, -0.2 - leg * 0.72], [w, -0.2 - leg * 0.72], [0.058, -0.17], [-0.03, -0.18], 1],
    [
      [-w, -0.2 - leg],
      [w + 0.002, -0.2 - leg + 0.008],
      [w, -0.2 - leg * 0.72],
      [-w, -0.2 - leg * 0.72],
      0.7,
    ],
  ];
  for (const [A, B, C, D, shade] of quads) {
    const put = ([x, y]: V2) => at(d + x + swing * -y * 3, y, 0.012 + 0.09 * y * y);
    m.quad(put(A), put(B), put(C), put(D), paint, shade);
    m.quad(put(B), put(A), put(D), put(C), paint, shade * 0.95);
  }
}
