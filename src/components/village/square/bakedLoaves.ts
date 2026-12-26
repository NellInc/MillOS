/**
 * Bread with a crust (endSquare). A loaf is one closed skin that has risen, spread over its
 * tin or slumped on the oven's floor, and its picture is what the fire and the knife did: gold on
 * the crown, brown on the shoulder, pale at the foot, and cuts that opened and show the crumb.
 *
 * The picture is laid from the crown outwards, so its middle is the top of the loaf and its
 * edge the underside. No cut is a piece of its own, so none can lift off the crust.
 */
import * as THREE from 'three';
import { chance, type HouseMesh, type V2 } from './houseMesh';

export type Baked = 'cob' | 'ringed' | 'bloomer' | 'tin' | 'bun' | 'baguette';
export const BAKED: readonly Baked[] = ['cob', 'bloomer', 'tin', 'bun', 'baguette', 'ringed'];

interface Cut {
  readonly x: number;
  readonly z: number;
  /** Radians from across the loaf. */
  readonly turn: number;
  readonly long: number;
  readonly wide: number;
}
/** A ring of the skin: how far out, how high, and how far out on the picture; all 0 to 1. */
type Ring = readonly [out: number, up: number, on: number];

interface Shape {
  /** Half across, height, half along, m. */
  readonly size: readonly [number, number, number];
  readonly rings: readonly Ring[];
  /** 1 is round seen from above; less is squarer. */
  readonly round: number;
  readonly cuts: readonly Cut[];
  /** How much flour lies on the crown, 0 to 1. */
  readonly flour: number;
}

const HEARTH: readonly Ring[] = [
  [0.42, 0.93, 0.27],
  [0.78, 0.69, 0.52],
  [1, 0.33, 0.77],
  [0.93, 0.05, 0.94],
];
const cut = (x: number, z: number, turn: number, long: number, wide: number): Cut => ({
  x,
  z,
  turn,
  long,
  wide,
});

const SHAPES: Record<Baked, Shape> = {
  cob: {
    size: [0.108, 0.108, 0.108],
    rings: HEARTH,
    round: 1,
    cuts: [cut(0, 0, 0.6, 0.074, 0.011), cut(0, 0, 0.6 + Math.PI / 2, 0.074, 0.011)],
    flour: 0.35,
  },
  ringed: {
    size: [0.112, 0.1, 0.112],
    rings: HEARTH,
    round: 1,
    cuts: [cut(0.02, 0, 1.25, 0.08, 0.012)],
    flour: 1,
  },
  bloomer: {
    size: [0.076, 0.092, 0.158],
    rings: HEARTH,
    round: 0.86,
    cuts: [-1.5, -0.5, 0.5, 1.5].map((k) => cut(0, k * 0.062, 0.62, 0.05, 0.0105)),
    flour: 0.12,
  },
  tin: {
    size: [0.058, 0.132, 0.1],
    // Straight up the tin, out over its rim, and a round top.
    rings: [
      [0.5, 0.97, 0.24],
      [0.9, 0.86, 0.45],
      [1.08, 0.71, 0.6],
      [0.98, 0.61, 0.7],
      [0.9, 0.02, 0.97],
    ],
    round: 0.5,
    cuts: [cut(0, 0, Math.PI / 2, 0.052, 0.009)],
    flour: 0.06,
  },
  bun: {
    size: [0.052, 0.052, 0.052],
    rings: [
      [0.5, 0.92, 0.32],
      [1, 0.42, 0.72],
      [0.9, 0.04, 0.95],
    ],
    round: 1,
    cuts: [],
    flour: 0.7,
  },
  baguette: {
    size: [0.034, 0.05, 0.25],
    rings: [
      [0.62, 0.88, 0.4],
      [1, 0.42, 0.75],
      [0.82, 0.03, 0.96],
    ],
    round: 0.9,
    cuts: [-2, -1, 0, 1, 2].map((k) => cut(0, k * 0.09, 1.16, 0.046, 0.0075)),
    flour: 0.15,
  },
};
export const loafSize = (kind: Baked) => SHAPES[kind].size;

/** The rings of a skin with `finer - 1` more between each two, on a smooth line through them. */
function between(rings: readonly Ring[], finer: number): readonly Ring[] {
  if (finer === 1) return rings;
  const line: Ring[] = [[-rings[0][0], rings[0][1], -rings[0][2]], [0, 1, 0], ...rings];
  const all: Ring[] = [];
  for (let i = 1; i + 1 < line.length; i++)
    for (let k = 1; k <= finer; k++) {
      const t = k / finer;
      const [a, b, c, d] = [line[i - 1], line[i], line[i + 1], line[i + 2] ?? line[i + 1]];
      all.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
        ) as unknown as Ring
      );
    }
  return all;
}

