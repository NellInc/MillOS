/**
 * What the sellers have to sell (endSquare): apples with a hollow at the stalk, pears on their
 * sides, crates of slats, baskets that are woven and open, and sacks with a rolled neck. Painted
 * by the corner, so that all of it goes into a mesh that is there already.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { crustLoaf } from '../../scenery/crustLoaf';
import { MARKET_STALLS, type StallId } from '../../../constants/marketLayout';
import { instanceScale, instanceYaw } from '../../models/GeneratedModel';
import { chance } from './houseMesh';

/** Anything that takes a shape and its colour, and keeps the shape it was given. */
export interface Lay extends Pick<PlotGeometry, 'add'> {
  /** For the copy that is drawn from across the square: the same things with few sides. */
  readonly coarse?: boolean;
}
type V3 = readonly [number, number, number];
type Paint = (x: number, y: number, z: number, into: THREE.Color, corner: number) => void;

const c = new THREE.Color();
/** Puts a shape in, and then paints each corner by where it is in the shape's own frame. */
function painted(b: Lay, g: THREE.BufferGeometry, place: THREE.Matrix4, paint: Paint) {
  const at = g.getAttribute('position');
  const own = Float32Array.from(at.array);
  b.add(g.applyMatrix4(place), '#ffffff');
  const colour = g.getAttribute('color');
  for (let i = 0; i < at.count; i++) {
    paint(own[i * 3], own[i * 3 + 1], own[i * 3 + 2], c, i);
    colour.setXYZ(i, c.r, c.g, c.b);
  }
}
const lathe = (line: readonly (readonly [number, number])[], around: number) =>
  new THREE.LatheGeometry(
    line.map(([r, y]) => new THREE.Vector2(r, y)),
    around
  );
const placed = ([x, y, z]: V3, turn: number, tip = 0, size = 1) =>
  new THREE.Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new THREE.Matrix4().makeRotationY(turn))
    .multiply(new THREE.Matrix4().makeRotationZ(tip))
    .scale(new THREE.Vector3(size, size, size));

const APPLE = [
  [0.0, 0.3],
  [0.22, 0.02],
  [0.62, 0.06],
  [0.96, 0.62],
  [0.98, 1.08],
  [0.72, 1.56],
  [0.34, 1.68],
  [0.0, 1.4],
] as const;
const PEAR = [
  [0.0, 0.1],
  [0.3, 0.02],
  [0.78, 0.24],
  [1.0, 0.76],
  [0.94, 1.18],
  [0.62, 1.7],
  [0.42, 2.16],
  [0.33, 2.44],
  [0.14, 2.6],
  [0.0, 2.58],
] as const;

type Skin = readonly [ground: string, blush: string];
export const APPLES: Readonly<Record<'red' | 'green' | 'russet', readonly Skin[]>> = {
  red: [
    ['#c9a04a', '#a3211d'],
    ['#b93a28', '#8d1a1c'],
    ['#c4742f', '#b02a22'],
  ],
  green: [
    ['#9db04c', '#b9bd5c'],
    ['#8ba544', '#c2a257'],
  ],
  russet: [
    ['#b9994c', '#a65a2c'],
    ['#a9a04f', '#b8662f'],
    ['#c4a455', '#a8402a'],
  ],
};
const PEARS: readonly Skin[] = [
  ['#a9ab4a', '#b98a45'],
  ['#b7ae55', '#c08d4a'],
  ['#97a044', '#a8893f'],
];

const SQUASH: Skin = ['#d8ab6c', '#c98f4e'];

