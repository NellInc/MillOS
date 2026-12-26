/**
 * THE GROCER'S TINS, JARS, PACKETS AND TILL (endStreet).
 *
 * Shapes for the labels in `grocerPrint.ts`: a tin has a rolled steel rim top and bottom, a
 * jar a brass lid over its glass, a packet folded ends. Each stands in its own small shade
 * on the board. All of it goes into the square's printed finish, so it costs no draw.
 */
import * as THREE from 'three';
import { chance, type HouseMesh, type V3 } from './houseMesh';
import { BOARD_UV, cardUv, labelUv, WALL_REPEAT, WALL_UV, type Label } from './grocerPrint';
import { chip, type Swatch } from './squarePrint';

type Uv = readonly [number, number, number, number];
const flat = (name: Swatch): Uv => {
  const [u, v] = chip(name);
  return [u, v, u, v];
};
const WHITE = '#ffffff';
/** All there is to see of a round thing against a wall. */
const FRONT = -Math.PI * 0.62,
  SWEEP = Math.PI * 1.24;

const onto = (g: THREE.BufferGeometry, [u0, v0, u1, v1]: Uv) => {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return g;
};

interface Kind {
  readonly shape: 'tin' | 'packet' | 'jar';
  readonly r: number;
  readonly h: number;
  readonly label: Label;
  /** What shows of its body behind the label. */
  readonly body: Swatch;
  readonly stack?: boolean;
}
const KINDS: readonly Kind[] = [
  { shape: 'tin', r: 0.056, h: 0.14, label: 'tea', body: 'parsley', stack: true },
  { shape: 'packet', r: 0.064, h: 0.2, label: 'flour', body: 'paper' },
  { shape: 'jar', r: 0.048, h: 0.15, label: 'jam', body: 'plum' },
  { shape: 'tin', r: 0.066, h: 0.18, label: 'cocoa', body: 'plum' },
  { shape: 'packet', r: 0.052, h: 0.15, label: 'salt', body: 'navy', stack: true },
  { shape: 'jar', r: 0.05, h: 0.16, label: 'honey', body: 'ochre' },
  { shape: 'tin', r: 0.05, h: 0.105, label: 'mustard', body: 'ochre', stack: true },
  { shape: 'packet', r: 0.068, h: 0.225, label: 'oats', body: 'navy' },
  { shape: 'tin', r: 0.084, h: 0.17, label: 'biscuits', body: 'red' },
  { shape: 'packet', r: 0.056, h: 0.17, label: 'rice', body: 'white' },
];

/** One thing with its foot at the origin, facing z. `whole` closes its back as well, for the window. */
function goods(m: HouseMesh, kind: Kind, around: number, whole = false) {
  const { shape, r, h, label, body } = kind;
  const picture = labelUv(label);
  const ring = (a: number, b: number, y0: number, y1: number, uv: Uv, shade = WHITE) =>
    m.add(
      onto(
        new THREE.CylinderGeometry(b, a, y1 - y0, around, 1, true, FRONT, SWEEP).translate(
          0,
          (y0 + y1) / 2,
          0
        ),
        uv
      ),
      shade
    );
  if (shape === 'packet') {
    const d = r * 0.6;
    m.quad([-r, 0, d], [r, 0, d], [r, h, d], [-r, h, d], WHITE, 1, picture);
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [d, -d] : [-d, d];
      m.quad([s * r, 0, a], [s * r, 0, b], [s * r, h, b], [s * r, h, a], WHITE, 0.72, flat(body));
    }
    m.quad([-r, h, d], [r, h, d], [r, h, -d], [-r, h, -d], WHITE, 0.94, flat(body));
    if (whole) m.quad([r, 0, -d], [-r, 0, -d], [-r, h, -d], [r, h, -d], WHITE, 0.7, flat(body));
    return;
  }
  const jar = shape === 'jar';
  const rim = jar ? 'brass' : 'steel';
  const [low, high] = jar ? [0, h * 0.86] : [0.007, h - 0.007];
  if (!jar) ring(r * 1.045, r * 1.045, 0, 0.008, flat(rim), '#e4e4e4');
  ring(r, r, low, high, picture);
  ring(
    r * (jar ? 0.86 : 1.045),
    r * (jar ? 0.86 : 1.045),
    h - (jar ? h * 0.15 : 0.008),
    h,
    flat(rim)
  );
  m.add(
    new THREE.CircleGeometry(r * (jar ? 0.86 : 1.045), around + 2)
      .rotateX(-Math.PI / 2)
      .translate(0, h, 0),
    '#ececec',
    chip(rim)
  );
  if (whole)
    m.add(
      new THREE.CylinderGeometry(r, r, h, 5, 1, true, FRONT + SWEEP, Math.PI * 2 - SWEEP).translate(
        0,
        h / 2,
        0
      ),
      '#c8c8c8',
      chip(body)
    );
}

