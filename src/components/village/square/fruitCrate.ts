/** A slatted crate of apples or eggs outside a shop (finShops): round fruit, heaped as it was tipped in. */
import * as THREE from 'three';
import { chance, type HouseMesh, type V3 } from './houseMesh';

const PINE = ['#c29a60', '#b48a52'] as const;
const _tint = new THREE.Color();

/** A colour a shade lighter or darker than its neighbour, and a little riper or greener. */
export function ripened(colour: string, k: number, ripe = 1): string {
  const hsl = { h: 0, s: 0, l: 0 };
  _tint.set(colour).getHSL(hsl);
  return `#${_tint
    .setHSL(
      (hsl.h + 0.045 * ripe * (chance(k, 91) - 0.35) + 1) % 1,
      hsl.s * (0.82 + 0.25 * chance(k, 92)),
      hsl.l * (1 - 0.2 * ripe + 0.36 * ripe * chance(k, 93))
    )
    .getHexString()}`;
}

const profile = (points: readonly (readonly [number, number])[]) =>
  points.map(([x, y]) => new THREE.Vector2(x, y));
/** Half an apple: what is under its shoulder lies on the others. The hollow round the stalk is in it. */
const APPLE = profile([
  [0.86, -0.34],
  [1, 0.12],
  [0.78, 0.66],
  [0.34, 0.86],
  [0.001, 0.6],
]);
const EGG = profile([
  [0.5, -0.8],
  [0.92, -0.2],
  [0.86, 0.3],
  [0.5, 0.86],
  [0.001, 1.1],
]);

/** One of them, its middle at the origin, `r` across the shoulder. `bedded`: seen from above only. */
export const fruit = (kind: 'apple' | 'egg', r: number, around = 8, bedded = false) =>
  new THREE.LatheGeometry((kind === 'egg' ? EGG : APPLE).slice(bedded ? 1 : 0), around).scale(
    r,
    r,
    r
  );

/** The crate is 0.54 by 0.38 m and tips towards the street by `pitch`. */
export function fruitCrate(
  m: HouseMesh,
  at: V3,
  pitch: number,
  kind: 'apple' | 'egg',
  colour: string,
  seed: number
) {
  const before = m.frame.clone();
  m.frame.multiply(new THREE.Matrix4().makeRotationX(pitch).setPosition(...at));
  const [w, d, h] = [0.27, 0.19, 0.17];
  // Two slats a side with a dark gap, and the bed the fruit lies on.
  m.block(-w + 0.012, w - 0.012, 0.01, h - 0.05, -d + 0.012, d - 0.012, '#5b442b', 'b');
  for (const [y0, y1, c] of [
    [0.012, 0.082, 0],
    [0.098, h, 1],
  ] as const) {
    for (const s of [-1, 1]) {
      m.block(
        -w,
        w,
        y0,
        y1,
        Math.min(s * d, s * (d - 0.012)),
        Math.max(s * d, s * (d - 0.012)),
        PINE[c],
        'b'
      );
      m.block(
        Math.min(s * w, s * (w - 0.012)),
        Math.max(s * w, s * (w - 0.012)),
        y0,
        y1,
        -d,
        d,
        PINE[1 - c],
        'b'
      );
    }
  }
  const small = kind === 'egg';
  const r = small ? 0.034 : 0.052;
  // One bed filling the crate, and a few more on top of it towards the back.
  const rows: [number, number, number, number][] = small
    ? [
        [7, 5, 0.0, 0],
        [5, 2, 0.052, -0.05],
      ]
    : [
        [5, 4, 0.0, 0],
        [4, 2, 0.066, -0.035],
      ];
  let k = 0;
  for (const [across, deep, up, back] of rows)
    for (let j = 0; j < deep; j++)
      for (let i = 0; i < across; i++, k++) {
        // Somebody has bought from this corner.
        if (!up && i === across - 1 && j === deep - 1) continue;
        const n = Math.floor(seed * 10) + k;
        const off = (set: number) => (chance(n, set) - 0.5) * r * 0.6;
        const step = up ? r * 2.05 : (2 * (w - 0.02 - r)) / (across - 1);
        const stepZ = up ? r * 2.05 : (2 * (d - 0.02 - r)) / (deep - 1);
        m.add(
          fruit(kind, r * (0.9 + 0.16 * chance(n, 52)), up ? 7 : 6, !up)
            .rotateX((small ? 0.7 : 0.55) * (chance(n, 53) - 0.3))
            .rotateZ((small ? 1.3 : 0.9) * (chance(n, 54) - 0.5))
            .rotateY(chance(n, 55) * 6)
            .translate(
              (i - (across - 1) / 2) * step + off(56),
              h - 0.035 + up + off(57) * 0.4,
              back + (j - (deep - 1) / 2) * stepZ + off(58)
            ),
          ripened(colour, n, small ? 0.35 : 1)
        );
      }
  m.frame.copy(before);
}