/** One apple or pear `r` metres across its half, the stalk end up before it is tipped. */
function fruit(
  b: Lay,
  line: readonly (readonly [number, number])[],
  at: V3,
  r: number,
  [ground, blush]: Skin,
  seed: number,
  tip: number
) {
  const [base, sun, brown] = [ground, blush, '#5d4426'].map((v) => new THREE.Color(v));
  const top = line[line.length - 1][1];
  if (b.coarse) {
    // A ball between its two colours; a pear is longer than it is wide.
    const long = line === APPLE ? 0.86 : 1.2;
    const ball = new THREE.IcosahedronGeometry(r * 0.96, 0).scale(1, long, 1);
    b.add(ball.applyMatrix4(placed(at, 0, tip)), `#${base.lerp(sun, 0.45).getHexString()}`);
    return;
  }
  const place = placed(at, chance(seed, 5) * 6.3, tip, r);
  // Its middle is at `at`, so that however it lies it lies as high.
  place.multiply(new THREE.Matrix4().makeTranslation(0, -0.86, 0));
  painted(b, lathe(line, 7), place, (x, y, z, into, i) => {
    const side = Math.max(0, x * 0.8 + 0.25 + 0.2 * Math.sin(z * 9 + y * 5));
    into.copy(base).lerp(sun, Math.min(1, side));
    // Speckled, and brown in the hollow round the stalk.
    into.multiplyScalar(0.92 + 0.16 * chance(i, seed));
    if (Math.hypot(x, z) < 0.12) into.lerp(brown, 0.6);
  });
  b.add(
    new THREE.CylinderGeometry(0.05, 0.035, 0.5, 3, 1, true)
      .translate(0.03, top + 0.2, 0)
      .applyMatrix4(place),
    '#4a3620'
  );
}

/** A heap on a floor `wide` by `long`, in layers that lie in the hollows of the last. */
function heap(
  wide: number,
  long: number,
  pitch: number,
  layers: number,
  one: (at: V3, seed: number) => void,
  seed: number
) {
  let n = seed;
  for (let k = 0; k < layers; k++) {
    const inset = pitch * (0.5 + 0.55 * k);
    const [columns, rows] = [wide, long].map((v) =>
      Math.max(1, Math.floor((v - 2 * inset) / pitch) + 1)
    );
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++) {
        n++;
        // What lies under two more layers, away from the edge, nobody sees.
        const inner = i > 0 && j > 0 && i < columns - 1 && j < rows - 1;
        if (inner && k < layers - 2) continue;
        const [u, v] = [columns, rows].map((of, axis) => {
          const span = (axis ? long : wide) - 2 * inset;
          return of > 1 ? ((axis ? j : i) / (of - 1) - 0.5) * span : 0;
        });
        const off = 0.14 * pitch;
        one(
          [
            u + off * (2 * chance(n, 1) - 1),
            pitch * (0.5 + 0.74 * k) + 0.06 * pitch * chance(n, 3),
            v + off * (2 * chance(n, 2) - 1),
          ],
          n
        );
      }
  }
}
export function apples(
  b: Lay,
  [x, y, z]: V3,
  wide: number,
  long: number,
  layers: number,
  kind: keyof typeof APPLES,
  seed = 0
) {
  const skins = APPLES[kind];
  heap(
    wide,
    long,
    0.084,
    layers,
    ([u, v, w], n) =>
      fruit(
        b,
        APPLE,
        [x + u, y + v, z + w],
        0.04 + 0.004 * chance(n, 7),
        skins[n % skins.length],
        n,
        (chance(n, 8) - 0.5) * 2.2
      ),
    seed
  );
}
export function pears(b: Lay, [x, y, z]: V3, wide: number, long: number, layers: number, seed = 0) {
  heap(
    wide,
    long,
    0.094,
    layers,
    ([u, v, w], n) =>
      fruit(
        b,
        PEAR,
        [x + u, y + v, z + w],
        0.038 + 0.003 * chance(n, 7),
        PEARS[n % PEARS.length],
        n,
        // On their sides, a few of them half up.
        1.5 - 0.5 * chance(n, 8)
      ),
    seed
  );
}