/** The dark a thing stands in, a little to the wall's side of it. */
const shadeUnder = (m: HouseMesh, r: number, d: number) =>
  m.quad(
    [-r * 1.06, 0.0014, d * 1.05],
    [r * 1.06, 0.0014, d * 1.05],
    [r * 1.06, 0.0014, -d * 1.35],
    [-r * 1.06, 0.0014, -d * 1.35],
    WHITE,
    [0.5, 0.3],
    flat('dark')
  );

/** The next thing along a board, or two of it. Says how much room it took, 0 if there was none. */
export function labelledGoods(
  m: HouseMesh,
  pick: number,
  x: number,
  y: number,
  deep: number,
  to: number,
  t: (n: number) => number,
  i: number,
  fine: boolean
): number {
  const kind = KINDS[Math.floor(pick * KINDS.length)];
  const { r, h, shape, stack } = kind;
  const step = 2 * r + 0.012 + 0.012 * t(4);
  if (x + step > to + 0.01) return 0;
  const before = m.frame.clone();
  const base = Math.max(r + 0.012, deep - r - 0.03);
  if (!i && fine) {
    // What it costs, on a card pinned to the board's edge.
    const c = x + r + 0.02;
    m.quad(
      [c - 0.031, y - 0.036, deep + 0.004],
      [c + 0.031, y - 0.036, deep + 0.004],
      [c + 0.031, y + 0.006, deep + 0.002],
      [c - 0.031, y + 0.006, deep + 0.002],
      WHITE,
      1,
      cardUv(Math.floor(pick * 97))
    );
  }
  // Somebody has had one from the front.
  if (i > 1 && t(5) < 0.12) return step;
  const high = stack && t(6) < 0.4 ? 2 : 1;
  for (let k = 0; k < high; k++) {
    m.frame
      .copy(before)
      .multiply(
        new THREE.Matrix4()
          .makeRotationY(0.3 * (t(7 + k) - 0.5))
          .setPosition(x + step / 2 + 0.008 * (t(9) - 0.5) * k, y + k * h, base)
      );
    if (!k) shadeUnder(m, r, shape === 'packet' ? r * 0.6 : r);
    goods(m, kind, fine ? 9 : 5);
  }
  m.frame.copy(before);
  return step;
}

/** Three stepped stacks and a row of jars before them, behind the window's glass. */
export function labelledWindow(
  m: HouseMesh,
  xs: readonly number[],
  jars: readonly number[],
  shelf: number,
  z: number
) {
  const before = m.frame.clone();
  const put = (kind: Kind, x: number, y: number, at: number, turn: number) => {
    m.frame.copy(before).multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, at));
    if (y === shelf) shadeUnder(m, kind.r, kind.r);
    goods(m, kind, 8, true);
  };
  xs.forEach((x, i) => {
    const kind = { ...KINDS[[0, 6, 3][i % 3]], r: 0.073, h: 0.155 };
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 4 - row; k++)
        put(
          kind,
          x + (k - (3 - row) / 2) * 0.17,
          shelf + row * 0.156,
          z - 0.05,
          0.5 * (chance(i * 16 + row * 4 + k, 5) - 0.5)
        );
  });
  jars.forEach((x, i) => put(KINDS[i % 2 ? 5 : 2], x, shelf, z + 0.18, 0.4 * (chance(i, 8) - 0.5)));
  m.frame.copy(before);
}

/** A length of the painted boards behind the shelves, printed as often as it takes. */
export function boardedWall(
  m: HouseMesh,
  a: number,
  b: number,
  y0: number,
  y1: number,
  shade: readonly [number, number]
) {
  const pieces = Math.max(1, Math.round((b - a) / WALL_REPEAT));
  for (let i = 0; i < pieces; i++) {
    const [l, r] = [a + ((b - a) * i) / pieces, a + ((b - a) * (i + 1)) / pieces];
    m.quad([l, y0, 0], [r, y0, 0], [r, y1, 0], [l, y1, 0], WHITE, shade, WALL_UV);
  }
}
export const boardGrain = BOARD_UV;

/**
 * The store's own small counter behind the shop, where two tea chests stood: a panelled
 * front, a grained top, brass scales with their weights, and a till with its drawer.
 */
