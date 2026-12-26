/**
 * A marsh frog (art entry G6), 17 cm of it: it sits with its hind legs folded into a Z,
 * leaps at full stretch and blows up its throat to sing. One shape with two morphs.
 */
import * as THREE from 'three';
import { AnimalSkin, type Paint, type Ring } from './animalSkin';

export const FROG_MORPHS = ['leap', 'throat'] as const;
const SIZE = 0.17;

type Point = readonly [number, number, number];
function shape(leap: boolean, throat: boolean): THREE.BufferGeometry {
  const skin = new AnimalSkin();
  const s = (rows: readonly Ring[]): Ring[] =>
    rows.map(([x, y, z, w, h]) => [x * SIZE, y * SIZE, z * SIZE, w * SIZE, h * SIZE]);
  // Olive green with dark blots, a light line down the back, cream below.
  const coat: Paint = (along, up, out) => {
    if (up < -0.3) return '#dcdcae';
    if (up > 0.9) return '#8d9c4a';
    const blot = Math.sin(along * 23 + out * 4) * Math.sin(along * 11 - out * 7);
    return blot > 0.42 ? '#2c3817' : up < 0.15 ? '#6d7a3a' : '#4b6426';
  };
  const lie = (y: number, flat: number): number => (leap ? flat : y);
  skin.tube(
    0,
    s([
      [0, lie(0.13, 0.3), -0.44, 0.08, 0.05],
      [0, lie(0.19, 0.32), -0.33, 0.2, 0.12],
      [0, lie(0.27, 0.36), -0.12, 0.275, 0.185],
      [0, lie(0.36, 0.4), 0.1, 0.27, 0.19],
      [0, lie(0.42, 0.43), 0.28, 0.225, 0.145],
      [0, lie(0.435, 0.44), 0.42, 0.155, 0.095],
      [0, lie(0.43, 0.44), 0.52, 0.06, 0.04],
      [0, lie(0.43, 0.44), 0.545, 0.012, 0.008],
    ]),
    coat,
    12,
    2
  );
  const blown = throat ? 1 : 0.05;
  skin.tube(
    0,
    s([
      [0, lie(0.31, 0.35), 0.2, 0.05, 0.03],
      [0, lie(0.31, 0.35) - 0.1 * blown, 0.27, 0.1 + 0.12 * blown, 0.05 + 0.13 * blown],
      [0, lie(0.32, 0.35) - 0.11 * blown, 0.36, 0.1 + 0.11 * blown, 0.05 + 0.12 * blown],
      [0, lie(0.36, 0.38) - 0.03 * blown, 0.45, 0.05 + 0.03 * blown, 0.03],
    ]),
    '#ece8c4',
    10,
    2
  );
  // Eyes that stand up out of the head: green lids, gold, a flat black pupil.
  const ey = lie(0.555, 0.565);
  for (const side of [-1, 1]) {
    skin.tube(
      0,
      s([
        [side * 0.12, ey - 0.02, 0.19, 0.02, 0.02],
        [side * 0.135, ey, 0.25, 0.075, 0.08],
        [side * 0.135, ey, 0.32, 0.068, 0.07],
        [side * 0.13, ey - 0.01, 0.37, 0.02, 0.02],
      ]),
      (_a, up) => (up > 0.35 ? '#465c25' : '#6d7a3a'),
      9,
      2
    );
    skin.tube(
      0,
      s([
        [side * 0.178, ey, 0.245, 0.01, 0.01],
        [side * 0.188, ey + 0.004, 0.288, 0.03, 0.05],
        [side * 0.176, ey, 0.335, 0.01, 0.01],
      ]),
      '#e0b23a',
      9,
      2
    );
    skin.tube(
      0,
      s([
        [side * 0.205, ey + 0.002, 0.262, 0.002, 0.002],
        [side * 0.213, ey + 0.002, 0.29, 0.012, 0.021],
        [side * 0.203, ey + 0.002, 0.318, 0.002, 0.002],
      ]),
      '#0d0e0b',
      7,
      2
    );
    const limb = (points: readonly Point[], widths: readonly number[], paint: Paint, round = 7) =>
      skin.tube(
        0,
        s(points.map(([x, y, z], i) => [side * x, y, z, widths[i], widths[i]] as const)),
        paint,
        round,
        2
      );
    const bars: Paint = (along, up) =>
      up < -0.4 ? '#c9cc94' : Math.sin(along * 26) > 0.45 ? '#2f3d16' : '#506a2c';
    const [hip, knee, ankle, heel, toe]: Point[] = leap
      ? [
          [0.13, 0.3, -0.3],
          [0.24, 0.27, -0.66],
          [0.17, 0.27, -1.06],
          [0.19, 0.24, -1.26],
          [0.22, 0.18, -1.55],
        ]
      : [
          [0.17, 0.17, -0.28],
          [0.4, 0.24, 0.06],
          [0.31, 0.075, -0.36],
          [0.36, 0.03, -0.18],
          [0.47, 0.012, 0.12],
        ];
    const middle = (a: Point, b: Point, up: number): Point => [
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2 + up,
      (a[2] + b[2]) / 2,
    ];
    limb([hip, middle(hip, knee, 0.02), knee], [0.1, 0.105, 0.05], bars, 8);
    limb([knee, middle(knee, ankle, 0.01), ankle], [0.055, 0.066, 0.034], bars);
    limb([ankle, heel], [0.034, 0.03], bars, 6);
    // The long webbed foot, flat.
    skin.tube(
      0,
      s([
        [side * heel[0], heel[1], heel[2], 0.028, 0.02],
        [
          side * (heel[0] + toe[0]) * 0.5,
          (heel[1] + toe[1]) / 2,
          (heel[2] + toe[2]) / 2,
          0.055,
          0.012,
        ],
        [side * toe[0], toe[1], toe[2], 0.1, 0.006],
      ]),
      '#5f6c31',
      7,
      1
    );
    const [shoulder, elbow, wrist, hand]: Point[] = leap
      ? [
          [0.19, 0.33, 0.16],
          [0.25, 0.26, 0.02],
          [0.22, 0.24, -0.14],
          [0.21, 0.23, -0.24],
        ]
      : [
          [0.19, 0.27, 0.2],
          [0.31, 0.15, 0.13],
          [0.27, 0.03, 0.25],
          [0.25, 0.012, 0.36],
        ];
    limb([shoulder, elbow, wrist], [0.06, 0.044, 0.028], bars);
    skin.tube(
      0,
      s([
        [side * wrist[0], wrist[1], wrist[2], 0.03, 0.02],
        [side * hand[0], hand[1], hand[2], 0.065, 0.008],
      ]),
      '#5f6c31',
      6,
      1
    );
  }
  return skin.plain();
}

export function createFrogGeometry(): THREE.BufferGeometry {
  const rest = shape(false, false);
  for (const [i, other] of [shape(true, false), shape(false, true)].entries()) {
    for (const name of ['position', 'normal'] as const) {
      const from = rest.getAttribute(name).array,
        to = other.getAttribute(name).array;
      const change = new THREE.Float32BufferAttribute(
        Float32Array.from(to, (value, k) => value - from[k]),
        3
      );
      change.name = FROG_MORPHS[i];
      (rest.morphAttributes[name] ??= []).push(change);
    }
    other.dispose();
  }
  rest.morphTargetsRelative = true;
  return rest;
}