const SLAT = ['#a37f51', '#8f6c42', '#b08d5e', '#997648'] as const;
/** A crate of slats with daylight between them. `size` is across, high and along. */
export function slatCrate(b: Lay, [x, y, z]: V3, [w, h, d]: V3, turn = 0, seed = 0) {
  const place = placed([x, y, z], turn);
  if (b.coarse) {
    b.add(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).applyMatrix4(place), '#8f6f45');
    return;
  }
  let n = seed * 7;
  const plank = (size: V3, at: V3) =>
    b.add(
      new THREE.BoxGeometry(...size).translate(...at).applyMatrix4(place),
      SLAT[Math.floor(4 * chance(n++, 21))]
    );
  const T = 0.012;
  const rows = 3,
    gap = 0.018,
    high = (h - gap * (rows - 1)) / rows;
  for (let k = 0; k < rows; k++) {
    const mid = k * (high + gap) + high / 2;
    for (const s of [-1, 1]) {
      plank([w, high, T], [0, mid, s * (d / 2 - T / 2)]);
      plank([T, high, d - 2 * T - 0.004], [s * (w / 2 - T / 2), mid, 0]);
    }
  }
  // Its floor, and a post in each corner.
  b.add(
    new THREE.BoxGeometry(w - 0.03, 0.012, d - 0.03).translate(0, 0.02, 0).applyMatrix4(place),
    '#5f4629'
  );
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      plank([0.03, h - 0.006, 0.03], [s * (w / 2 - T - 0.016), h / 2, t * (d / 2 - T - 0.016)]);
}

/** A round basket: withies over and under its stakes, a plaited rim, and dark inside. */
export function wicker(b: Lay, [x, y, z]: V3, r: number, foot: number, h: number, seed = 0) {
  if (b.coarse) {
    b.add(
      new THREE.CylinderGeometry(r, foot, h, 10, 1, true).translate(x, y + h / 2, z),
      '#a07a45'
    );
    b.add(
      new THREE.CircleGeometry(r, 10).rotateX(-Math.PI / 2).translate(x, y + h * 0.8, z),
      '#4f3819'
    );
    return;
  }
  const STAKES = 16,
    ROWS = Math.max(5, Math.round(h / 0.026));
  const at: number[] = [],
    index: number[] = [],
    colour: number[] = [];
  const [light, mid, dark] = ['#c49a5c', '#a47a42', '#4f3819'].map((v) => new THREE.Color(v));
  const ring = 2 * STAKES;
  // Each withy bulges out over every other stake and goes in behind the next.
  for (let k = 0; k < ROWS; k++)
    for (const up of [0, 1])
      for (let i = 0; i < ring; i++) {
        const v = (k + up) / ROWS;
        const over = (i % 2 ? 0 : 1) * ((i / 2 + k) % 2 ? 1 : -1);
        const a = (i / ring) * Math.PI * 2;
        const out = foot + (r - foot) * v ** 0.8 + 0.005 * over;
        at.push(Math.cos(a) * out, v * h, Math.sin(a) * out);
        c.copy(dark)
          .lerp(over > 0 ? light : mid, over < 0 ? 0.62 : 1)
          .multiplyScalar((up ? 1.06 : 0.72) * (0.9 + 0.2 * chance(k * ring + i, seed)));
        colour.push(c.r, c.g, c.b);
        const [p, q] = [(2 * k + up) * ring + i, (2 * k + up) * ring + ((i + 1) % ring)];
        if (up) index.push(p - ring, p, q - ring, q - ring, p, q);
      }
  const wall = new THREE.BufferGeometry();
  wall.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  wall.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  wall.setIndex(index);
  wall.computeVertexNormals();
  painted(b, wall, placed([x, y, z], 0), (_x, _y, _z, into, i) =>
    into.setRGB(colour[i * 3], colour[i * 3 + 1], colour[i * 3 + 2])
  );
  const inner = lathe(
    [
      [r - 0.016, h],
      [foot - 0.012, 0.02],
      [0, 0.02],
    ],
    18
  );
  painted(b, inner, placed([x, y, z], 0), (_x, v, _z, into) =>
    into.copy(dark).multiplyScalar(0.45 + (0.9 * v) / h)
  );
  for (const [k, tone] of ['#b88c4e', '#93692f'].entries())
    b.add(
      new THREE.TorusGeometry(r - 0.004, 0.012, 4, 18)
        .rotateX(Math.PI / 2)
        .translate(x, y + h - 0.004 + k * 0.014, z),
      tone
    );
}