export function storeCounter(m: HouseMesh, x0: number, x1: number, back: number) {
  const front = back + 0.46,
    top = 0.88;
  const box = (
    a: number,
    b: number,
    y0: number,
    y1: number,
    c: number,
    d: number,
    name: Swatch,
    shade = '#c4c4c4',
    hidden = 'b'
  ) => m.block(a, b, y0, y1, c, d, shade, hidden, flat(name));
  box(x0, x1, 0, top - 0.04, back + 0.03, front - 0.04, 'navy', '#b8b8b8', 'kbt');
  m.block(x0 - 0.02, x1 + 0.02, top - 0.04, top, back + 0.02, front, WHITE, 'k', BOARD_UV);
  box(x0, x1, 0, 0.09, front - 0.04, front - 0.02, 'dark', '#b0b0b0', 'kblr');
  const panels = 2;
  for (let i = 0; i < panels; i++) {
    const [a, b] = [
      x0 + ((x1 - x0) * i) / panels + 0.05,
      x0 + ((x1 - x0) * (i + 1)) / panels - 0.05,
    ];
    const f = front - 0.04;
    // Raised rails round a sunk field: the upper edge in shade, the lower catches light.
    box(a, b, 0.7, 0.72, f, f + 0.012, 'navy', '#f0f0f0', 'kb');
    box(a, b, 0.17, 0.19, f, f + 0.012, 'navy', '#ffffff', 'k');
    for (const x of [a, b - 0.02])
      box(x, x + 0.02, 0.19, 0.7, f, f + 0.012, 'navy', '#dcdcdc', 'kbt');
  }
  const at = (x: number, y: number, z: number): V3 => [x, y, z];
  const brass = (g: THREE.BufferGeometry, [x, y, z]: V3, shade = '#f2f2f2') =>
    m.add(g.translate(x, y, z), shade, chip('brass'));
  // Scales: a foot, a pillar, a beam, and two pans on their chains.
  const [sx, sz] = [x0 + 0.24, front - 0.2];
  brass(new THREE.CylinderGeometry(0.05, 0.085, 0.03, 10), at(sx, top + 0.015, sz), '#d8d8d8');
  brass(new THREE.CylinderGeometry(0.008, 0.012, 0.3, 6), at(sx, top + 0.17, sz));
  brass(new THREE.SphereGeometry(0.016, 6, 5), at(sx, top + 0.33, sz));
  m.bar(
    at(sx - 0.15, top + 0.292, sz),
    at(sx + 0.15, top + 0.308, sz),
    0.012,
    '#f2f2f2',
    chip('brass')
  );
  for (const s of [-1, 1]) {
    const y = top + 0.3 + s * 0.008,
      pan = top + 0.11 + s * 0.016;
    for (const [dx, dz] of [
      [-0.055, 0.03],
      [0.055, 0.03],
      [0, -0.06],
    ])
      m.bar(
        at(sx + s * 0.15, y, sz),
        at(sx + s * 0.15 + dx, pan + 0.012, sz + dz),
        0.004,
        '#e0e0e0',
        chip('brass')
      );
    brass(new THREE.CylinderGeometry(0.072, 0.05, 0.018, 12), at(sx + s * 0.15, pan, sz));
  }
  // A paper of tea in the light pan, two weights in the other.
  box(sx + 0.115, sx + 0.185, top + 0.13, top + 0.18, sz - 0.025, sz + 0.025, 'paper', WHITE);
  for (const [dx, r] of [
    [-0.17, 0.018],
    [-0.13, 0.013],
  ])
    brass(new THREE.CylinderGeometry(r, r, 0.034, 8), at(sx + dx, top + 0.12, sz), '#dcdcdc');
  // The till: a drawer, a sloped bank of keys and its window with the last sum in it.
  const [t0, t1] = [x1 - 0.38, x1 - 0.06];
  const tz = front - 0.06;
  box(t0, t1, top, top + 0.09, back + 0.08, tz, 'dark', '#e0e0e0');
  box(t0 + 0.02, t1 - 0.02, top + 0.02, top + 0.07, tz, tz + 0.006, 'wood', WHITE, 'k');
  brass(new THREE.SphereGeometry(0.01, 6, 4), at((t0 + t1) / 2, top + 0.045, tz + 0.012));
  m.quad(
    [t0 + 0.02, top + 0.09, tz - 0.02],
    [t1 - 0.02, top + 0.09, tz - 0.02],
    [t1 - 0.02, top + 0.23, tz - 0.16],
    [t0 + 0.02, top + 0.23, tz - 0.16],
    WHITE,
    0.8,
    flat('iron')
  );
  for (let row = 0; row < 3; row++)
    for (let k = 0; k < 5; k++)
      m.add(
        new THREE.CylinderGeometry(0.011, 0.011, 0.012, 6)
          .rotateX(Math.PI / 4)
          .translate(t0 + 0.06 + k * 0.05, top + 0.125 + row * 0.036, tz - 0.05 - row * 0.036),
        WHITE,
        chip('white')
      );
  box(t0 + 0.02, t1 - 0.02, top + 0.09, top + 0.4, back + 0.1, tz - 0.16, 'brass', '#d0d0d0');
  box(t0 + 0.06, t1 - 0.06, top + 0.29, top + 0.36, tz - 0.16, tz - 0.156, 'dark', WHITE, 'kb');
  for (const [i, x] of [t0 + 0.1, t0 + 0.17].entries())
    m.quad(
      [x, top + 0.3, tz - 0.154],
      [x + 0.055, top + 0.3, tz - 0.154],
      [x + 0.055, top + 0.35, tz - 0.154],
      [x, top + 0.35, tz - 0.154],
      WHITE,
      1,
      cardUv(i)
    );
}