/** One loaf standing on its base with its middle at the origin, its length along z. */
export function loafSkin(
  kind: Baked,
  around: number,
  uvAt: (x: number, y: number) => V2,
  finer = 1
) {
  const {
    size: [w, h, d],
    round,
  } = SHAPES[kind];
  const rings = between(SHAPES[kind].rings, finer);
  const at: number[] = [0, h, 0],
    uv: number[] = [...uvAt(0, 0)],
    index: number[] = [];
  const square = (v: number) => Math.sign(v) * Math.abs(v) ** round;
  rings.forEach(([out, up, on], r) => {
    for (let i = 0; i < around; i++) {
      const a = ((i + 0.5 * (r % 2)) / around) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      at.push(square(c) * out * w, up * h, square(s) * out * d);
      uv.push(...uvAt(c * on, s * on));
      const [here, next] = [1 + r * around + i, 1 + r * around + ((i + 1) % around)];
      if (!r) {
        index.push(0, next, here);
        continue;
      }
      const [over, beside] = [here - around, next - around];
      // The rings are half a step apart, so that no edge runs down the loaf in a line.
      if (r % 2) index.push(over, beside, here, beside, next, here);
      else index.push(over, next, here, over, beside, next);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

type Rgb = readonly [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const GOLD: Rgb = [206, 142, 68],
  BROWN: Rgb = [142, 78, 32],
  FOOT: Rgb = [188, 128, 70],
  CRUMB: Rgb = [240, 212, 154],
  BURNT: Rgb = [92, 46, 20],
  FLOUR: Rgb = [246, 232, 202];
const smooth = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** A soft unevenness, `n` lumps across the picture. */
function lumps(x: number, y: number, n: number, seed: number) {
  const [u, v] = [(x + 1) * 0.5 * n, (y + 1) * 0.5 * n];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [f, g] = [smooth(0, 1, u - i), smooth(0, 1, v - j)];
  const c = (a: number, b: number) => chance((i + a) * 57 + (j + b) * 131, seed);
  return (c(0, 0) * (1 - f) + c(1, 0) * f) * (1 - g) + (c(0, 1) * (1 - f) + c(1, 1) * f) * g;
}

/**
 * The crust at a point of the picture, -1 to 1 both ways, `y` along the loaf. `plain` is for a
 * skin that is painted by its corners: they lie too far apart for a cut or for spots of flour, and
 * made blotches of both. It gets one even dusting, and its cuts from `cutSkins`.
 */
export function crust(kind: Baked, x: number, y: number, plain = false): Rgb {
  const {
    size: [w, , d],
    cuts,
    flour,
  } = SHAPES[kind];
  const out = Math.hypot(x, y);
  const uneven = lumps(x, y, 9, 71) - 0.5,
    fine = lumps(x, y, 34, 72) - 0.5;
  let c = mix(GOLD, BROWN, smooth(0.12, 0.62, out + 0.35 * uneven));
  if (kind === 'tin') c = mix(c, FOOT, 0.85 * smooth(0.64, 0.74, out));
  else c = mix(c, FOOT, 0.6 * smooth(0.8, 0.96, out + 0.1 * uneven));
  c = mix(c, BURNT, 0.16 * Math.max(0, fine) * 2);
  // Flour: where the dough lay in its basket, or a hand threw it.
  let dust = flour * smooth(0.7, 0.1, out) * smooth(0.42, 0.75, lumps(x, y, 24, 73) + 0.3 * uneven);
  if (kind === 'ringed')
    dust = 0.8 * smooth(0.82, 0.6, out) * smooth(0.1, 0.75, 0.5 + 0.5 * Math.sin(out * 34));
  if (kind === 'bun') dust = 0.75 * smooth(0.55, 0.2, out + 0.3 * uneven);
  if (plain) {
    dust = 0.42 * flour * smooth(0.85, 0.15, out + 0.25 * uneven);
    return mix(c, FLOUR, dust);
  }
  c = mix(c, FLOUR, dust);
  for (const { x: cx, z: cz, turn, long, wide } of cuts) {
    const [px, pz] = [x * w - cx, y * d - cz];
    const along = (px * Math.cos(turn) + pz * Math.sin(turn)) / long;
    if (Math.abs(along) >= 1) continue;
    const off = -px * Math.sin(turn) + pz * Math.cos(turn);
    // Widest in the middle, and open to one side more than the other.
    const half = wide * (1 - along * along) * (1 + 0.5 * uneven);
    const edge = off / half;
    if (Math.abs(edge) < 1)
      c = mix(CRUMB, GOLD, 0.35 * Math.max(0, edge) + 0.5 * Math.max(0, fine));
    else if (edge > -1.5 && edge < 0) c = mix(BURNT, c, smooth(-1.1, -1.5, edge));
    else if (edge > 0 && edge < 1.7) c = mix(FLOUR, c, 0.45 + 0.55 * smooth(1.05, 1.7, edge));
  }
  return c;
}

/** The skin over a point of the picture, and `over` metres more: where a cut is laid. */
function onSkin(
  kind: Baked,
  x: number,
  y: number,
  over: number
): readonly [number, number, number] {
  const {
    size: [w, h, d],
    round,
  } = SHAPES[kind];
  const line: readonly Ring[] = [[0, 1, 0], ...between(SHAPES[kind].rings, 6)];
  const on = Math.hypot(x, y);
  const k = Math.max(
    1,
    line.findIndex((r) => r[2] >= on)
  );
  const [a, b] = [line[k - 1], line[k]];
  const t = Math.min(1, (on - a[2]) / (b[2] - a[2]));
  const [out, up] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const [c, s] = on ? [x / on, y / on] : [1, 0];
  const square = (v: number) => Math.sign(v) * Math.abs(v) ** round;
  const lift = 1 + over / Math.max(w, 0.05);
  return [square(c) * out * w * lift, up * h + over, square(s) * out * d * lift];
}

/** Across a cut, from the lip that lifted to the side that lies: where, in half widths, and what. */
const LIPS: readonly (readonly [number, Rgb | null])[] = [
  [-1.5, null],
  [-1.05, BURNT],
  [-0.8, CRUMB],
  [0.25, CRUMB],
  [1, GOLD],
  [1.55, null],
];
/**
 * The cuts of a loaf as skins of their own, bent to the crust and a hair over it, for a mesh that
 * has no picture. Their edges have the crust's own colour, so that none reads as a strip laid on.
 */
export function cutSkins(kind: Baked): { skin: THREE.BufferGeometry; paint: Rgb[] }[] {
  const {
    size: [w, , d],
    cuts,
  } = SHAPES[kind];
  const steps = 8;
  // Near the point of a stick the crust is narrower than the cut, which would stand off it.
  return cuts
    .filter((one) => Math.abs(one.z) < 0.65 * d)
    .map(({ x: cx, z: cz, turn, long, wide }, n) => {
      const at: number[] = [],
        index: number[] = [],
        paint: Rgb[] = [];
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      for (let i = 0; i <= steps; i++) {
        const along = 0.985 * (2 * (i / steps) - 1);
        const half = wide * (1 - along * along) + 0.0004;
        LIPS.forEach(([edge, colour], k) => {
          const off = edge * half;
          const [x, z] = [cx + along * long * c - off * s, cz + along * long * s + off * c];
          const [u, v] = [x / w, z / d];
          // Two that cross do not lie in one skin.
          at.push(...onSkin(kind, u, v, 0.0018 + 0.0022 * (cuts.length === 2 ? n : 0)));
          const skin = crust(kind, u, v, true);
          // It runs out to nothing at either end.
          paint.push(colour ? mix(skin, colour, smooth(1, 0.55, Math.abs(along))) : skin);
          if (!i || !k) return;
          const here = i * LIPS.length + k;
          const [left, below] = [here - 1, here - LIPS.length];
          index.push(left, below, here, left, below - 1, below);
        });
      }
      const skin = new THREE.BufferGeometry();
      skin.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      skin.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
      skin.setIndex(index);
      skin.computeVertexNormals();
      return { skin, paint };
    });
}

const put = new THREE.Matrix4();
/** Lay one in a mesh whose finish has the picture: where, how large, and how dark it came out. */
export function layLoaf(
  m: HouseMesh,
  kind: Baked,
  place: THREE.Matrix4 | null,
  size: number,
  bake: number,
  around: number,
  uvAt: (x: number, y: number) => V2
) {
  const g = loafSkin(kind, around, uvAt).applyMatrix4(put.makeScale(size, size, size));
  if (place) g.applyMatrix4(place);
  const k = Math.round(255 * (1 - 0.28 * bake));
  const tint = [k, k - 6 * bake, k - 14 * bake].map((v) =>
    Math.max(0, Math.round(v)).toString(16).padStart(2, '0')
  );
  m.add(g, `#${tint.join('')}`);
}