/** A sack of potatoes, open, with its neck rolled down. */
export function openSack(b: Lay, [x, y, z]: V3, r: number, h: number, seed = 0) {
  const cloth = new THREE.Color('#94794f');
  if (b.coarse) {
    b.add(
      new THREE.CylinderGeometry(r * 0.9, r * 1.02, h, 9).translate(x, y + h / 2, z),
      '#8d744c'
    );
    return;
  }
  const place = placed([x, y, z], chance(seed, 31) * 6);
  const body = lathe(
    [
      [0, 0],
      [0.86, 0],
      [1.06, 0.1],
      [1.1, 0.34],
      [1.02, 0.6],
      [0.9, 0.8],
      [0.86, 0.92],
    ].map(([u, v]) => [u * r, v * h] as const),
    18
  );
  const p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i) / h, p.getZ(i)];
    const a = Math.atan2(pz, px);
    // It hangs in folds from the roll, and sits square on the ground.
    const k = 1 + 0.045 * Math.sin(a * 7 + py * 3) * py + 0.05 * Math.cos(a * 4 + 1) * (1 - py);
    p.setXYZ(i, px * k, p.getY(i), pz * k);
  }
  body.computeVertexNormals();
  painted(b, body, place, (px, py, pz, into) => {
    const a = Math.atan2(pz, px);
    const fold = 0.5 + 0.5 * Math.sin(a * 7 + (py / h) * 3);
    into.copy(cloth).multiplyScalar(0.62 + 0.3 * Math.min(1, py / h + 0.3) + 0.14 * fold);
  });
  painted(
    b,
    new THREE.TorusGeometry(0.86 * r, 0.03, 6, 18)
      .rotateX(Math.PI / 2)
      .scale(1, 1.25, 1)
      .translate(0, 0.94 * h, 0),
    place,
    (px, _py, pz, into) =>
      into.copy(cloth).multiplyScalar(0.98 + 0.12 * Math.sin(Math.atan2(pz, px) * 9))
  );
  const skin = new THREE.Color('#cfae72');
  for (let i = 0; i < 11; i++) {
    const [a, out] = [i * 2.4, r * 0.7 * Math.sqrt((i + 0.4) / 11)];
    const g = new THREE.SphereGeometry(0.045, 6, 4)
      .scale(1.25, 0.86, 1)
      .rotateY(i * 1.9)
      .translate(Math.cos(a) * out, 0.96 * h + 0.028 * (1 - out / r), Math.sin(a) * out);
    painted(b, g, place, (_x, _y, _z, into, n) =>
      into.copy(skin).multiplyScalar(0.82 + 0.3 * chance(n, i + seed))
    );
  }
}

/** A cloth laid over a floor, hanging a little at its edges. */
export function linen(b: Lay, [x, y, z]: V3, wide: number, long: number, turn = 0) {
  const g = new THREE.PlaneGeometry(wide, long, b.coarse ? 1 : 8, b.coarse ? 1 : 8).rotateX(
    -Math.PI / 2
  );
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    p.setY(i, 0.006 * Math.sin(p.getX(i) * 31 + 1) * Math.cos(p.getZ(i) * 27));
  g.computeVertexNormals();
  b.add(g.applyMatrix4(placed([x, y, z], turn)), '#e9dfca');
}

/** Sides of a loaf. */
const round = (b: Lay, fine: number) => (b.coarse ? 8 : fine);

/** Long loaves on their ends in a tall basket, leaning every way over its rim. */
export function baguettes(b: Lay, [x, y, z]: V3, r: number, h: number) {
  wicker(b, [x, y, z], r, r * 0.76, h, 5);
  for (let i = 0; i < 8; i++) {
    const inner = i > 5;
    const a = inner ? i * 3.1 : i * 1.05 + 0.3;
    const lean = inner ? 0.06 : 0.17 + 0.1 * chance(i, 51);
    // Their feet are together on the floor of it and their tops are apart.
    const out = r * (inner ? 0.2 : 0.5);
    const up = y + 0.38 + 0.05 * chance(i, 53);
    crustLoaf(b, 'baguette', [x + Math.cos(a) * out, up, z + Math.sin(a) * out], {
      tip: -Math.PI / 2 + lean,
      turn: Math.PI / 2 - a,
      size: 1.2,
      bake: chance(i, 52),
      around: round(b, 24),
    });
  }
}

