/**
 * The shelves a customer stands in front of (finShops). From the street a painted wall
 * will do; from inside the door it is an arm's length away. So the baker's and the
 * grocer's have boards with bread, tins and jars on them, and a boarded dado below.
 *
 * Every lamp in the square's rooms is here too: a turned enamel shade and a pear-shaped bulb.
 */
import * as THREE from 'three';
import { chance, type HouseMesh, type V2, type V3 } from './houseMesh';
import { MARK, SHOPS_KEEP_HOURS } from './shopHours';
import { layLoaf, loafSize } from './bakedLoaves';
import { END_SQUARE } from './endSquare';
import { boardedWall, boardGrain, labelledGoods } from './grocerGoods';
import { GROCER_PRINT } from './grocerPrint';
import { chip, crustUv, type Swatch } from './squarePrint';

const flat = (name: Swatch): [number, number, number, number] => {
  const [u, v] = chip(name);
  return [u, v, u, v];
};
const WHITE = '#ffffff';
/** How dark a crust came out. A little blue is let through, or lamplight turns bread orange. */
const baked = (k: number) =>
  `#${[0.9, 0.97, 1]
    .map((c) =>
      Math.round(255 * Math.min(1, k * c))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
const profile = (points: readonly V2[]) => points.map(([x, y]) => new THREE.Vector2(x, y));

/** A bulb of one metre across the shoulder, its middle at the origin, hanging by its neck. */
const PEAR = profile([
  [0.001, -0.54],
  [0.26, -0.47],
  [0.47, -0.2],
  [0.48, 0.08],
  [0.33, 0.38],
  [0.17, 0.66],
]);
export const bulbShape = (across: number, around = 16) =>
  new THREE.LatheGeometry(PEAR, around).scale(across, across, across);

/** A shade as it is seen from below: the enamel outside, and white within. */
export function lampShade(
  m: HouseMesh,
  at: V3,
  r0: number,
  r1: number,
  high: number,
  out: V2,
  around = 16
) {
  const skirt = (grow: number) =>
    new THREE.CylinderGeometry(r0 * grow, r1 * grow, high, around, 1, true);
  m.add(skirt(1).translate(...at), '#dddddd', out);
  const within = skirt(0.97);
  const { index, attributes } = within;
  for (let i = 0; i < index!.count; i += 3) {
    const a = index!.getX(i);
    index!.setX(i, index!.getX(i + 1));
    index!.setX(i + 1, a);
  }
  for (let i = 0; i < attributes.normal.count; i++)
    attributes.normal.setXYZ(
      i,
      -attributes.normal.getX(i),
      -attributes.normal.getY(i),
      -attributes.normal.getZ(i)
    );
  m.add(within.translate(...at), '#f4f0e4', chip('white'));
}

export type Stocked = 'baker' | 'provisions';
export const hasRealShelves = (wall: string): wall is Stocked =>
  SHOPS_KEEP_HOURS && (wall === 'baker' || wall === 'provisions');

/** The tops of the four boards. The highest clears the back door's frame. */
const BOARDS = [0.74, 1.19, 1.64, 2.14] as const;
const THICK = 0.03;
const DADO = 0.62;
const LOOK = {
  baker: { wall: 'cream', board: 'wood', dado: 'dark', rail: 'wood' },
  provisions: { wall: 'bluewall', board: 'wood', dado: 'navy', rail: 'cream' },
} as const satisfies Record<Stocked, Record<string, Swatch>>;

/** One wall of the room in its own frame: x along it, y up, z out into the shop. */
interface Run {
  readonly frame: THREE.Matrix4;
  readonly long: number;
  /** The part of it with shelves, and what of that is a doorway. */
  readonly from: number;
  readonly to: number;
  readonly gap?: readonly [number, number];
  readonly deep: number;
  readonly seed: number;
  /** How far along it somebody in the lobby can see a loaf for what it is. */
  readonly near: number;
}

/** The room's back and side walls. `door` is the middle of the shop's door, and of the one behind. */
export function stockedWalls(
  m: HouseMesh,
  shop: Stocked,
  room: {
    readonly x0: number;
    readonly x1: number;
    readonly top: number;
    readonly back: number;
    readonly front: number;
    readonly door: number;
    /** How deep the lobby is that the door swings into. */
    readonly lobby: number;
  }
) {
  const { x0, x1, top, back, front, door, lobby } = room;
  const mark = m.mark;
  const long = front - back;
  const place = (x: number, z: number, turn: number) =>
    new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
  const runs: readonly Run[] = [
    {
      frame: place(x0, back, 0),
      long: x1 - x0,
      from: 0,
      to: x1 - x0,
      gap: [door - 0.52 - x0, door + 0.52 - x0],
      deep: 0.21,
      seed: 3,
      near: door + 0.9 - x0,
    },
    {
      frame: place(x0, front, Math.PI / 2),
      long,
      from: lobby + 0.08,
      to: long - 0.21,
      deep: 0.2,
      seed: 41,
      near: long,
    },
    {
      frame: place(x1, back, -Math.PI / 2),
      long,
      from: 0.21,
      to: long - 0.95,
      deep: 0.2,
      seed: 83,
      near: 0,
    },
  ];
  for (const run of runs) {
    const before = m.frame.clone();
    m.frame.multiply(run.frame);
    wall(m, shop, run, top);
    shelves(m, shop, run);
    m.frame.copy(before);
  }
  m.mark = mark;
}

/** Plaster over a boarded dado. Under every board the plaster is in its shade. */
function wall(m: HouseMesh, shop: Stocked, { long, from, to, deep }: Run, top: number) {
  const look = LOOK[shop];
  m.mark = MARK.shelf;
  const strip = (a: number, b: number, y0: number, y1: number, shade: V2, name: Swatch) =>
    m.quad([a, y0, 0], [b, y0, 0], [b, y1, 0], [a, y1, 0], WHITE, shade, flat(name));
  // ART endStreet: the grocer's plain wall, board and goods go when it is on for good
  const papered = GROCER_PRINT && shop === 'provisions';
  const plaster = (a: number, b: number, y0: number, y1: number, shade: V2) =>
    papered ? boardedWall(m, a, b, y0, y1, shade) : strip(a, b, y0, y1, shade, look.wall);
  const levels = [DADO, ...BOARDS.map((y) => y - THICK), top];
  for (let i = 1; i < levels.length; i++) {
    const last = i === levels.length - 1;
    plaster(from, to, levels[i - 1], levels[i], last ? [0.8, 0.95] : [0.95, 0.5]);
  }
  for (const [a, b] of [
    [0, from],
    [to, long],
  ])
    if (b - a > 0.01) plaster(a, b, DADO, top, [0.8, 0.92]);
  strip(0, long, 0.012, DADO, [0.7, 1], look.dado);
  const boards = Math.round(long / 0.32);
  for (let i = 1; i < boards; i++) {
    const x = (long * i) / boards;
    m.quad(
      [x - 0.006, 0.1, 0.002],
      [x + 0.006, 0.1, 0.002],
      [x + 0.006, DADO, 0.002],
      [x - 0.006, DADO, 0.002],
      WHITE,
      0.5,
      flat('shadow')
    );
  }
  m.mark = MARK.shelf;
  m.block(0, long, 0.012, 0.1, 0, 0.022, '#c8c8c8', 'klrb', flat(look.dado));
  if (from > deep)
    m.block(0, from, DADO - 0.03, DADO + 0.02, 0, 0.03, WHITE, 'klb', flat(look.rail));
}

function shelves(m: HouseMesh, shop: Stocked, run: Run) {
  const { from, to, gap, deep, seed, near } = run;
  const board = GROCER_PRINT && shop === 'provisions' ? boardGrain : flat(LOOK[shop].board);
  m.mark = MARK.shelf;
  const stretches = (y: number): readonly V2[] =>
    gap && y < 2.1
      ? [
          [from, gap[0]],
          [gap[1], to],
        ]
      : [[from, to]];
  const posts: number[] = [];
  // Uprights at the ends, beside a doorway and every metre and a bit between.
  for (const [a, b] of stretches(0)) {
    if (b - a < 0.12) continue;
    const bays = Math.max(1, Math.round((b - a) / 1.25));
    for (let i = 0; i <= bays; i++) {
      const x = a + 0.015 + ((b - a - 0.03) * i) / bays;
      posts.push(x);
      m.block(
        x - 0.014,
        x + 0.014,
        DADO,
        2.3,
        0,
        deep - 0.02,
        '#c4c4c4',
        'kb',
        flat(LOOK[shop].board)
      );
    }
  }
  for (const [row, y] of BOARDS.entries())
    for (const [i, [a, b]] of stretches(y).entries()) {
      if (b - a < 0.12) continue;
      m.block(a, b, y - THICK, y, 0, deep, '#e4e4e4', 'klr', board);
      // Nobody sees the lowest board of the far wall, for the counter stands before it.
      if (!near && !row) continue;
      // Each bay is filled by itself, for nothing stands through an upright.
      const ends = [a, ...posts.filter((x) => x > a + 0.05 && x < b - 0.05), b];
      for (let k = 1; k < ends.length; k++)
        stock(
          m,
          shop,
          ends[k - 1] + 0.025,
          ends[k] - 0.025,
          y,
          deep,
          row + k,
          seed + row * 17 + i * 7 + k * 5,
          ends[k - 1] < near
        );
    }
}

/** A run of one kind, a gap, and a run of the next, as a shopkeeper fills a board. */
function stock(
  m: HouseMesh,
  shop: Stocked,
  from: number,
  to: number,
  y: number,
  deep: number,
  row: number,
  seed: number,
  /** An arm's length from the door, or across the counter. */
  fine: boolean
) {
  let x = from;
  for (let k = 0; x < to; k++) {
    const pick = chance(k, seed);
    const count = 2 + Math.floor(chance(k, seed + 1) * 4);
    for (let i = 0; i < count; i++) {
      const t = (n: number) => chance(k * 11 + i, seed + n);
      const wide =
        shop === 'baker'
          ? bread(m, (row + k) % 3, x, y, deep, to, t, fine)
          : grocery(m, pick, x, y, deep, to, t, i, fine);
      if (!wide) return;
      x += wide;
    }
    x += 0.03 + 0.09 * chance(k, seed + 2);
  }
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Half the length, height and half the depth of a cob, a tin loaf and a bloomer. */
const BREADS = [
  [0.104, 0.096, 0.09],
  [0.056, 0.13, 0.088],
  [0.15, 0.092, 0.075],
] as const;
/** endSquare: how large the loaves of `bakedLoaves.ts` lie on these boards. */
const LOAF = 0.94;

/** One loaf on its flat base: a dark side, a paler crown, and the split along the top. */
function bread(
  m: HouseMesh,
  kind: number,
  x: number,
  y: number,
  deep: number,
  to: number,
  t: (n: number) => number,
  fine: boolean
): number {
  const [w, h, d] = BREADS[kind];
  const size = 0.92 + 0.14 * t(3);
  const step = 2 * w * size + 0.012 + 0.02 * t(4);
  if (x + step > to + 0.02) return 0;
  if (t(5) < 0.09) return step;
  const before = m.frame.clone();
  const turn = 0.34 * (t(7) - 0.5);
  const which = (['cob', 'tin', 'bloomer'] as const)[kind];
  let off = deep / 2 + 0.006 + 0.012 * (t(6) - 0.5);
  let fit = 1;
  if (END_SQUARE) {
    // The loaves are about as deep as the board: a finger over its edge, never into the wall.
    const [across, , along] = loafSize(which);
    const [back, side] = kind === 2 ? [across, along] : [along, across];
    let reach =
      kind === 0 ? back : 1.08 * (back * Math.cos(turn) + side * Math.abs(Math.sin(turn)));
    reach *= LOAF * size;
    fit = Math.min(1, (deep / 2 + 0.002) / reach);
    reach *= fit;
    off = THREE.MathUtils.clamp(off, reach + 0.003, deep + 0.007 - reach);
  }
  m.frame.multiply(
    _m.compose(
      _p.set(x + step / 2, y, off),
      _q.setFromEuler(_e.set(0, turn, 0)),
      _s.setScalar(size * fit)
    )
  );
  const bake = t(8);
  if (END_SQUARE) {
    // A bloomer lies along its board, a tin loaf shows its end.
    const place = kind === 2 ? new THREE.Matrix4().makeRotationY(Math.PI / 2) : null;
    layLoaf(m, which, place, LOAF, bake, fine ? 12 : 8, crustUv(which));
    m.frame.copy(before);
    return step;
  }
  // ART endSquare: the rest goes when it is on for good.
  const side = baked(0.96 - 0.3 * bake),
    crown = baked(1 - 0.22 * bake);
  const tin = kind === 1;
  const lift = tin ? 0.07 : h * 0.1;
  const rise = h - lift;
  if (tin) m.block(-w + 0.006, w - 0.006, 0, lift + 0.01, -d, d, side, 'kbt', flat('loaf'));
  const reach = tin ? 1 : 1.7;
  for (const [a, b, name, shade, rows] of [
    [0, 0.9, 'crust', crown, 2],
    [0.9, reach === 1 ? Math.PI / 2 : reach, 'loaf', side, 1],
  ] as const)
    m.add(
      new THREE.SphereGeometry(1, fine ? 8 : 6, fine ? rows : 1, 0, Math.PI * 2, a, b - a)
        .scale(w, rise, d)
        .translate(0, lift, 0),
      shade,
      chip(name)
    );
  // The split lies on the crust and follows it: along a loaf, or across a bloomer three times.
  const cut = (cx: number, long: number, wide: number, slant: number) => {
    const slash = new THREE.PlaneGeometry(wide, long, 1, fine ? 3 : 2)
      .rotateX(-Math.PI / 2)
      .rotateY(slant);
    const at = slash.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const [X, Z] = [at.getX(i) + cx, at.getZ(i)];
      const under = Math.max(0, 1 - (X / w) ** 2 - (Z / d) ** 2);
      at.setXYZ(i, X, lift + rise * Math.sqrt(under) + 0.0035, Z);
    }
    m.add(slash, '#f4f4f4', chip('flour'));
  };
  if (kind === 2) for (const k of [-1, 0, 1]) cut(k * 0.07, 0.1, 0.02, 0.5);
  else if (tin || !fine) cut(0, 0.14, 0.022, 0);
  else {
    cut(0, 0.15, 0.022, 0.75);
    cut(0, 0.15, 0.022, 0.75 + Math.PI / 2);
  }
  m.frame.copy(before);
  return step;
}

/** A tin, a packet or a jar: half its width, its height, what it is and what is on it. */
const GROCERIES: readonly {
  readonly shape: 'tin' | 'packet' | 'jar';
  readonly r: number;
  readonly h: number;
  readonly body: Swatch;
  readonly label: Swatch;
  readonly stack?: boolean;
}[] = [
  { shape: 'tin', r: 0.056, h: 0.14, body: 'red', label: 'cream', stack: true },
  { shape: 'packet', r: 0.062, h: 0.2, body: 'paper', label: 'navy' },
  { shape: 'jar', r: 0.048, h: 0.15, body: 'plum', label: 'cream' },
  { shape: 'tin', r: 0.075, h: 0.22, body: 'parsley', label: 'ochre' },
  { shape: 'packet', r: 0.05, h: 0.15, body: 'navy', label: 'cream', stack: true },
  { shape: 'jar', r: 0.052, h: 0.17, body: 'ochre', label: 'paper' },
  { shape: 'tin', r: 0.052, h: 0.11, body: 'teal', label: 'cream', stack: true },
  { shape: 'packet', r: 0.07, h: 0.23, body: 'ochre', label: 'red' },
  { shape: 'jar', r: 0.045, h: 0.13, body: 'red', label: 'white' },
  { shape: 'tin', r: 0.06, h: 0.17, body: 'cream', label: 'navy' },
];

function grocery(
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
  if (GROCER_PRINT) return labelledGoods(m, pick, x, y, deep, to, t, i, fine);
  const { shape, r, h, body, label, stack } = GROCERIES[Math.floor(pick * GROCERIES.length)];
  const step = 2 * r + 0.008 + 0.012 * t(4);
  if (x + step > to + 0.01) return 0;
  // Somebody has had one from the front.
  if (i > 1 && t(5) < 0.12) return step;
  const high = stack && t(6) < 0.4 ? 2 : 1;
  for (let k = 0; k < high; k++) {
    const before = m.frame.clone();
    m.frame.multiply(
      _m
        .makeRotationY(0.22 * (t(7 + k) - 0.5))
        .setPosition(
          x + step / 2 + 0.006 * (t(9) - 0.5) * k,
          y + k * h,
          Math.max(r + 0.006, deep - r - 0.035)
        )
    );
    const front = -Math.PI * 0.62,
      sweep = Math.PI * 1.24;
    /** A ring of the front of it, which is all there is to see against a wall. */
    const ring = (a: number, b: number, y0: number, y1: number, name: Swatch, shade = WHITE) =>
      m.add(
        new THREE.CylinderGeometry(b, a, y1 - y0, fine ? 6 : 4, 1, true, front, sweep).translate(
          0,
          (y0 + y1) / 2,
          0
        ),
        shade,
        chip(name)
      );
    const lid = (R: number, Y: number, name: Swatch, shade = WHITE) =>
      m.add(
        new THREE.CircleGeometry(R, fine ? 9 : 5).rotateX(-Math.PI / 2).translate(0, Y, 0),
        shade,
        chip(name)
      );
    if (shape === 'tin') {
      ring(r, r, 0, h * 0.2, body, '#d0d0d0');
      ring(r * 1.012, r * 1.012, h * 0.2, h * 0.68, label);
      ring(r, r, h * 0.68, h, body);
      lid(r * 1.03, h, 'steel');
    } else if (shape === 'jar') {
      ring(r * 0.97, r * 1.01, 0, h * 0.5, label);
      ring(r, r * 0.86, h * 0.5, h * 0.8, body);
      // A cloth over the lid, tied under it.
      ring(r * 1.02, r * 0.92, h * 0.76, h, i % 2 ? 'linen' : 'white');
      lid(r * 0.92, h, i % 2 ? 'linen' : 'white');
    } else {
      m.block(-r, r, 0, h, -r * 0.62, r * 0.62, WHITE, 'kb', flat(body));
      m.block(
        -r * 0.78,
        r * 0.78,
        h * 0.24,
        h * 0.7,
        r * 0.62,
        r * 0.62 + 0.0025,
        WHITE,
        'kblrt',
        flat(label)
      );
      m.block(
        -r * 0.5,
        r * 0.5,
        h * 0.42,
        h * 0.52,
        r * 0.62,
        r * 0.62 + 0.004,
        WHITE,
        'kblrt',
        flat(label === 'navy' ? 'cream' : 'dark')
      );
    }
    m.frame.copy(before);
  }
  return step;
}