/** Round loaves in a basket, the last one on top of the others. */
export function basketOfCobs(b: Lay, [x, y, z]: V3, r: number, h: number, seed = 0) {
  wicker(b, [x, y, z], r, r * 0.78, h, seed);
  for (let i = 0; i < 4; i++) {
    const a = seed + i * 2.09;
    const [out, up] = i < 3 ? [r * 0.46, h - 0.05 + 0.012 * i] : [0.01, h + 0.035];
    const long = (i + seed) % 3 === 1;
    crustLoaf(b, long ? 'bloomer' : 'cob', [x + Math.cos(a) * out, y + up, z + Math.sin(a) * out], {
      turn: a + 1.2,
      tip: i < 3 ? 0.16 * (i % 2 ? 1 : -1) : 0,
      size: long ? 0.82 : (0.84 * r) / 0.2,
      bake: chance(i, 60 + seed),
      around: round(b, 24),
    });
  }
}

/** Somebody's shopping, put down by the bench: a hoop over a cob, a bloomer, apples and leeks. */
function shoppingLeft(b: Lay, [x, y, z]: V3) {
  const [r, h] = [0.22, 0.24];
  wicker(b, [x, y, z], r, 0.17, h, 3);
  b.add(
    new THREE.TorusGeometry(r - 0.012, 0.011, 4, b.coarse ? 6 : 14, Math.PI)
      .rotateY(0.45)
      .translate(x, y + h, z),
    '#93692f'
  );
  linen(b, [x, y + h - 0.075, z], 0.28, 0.28, 0.45);
  crustLoaf(b, 'cob', [x - 0.075, y + h - 0.06, z - 0.045], { bake: 0.4, around: round(b, 24) });
  crustLoaf(b, 'bloomer', [x + 0.03, y + h - 0.05, z + 0.1], {
    turn: 1.9,
    size: 0.86,
    bake: 0.7,
    around: round(b, 24),
  });
  for (const [k, [u, v]] of (
    [
      [0.12, 0.02],
      [0.08, -0.06],
      [0.14, -0.045],
    ] as const
  ).entries())
    fruit(b, APPLE, [x + u, y + h - 0.03, z + v], 0.036, APPLES.red[k % APPLES.red.length], k, 0.4);
  for (const [k, turn] of [0.5, 0.8].entries()) {
    const leek = (from: number, to: number, thick: number, colour: string) =>
      b.add(
        new THREE.CylinderGeometry(thick, thick * 0.8, to - from, 6)
          .translate(0, (from + to) / 2, 0)
          .rotateZ(-1.1)
          .rotateY(turn)
          .translate(x + 0.02, y + h - 0.02 + 0.03 * k, z - 0.05 - 0.05 * k),
        colour
      );
    leek(-0.12, 0.12, 0.016, '#e6e8cf');
    leek(0.12, 0.3, 0.022, '#5d8a45');
  }
}

/** Loaves side by side across a crate, and more that lie in the gaps between them. */
export function crateOfLoaves(
  b: Lay,
  [x, y, z]: V3,
  turn: number,
  size: number,
  across: number,
  seed = 0
) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (let i = 0; i < 2 * across - 1; i++) {
    const over = i >= across;
    const kind = (i + seed) % 3 ? 'bloomer' : 'cob';
    const u = (i - (over ? across + (across - 2) / 2 : (across - 1) / 2)) * 0.18;
    const v = 0.05 * (chance(i, 76 + seed) - 0.5);
    const up = over ? 0.07 : 0;
    crustLoaf(b, kind, [x + u * cos + v * sin, y + up, z - u * sin + v * cos], {
      turn: turn + (kind === 'cob' ? i * 1.3 : 0.4 * (chance(i, 75 + seed) - 0.5)),
      size,
      bake: chance(i, 70 + seed),
      around: round(b, 24),
    });
  }
}

/** What stands on the setts before a stall: a crate, and by it what is carried in from the rain. */
export function stallStock(b: Lay, loose: Lay, trade: number, x: number, z: number, yaw: number) {
  slatCrate(b, [x, 0, z], [0.58, 0.34, 0.42], yaw, trade);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const turned: Lay = {
    coarse: b.coarse,
    add: (g, colour) => b.add(g.translate(-x, 0, -z).rotateY(yaw).translate(x, 0, z), colour),
  };
  const basket = [x + 0.5 * cos, z - 0.5 * sin + 0.16] as const;
  const sack = [x - 0.5 * cos, z + 0.5 * sin - 0.14] as const;
  if (trade === 2) {
    linen(b, [x, 0.27, z], 0.53, 0.37, yaw);
    crateOfLoaves(b, [x, 0.275, z], yaw, 0.84, 3, 2);
    basketOfCobs(loose, [basket[0], 0, basket[1]], 0.21, 0.24, 3);
    return;
  }
  const kinds = [
    ['red', 'russet'],
    ['green', 'red'],
    ['red', 'red'],
    ['russet', 'green'],
  ] as const;
  apples(turned, [x, 0.258, z], 0.54, 0.38, 3, kinds[trade][0], trade * 40);
  wicker(loose, [basket[0], 0, basket[1]], 0.21, 0.165, 0.27, trade);
  if (trade === 0) pears(loose, [basket[0], 0.2, basket[1]], 0.31, 0.31, 2, 9);
  else apples(loose, [basket[0], 0.2, basket[1]], 0.31, 0.31, 2, kinds[trade][1], 90 + trade);
  openSack(loose, [sack[0], 0, sack[1]], 0.185, 0.42, trade);
}

/** Shapes given in the frame of something that stands at `x, z`, turned and scaled. */
const within = (b: Lay, x: number, z: number, yaw: number, scale = 1): Lay => ({
  coarse: b.coarse,
  add: (g, colour) => b.add(g.scale(scale, scale, scale).rotateY(yaw).translate(x, 0, z), colour),
});

/** The load of the handcart, whose boards are 57 cm up. */
function cartLoad(b: Lay, x: number, z: number, yaw: number) {
  const inCart = within(b, x, z, yaw);
  slatCrate(inCart, [-0.16, 0.572, -0.34], [0.52, 0.26, 0.42], 0, 3);
  apples(inCart, [-0.16, 0.765, -0.34], 0.48, 0.38, 2, 'red', 300);
  openSack(inCart, [0.27, 0.572, -0.36], 0.15, 0.34, 4);
  for (const [x, z, r, seed] of [
    [-0.2, 0.32, 0.2, 1],
    [0.2, 0.36, 0.17, 2],
  ] as const)
    pumpkin(inCart, [x, 0.572, z], r, seed);
}

/** A ribbed pumpkin with its dry stalk. */
export function pumpkin(b: Lay, at: V3, r: number, seed: number) {
  const g = new THREE.SphereGeometry(1, b.coarse ? 10 : 30, b.coarse ? 4 : 8);
  const p = g.getAttribute('position');
  const rib = (x: number, z: number) => Math.abs(Math.cos(Math.atan2(z, x) * 5));
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const flat = Math.hypot(x, z);
    const out = r * (0.86 + 0.14 * rib(x, z) ** 0.6);
    p.setXYZ(i, x * out, r * (0.7 + 0.7 * y - 0.2 * Math.sign(y) * (1 - flat) ** 2), z * out);
  }
  g.computeVertexNormals();
  const place = placed(at, seed * 1.7);
  const [skin, deep] = ['#d9782a', '#a94f1c'].map((v) => new THREE.Color(v));
  painted(b, g, place, (x, _y, z, into) =>
    into.copy(deep).lerp(skin, b.coarse ? 0.7 : rib(x, z) ** 0.7)
  );
  b.add(
    new THREE.CylinderGeometry(0.012, 0.022, 0.09, 6)
      .rotateZ(0.3)
      .translate(-0.01, r * 1.24, 0)
      .applyMatrix4(place),
    '#6d6b3c'
  );
}

/** The baker's three trays: tin loaves on their feet, bloomers, and cobs before the flour. */
export function breadTrays(b: Lay, floor: number) {
  const bake = (i: number) => chance(i, 81);
  linen(b, [0, floor + 0.095, -0.83], 0.86, 0.6);
  linen(b, [0, floor + 0.095, 0], 0.86, 0.6);
  let n = 0;
  for (const x of [-0.24, 0.0, 0.24])
    for (let k = 0; k < 4; k++)
      crustLoaf(b, 'tin', [x + 0.01 * (k % 2), floor + 0.1, -1.04 + k * 0.14], {
        turn: Math.PI / 2 + 0.08 * (bake(n) - 0.5),
        bake: bake(n++),
        around: round(b, 24),
      });
  for (const x of [-0.21, 0.18])
    for (let k = 0; k < 3; k++)
      crustLoaf(b, 'bloomer', [x, floor + 0.1, -0.19 + k * 0.185], {
        turn: Math.PI / 2 + 0.2 * (bake(n) - 0.5),
        bake: bake(n++),
        around: round(b, 32),
      });
  for (const [x, z] of [
    [-0.18, -0.1],
    [0.16, 0.09],
  ])
    crustLoaf(b, 'bloomer', [x, floor + 0.172, z], {
      turn: 1.35,
      bake: bake(n++),
      around: round(b, 32),
    });
  for (const [x, z, up] of [
    [-0.3, 0.68, 0],
    [-0.3, 0.92, 0],
    [-0.08, 0.61, 0],
    [-0.2, 0.8, 0.085],
  ])
    crustLoaf(b, up ? 'ringed' : 'cob', [x, floor + 0.06 + up, z], {
      turn: n,
      bake: bake(n++),
      around: round(b, 32),
    });
}

/** The greengrocer's apples, three kinds side by side, and the farm's pears. */
export function appleTray(b: Lay, floor: number, z: number) {
  (['red', 'green', 'russet'] as const).forEach((kind, i) =>
    apples(b, [-0.285 + 0.285 * i, floor + 0.095, z], 0.275, 0.56, 3, kind, 500 + 60 * i)
  );
}
export const pearTray = (b: Lay, floor: number, z: number) =>
  pears(b, [0, floor + 0.095, z], 0.82, 0.56, 3, 700);
/** Butternut squashes for the farm's middle tray. */
export const squashTray = (b: Lay, floor: number) =>
  heap(
    0.84,
    0.56,
    0.142,
    2,
    ([x, y, z], n) =>
      fruit(b, PEAR, [x, floor + 0.05 + y, z], 0.062 + 0.006 * chance(n, 7), SQUASH, n, 1.52),
    800
  );

/** The crates by the stalls, turned as they were put down; `TARPS` covers them there in the rain. */
const SITES: readonly (readonly [x: number, z: number, yaw: number])[] = [
  [5.95, 1.55, 0.22],
  [-5.85, 9.65, -0.28],
  [-5.95, 2.35, 0.18],
  [5.95, 9.65, -0.22],
];
const FLOOR = 0.9422;
/** What is in the trays of a stall, in its own frame. */
const TRAYS: Partial<Record<StallId, (b: Lay) => void>> = {
  greens: (b) => appleTray(b, FLOOR, -0.83),
  bread: (b) => breadTrays(b, FLOOR),
  harvest: (b) => {
    squashTray(b, FLOOR);
    pearTray(b, FLOOR, 0.83);
  },
};

/** All of it, in the village's frame. `loose` gets what is carried in when it rains. */
export function squareStock(b: Lay, loose: Lay) {
  SITES.forEach(([x, z, yaw], trade) => stallStock(b, loose, trade, x, z, yaw));
  cartLoad(b, 6.75, -1.55, 0.62);
  basketOfCobs(b, [7.68, 0.25, 0.29], 0.21, 0.2, 8);
  basketOfCobs(b, [8.05, 0.25, 0.19], 0.19, 0.18, 9);
  basketOfCobs(b, [6.85, 0, 0.45], 0.24, 0.24, 7);
  crateOfLoaves(b, [-7.65, 0.363, 0.05], 0.26, 0.86, 4, 1);
  baguettes(loose, [-8.32, 0, -0.05], 0.2, 0.42);
  shoppingLeft(b, [1.24, 0, 1.26]);
  for (const { id, x, z } of MARKET_STALLS) {
    const place = [x, 0, z] as const;
    TRAYS[id]?.(within(b, x, z, instanceYaw(place), instanceScale(place)));
  }
}
