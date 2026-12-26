import * as THREE from 'three';
import { planting } from './foliage';
import { BRICK, chance, type HouseMesh, type V2, type V3 } from './houseMesh';
import { downpipe, IRON, STONE, type Finishes, type Masonry } from './squareJoinery';
import { SHOPS_KEEP_HOURS } from './shopHours';
import { paneUv } from './squarePrint';
import { coursedSlope } from './tiledRoof';
import { getMillSackGeometry } from '../../../utils/millSack';
import { sackAtRest } from '../sackPoses';
import { hangWashing } from './washingDay';

/**
 * What yards are made of, for the square and for the Meadow row: walls and piers, gates,
 * back doors, lean-tos, and what trades keep out at the back.
 */

/** Below the ground line, so no foot shows daylight under it. */
export const FOOT = -0.12;
/** Garden brick, older and softer than any house's. */
export const GARDEN_BRICK = BRICK.garden;
export const COPE = ['#cdc1a4', '#c3b796', '#d6cbb1', '#bfb394'] as const;
const SLATE = ['#46525d', '#3c4750', '#525e68', '#4a5160'] as const;
const TIMBER = ['#9a7148', '#8a6139', '#a87f54'] as const;

export const facing = (yaw: number, x: number, z: number) =>
  new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);

export const ball = (m: HouseMesh, x: number, y: number, z: number, r: number, c = STONE) =>
  m.add(new THREE.SphereGeometry(r, 10, 7).translate(x, y, z), c);

/** Four sloping faces to a point. */
export function pyramid(
  m: HouseMesh,
  x: number,
  z: number,
  half: number,
  y0: number,
  y1: number,
  c: string
) {
  const top: V3 = [x, y1, z];
  const at: V3[] = [
    [x - half, y0, z + half],
    [x + half, y0, z + half],
    [x + half, y0, z - half],
    [x - half, y0, z - half],
  ];
  at.forEach((a, i) => m.quad(a, at[(i + 1) % 4], top, top, c));
}

/** A square brick pier with a stone foot and cap, and a ball on it if it has the height. */
export function pier(
  s: Finishes,
  x: number,
  z: number,
  half: number,
  height: number,
  o: { readonly ball?: number; readonly brick?: string } = {}
) {
  const m = s.trim;
  s.brick.block(x - half, x + half, 0.3, height, z - half, z + half, o.brick ?? GARDEN_BRICK, 'bt');
  m.block(
    x - half - 0.035,
    x + half + 0.035,
    FOOT,
    0.3,
    z - half - 0.035,
    z + half + 0.035,
    '#a89f8a',
    'b'
  );
  const [a, b] = [half + 0.035, half + 0.085];
  m.block(x - a, x + a, height - 0.02, height + 0.05, z - a, z + a, COPE[1], 't');
  m.block(x - b, x + b, height + 0.05, height + 0.13, z - b, z + b, STONE);
  pyramid(m, x, z, b - 0.02, height + 0.13, height + (o.ball ? 0.2 : 0.3), STONE);
  if (!o.ball) return;
  m.add(
    new THREE.CylinderGeometry(o.ball * 0.42, o.ball * 0.72, 0.09, 9, 1, true).translate(
      x,
      height + 0.215,
      z
    ),
    STONE
  );
  ball(m, x, height + 0.24 + o.ball * 0.93, z, o.ball);
}

/** A straight wall along x or z with weathered coping stones, each its own length and tone. */
export function run(
  s: Finishes,
  axis: 'x' | 'z',
  line: number,
  from: number,
  to: number,
  height: number,
  half: number,
  o: {
    readonly brick?: string;
    readonly flat?: boolean;
    readonly seed?: number;
    /** Which ends stand against something: 'l' and 'r' along x, 'k' and 'f' along z. */
    readonly hidden?: string;
  } = {}
) {
  const { brick = GARDEN_BRICK, flat = false, seed = 1 } = o;
  const ends = o.hidden ?? (axis === 'z' ? 'kf' : 'lr');
  const lay = (
    m: HouseMesh,
    a: number,
    b: number,
    y0: number,
    y1: number,
    d: number,
    colour: string,
    hidden: string
  ) =>
    axis === 'z'
      ? m.block(line - d, line + d, y0, y1, a, b, colour, hidden)
      : m.block(a, b, y0, y1, line - d, line + d, colour, hidden);
  lay(s.brick, from, to, 0.22, height, half, brick, `bt${ends}`);
  // Two courses stand out at the foot.
  lay(s.brick, from, to, FOOT, 0.22, half + 0.045, brick, `b${ends}`);
  const [ends0, ends1] = axis === 'z' ? ['k', 'f'] : ['l', 'r'];
  const count = Math.max(1, Math.round((to - from) / (flat ? 0.95 : 0.62)));
  const w = half + 0.065;
  for (let i = 0; i < count; i++) {
    const wander = (k: number) =>
      k === 0 || k === count ? 0 : 0.07 * (chance(k, seed) - 0.5) * (flat ? 0 : 1);
    const a = from + ((to - from) * i) / count + wander(i) + 0.004,
      b = from + ((to - from) * (i + 1)) / count + wander(i + 1) - 0.004;
    const tone = COPE[Math.floor(chance(i, seed + 3) * COPE.length)];
    if (flat) {
      // The joints between two stones are too fine to look into.
      const shut = `${i ? ends0 : ''}${i < count - 1 ? ends1 : ''}`;
      lay(s.trim, a, b, height, height + 0.07, w, tone, shut);
      continue;
    }
    // Half-round to the eye: an upright edge, two slopes a side and a ridge.
    const profile: V2[] = [
      [-w, height],
      [-w, height + 0.06],
      [-w * 0.55, height + 0.135],
      [0, height + 0.16],
      [w * 0.55, height + 0.135],
      [w, height + 0.06],
      [w, height],
    ];
    const at = (t: number, [d, y]: V2): V3 => (axis === 'z' ? [line + d, y, t] : [t, y, line - d]);
    for (let k = 0; k < profile.length - 1; k++)
      s.trim.quad(
        at(b, profile[k]),
        at(b, profile[k + 1]),
        at(a, profile[k + 1]),
        at(a, profile[k]),
        tone
      );
    s.trim.quad(
      at(a, profile[0]),
      at(a, profile[6]),
      at(b, profile[6]),
      at(b, profile[0]),
      tone,
      0.7
    );
  }
}

/** The gate of a yard, boarded and ledged, shut on its latch, seen from both sides. */
export function yardGate(s: Finishes, w: number, height: number, paint: string) {
  const m = s.trim;
  const boards = 7;
  for (const [z, turn] of [
    [0.028, 1],
    [-0.028, -1],
  ] as const)
    for (let i = 0; i < boards; i++) {
      const [a, b] = [(-w / 2 + (w * i) / boards) * turn, (-w / 2 + (w * (i + 1)) / boards) * turn];
      const tone = 0.86 + 0.22 * chance(i, 71);
      m.quad(
        [a + 0.005 * turn, 0.05, z],
        [b - 0.005 * turn, 0.05, z],
        [b - 0.005 * turn, height, z],
        [a + 0.005 * turn, height, z],
        paint,
        tone
      );
    }
  m.block(-w / 2, w / 2, 0.05, height, -0.024, 0.024, '#22302a', 'fk');
  for (const y of [0.24, height - 0.24]) {
    m.block(-w / 2 + 0.04, w / 2 - 0.04, y - 0.05, y + 0.05, -0.055, -0.028, paint, 'f');
    m.block(-w / 2, w / 2 - 0.3, y - 0.02, y + 0.02, 0.028, 0.04, IRON, 'k');
  }
  m.block(w / 2 - 0.13, w / 2 - 0.07, height * 0.55, height * 0.55 + 0.14, 0.028, 0.06, IRON, 'k');
}

/** A pear tree trained flat on a wall that faces west: a stem, and four pairs of arms. */
export function espalier(m: HouseMesh, wall: number, z: number) {
  const X = wall - 0.06;
  m.bar([X, 0, z], [X, 1.62, z + 0.02], 0.055, '#5b4632');
  const arms = [0.45, 0.82, 1.19, 1.56];
  const reach = [1.36, 1.28, 1.12, 0.9];
  arms.forEach((y, i) => {
    for (const side of [-1, 1])
      m.bar([X, y - 0.1, z], [X, y, z + side * reach[i]], 0.028, '#5b4632');
  });
  planting(
    m,
    {
      leaves: 190,
      blooms: 26,
      colours: ['#c9b24a', '#b8a83e', '#d4bd62'],
      seed: 37,
      bloom: 0.085,
      sheds: true,
    },
    (u, v) => {
      const i = Math.floor(v * 4) % 4;
      const along = (u - 0.5) * 2;
      return [
        [
          X - 0.03,
          arms[i] - 0.1 * (1 - Math.abs(along)) + 0.09 * Math.sin(u * 91),
          z + along * reach[i],
        ],
        [-1, 0.35, 0.2 * Math.sin(u * 60)],
      ];
    }
  );
}

/**
 * A back door: ledged boards with a small light, a flagstone step and a boot
 * scraper's worth of frame. Returns the hole the wall leaves for it. It stands shut.
 */
export function backDoor(house: Finishes, wall: Masonry, x: number, paint: string): V2[] {
  const [w, h] = [0.94, 2.06];
  const [x0, x1] = [x - w / 2, x + w / 2];
  const hole: V2[] = [
    [x0, FOOT + 0.02],
    [x1, FOOT + 0.02],
    [x1, h],
    [x0, h],
  ];
  const m = house.trim;
  const back = -0.14;
  house[wall.layer].reveal(hole, 0, back, wall.colour);
  for (const [a, b] of [
    [x0, x0 + 0.075],
    [x1 - 0.075, x1],
  ])
    m.block(a, b, 0, h, back, -0.05, '#e6dcc6', 'btk');
  m.block(x0, x1, h - 0.075, h, back, -0.05, '#e6dcc6', 'lrtk');
  const [a, b] = [x0 + 0.075, x1 - 0.075];
  const boards = 5;
  for (let i = 0; i < boards; i++) {
    const [p, q] = [a + ((b - a) * i) / boards, a + ((b - a) * (i + 1)) / boards];
    m.quad(
      [p + 0.005, 0.02, -0.095],
      [q - 0.005, 0.02, -0.095],
      [q - 0.005, h - 0.075, -0.095],
      [p + 0.005, h - 0.075, -0.095],
      paint,
      0.88 + 0.2 * chance(i, x)
    );
  }
  m.quad([a, 0.02, -0.1], [b, 0.02, -0.1], [b, h - 0.075, -0.1], [a, h - 0.075, -0.1], paint, 0.35);
  // Four panes at the height of a face.
  const [g0, g1] = [a + 0.13, b - 0.13];
  m.block(g0 - 0.04, g1 + 0.04, 1.36, 1.86, -0.095, -0.075, paint, 'k');
  house.print.quad(
    [g0, 1.4, -0.073],
    [g1, 1.4, -0.073],
    [g1, 1.82, -0.073],
    [g0, 1.82, -0.073],
    '#ffffff',
    1,
    paneUv('blind')
  );
  m.block(x - 0.012, x + 0.012, 1.4, 1.82, -0.075, -0.06, paint, 'btk');
  m.block(g0, g1, 1.6, 1.624, -0.075, -0.06, paint, 'lrk');
  for (const y of [0.32, 1.16]) m.block(a, b - 0.2, y - 0.02, y + 0.02, -0.095, -0.08, IRON, 'k');
  m.block(b - 0.12, b - 0.07, 0.98, 1.1, -0.095, -0.05, '#c8a24e', 'k');
  // A plain stone over it, a worn step under it.
  m.block(x0 - 0.12, x1 + 0.12, h, h + 0.2, 0, 0.03, STONE, 'k');
  m.block(x0 - 0.1, x1 + 0.1, -0.02, 0.05, -0.1, 0.36, '#b2a78f', 'bk');
  return hole;
}

/** The waste pipe from a sink or a bathroom: down the wall, with its branch and a vent. */
export function soilPipe(house: Finishes, x: number, branchTo: number, y: number, top: number) {
  downpipe(house, x, top, 0.08);
  const out = branchTo + Math.sign(x - branchTo) * 0.07;
  house.trim.bar([branchTo, y + 0.12, -0.02], [out, y + 0.1, 0.08], 0.06, IRON);
  house.trim.bar([out, y + 0.11, 0.08], [x, y - 0.06, 0.08], 0.06, IRON);
}

/** A crate of slats, open at the top. */
export function crate(
  m: HouseMesh,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  k: number
) {
  const c = TIMBER[k % 3];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [y + (i * h) / 3 + 0.008, y + ((i + 1) * h) / 3 - 0.008];
    m.block(x - w / 2, x + w / 2, a, b, z - d / 2, z + d / 2, c, 'bt');
  }
  m.quad(
    [x - w / 2, y + h * 0.7, z + d / 2],
    [x + w / 2, y + h * 0.7, z + d / 2],
    [x + w / 2, y + h * 0.7, z - d / 2],
    [x - w / 2, y + h * 0.7, z - d / 2],
    '#4e3a28'
  );
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    m.block(
      x + (i * w) / 2 - 0.022,
      x + (i * w) / 2 + 0.022,
      y,
      y + h + 0.01,
      z + (j * d) / 2 - 0.022,
      z + (j * d) / 2 + 0.022,
      TIMBER[(k + 1) % 3],
      `b${i < 0 ? 'r' : 'l'}${j < 0 ? 'f' : 'k'}`
    );
}

/** A line of washing between two hooks: cloths that hang from pegs, each a little askew. */
export function washing(m: HouseMesh, a: V3, b: V3, cloths: readonly string[]) {
  if (SHOPS_KEEP_HOURS) return hangWashing(m, a, b, cloths);
  // ART finShops: the rest goes when finShops is on for good (five hard folds, a straight hem).
  const at = (t: number): V3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - 0.26 * Math.sin(Math.PI * t),
    a[2] + (b[2] - a[2]) * t,
  ];
  for (let i = 0; i < 8; i++) m.bar(at(i / 8), at((i + 1) / 8), 0.012, '#d8d0bd');
  const n = cloths.length;
  cloths.forEach((colour, i) => {
    const [t0, t1] = [(i + 0.16) / n, (i + 0.86) / n];
    const long = 0.5 + 0.34 * chance(i, 12);
    const folds = 5;
    for (let k = 0; k < folds; k++) {
      const [p, q] = [t0 + ((t1 - t0) * k) / folds, t0 + ((t1 - t0) * (k + 1)) / folds];
      const sway = (t: number, low: boolean): V3 => {
        const [x, y, z] = at(t);
        const f = (low ? 0.055 : 0.012) * Math.sin(t * 90 + i);
        // The line runs along z or along x: the cloth folds across it.
        const along = Math.abs(b[2] - a[2]) > Math.abs(b[0] - a[0]);
        return [x + (along ? f : 0), y - (low ? long : 0), z + (along ? 0 : f)];
      };
      const [A, B, C, D] = [sway(p, true), sway(q, true), sway(q, false), sway(p, false)];
      const shade = 0.88 + 0.16 * (k % 2);
      m.quad(A, B, C, D, colour, shade);
      m.quad(B, A, D, C, colour, shade * 0.96);
    }
  });
}

/**
 * Cut logs, stacked with their sawn ends to `out` along z. The dark between them is one
 * block, and only the uppermost row shows its bark, so only that row has any.
 */
export function logs(m: HouseMesh, x0: number, x1: number, z: number, rows: number, out: 1 | -1) {
  const r = 0.075;
  const face = z + out * 0.13;
  for (let row = 0; row < rows; row++) {
    const count = Math.floor((x1 - x0) / (2 * r)) - (row % 2);
    for (let i = 0; i < count; i++) {
      const x = x0 + r * (1 + (row % 2)) + i * 2 * r;
      const y = r + row * r * 1.76;
      const tone = ['#b98d5d', '#c89c6b', '#a87c4f'][Math.floor(3 * chance(i + row * 9, 3))];
      m.add(
        new THREE.CircleGeometry(r * 0.96, 7)
          .rotateZ(chance(i, row))
          .rotateY(out > 0 ? 0 : Math.PI)
          .translate(x, y, face - 0.03 * out * chance(i, row + 20)),
        tone
      );
      if (row === rows - 1)
        m.add(
          new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.23, 7, 1, true)
            .rotateX(Math.PI / 2)
            .translate(x, y, z - out * 0.015),
          '#6b4f36'
        );
    }
  }
  const [near, far] = [face - 0.032 * out, z - 0.13 * out];
  m.block(
    x0 + r * 0.6,
    x1 - r * 0.6,
    0,
    r + (rows - 1) * r * 1.76,
    Math.min(near, far),
    Math.max(near, far),
    '#4a3625',
    'b'
  );
}

export function sack(m: HouseMesh, x: number, z: number, turn: number, colour = '#d9c9a2') {
  if (SHOPS_KEEP_HOURS) {
    // The mill's own shape, plain: three to a heap, each leaning a little on the wall.
    m.add(
      getMillSackGeometry('strong')
        .clone()
        .applyMatrix4(
          sackAtRest({ x, z, yaw: turn, lean: 0.07 + 0.05 * chance(x, 8), on: 0.012 }, 0.6)
        ),
      '#cfc3a6'
    );
    return;
  }
  // ART finShops: the rest goes when finShops is on for good (a skittle).
  const line: [number, number][] = [
    [0.13, 0],
    [0.19, 0.07],
    [0.2, 0.28],
    [0.17, 0.46],
    [0.06, 0.55],
    [0.08, 0.62],
  ];
  m.add(
    new THREE.LatheGeometry(
      line.map(([r, y]) => new THREE.Vector2(r, y)),
      9
    )
      .scale(1, 1, 0.78)
      .rotateY(turn)
      .translate(x, 0.01, z),
    colour
  );
}

/**
 * A brick lean-to with one slope of slate, in a frame that looks out of its front: the
 * front wall is z 0, and its back, `depth` behind, stands against something taller.
 */
export function leanTo(
  s: Finishes,
  o: {
    readonly width: number;
    readonly depth: number;
    readonly low: number;
    readonly high: number;
    /** The door: its middle, its width and its height. */
    readonly door: readonly [number, number, number];
    readonly brick: string;
    readonly paint: string;
    readonly seed?: number;
  }
) {
  const { width, depth: d, low, high, brick, paint } = o;
  const m = s.trim;
  const half = width / 2;
  const [middle, w, h] = o.door;
  const [p0, p1] = [middle - w / 2, middle + w / 2];
  const door: V2[] = [
    [p0, FOOT + 0.02],
    [p1, FOOT + 0.02],
    [p1, h],
    [p0, h],
  ];
  s.brick.wall(
    [
      [-half, FOOT],
      [half, FOOT],
      [half, low],
      [-half, low],
    ],
    [door],
    0,
    brick
  );
  s.brick.reveal(door, 0, -0.1, brick);
  for (const side of [-1, 1]) {
    const X = side * half;
    const at: V3[] = [
      [X, FOOT, 0],
      [X, FOOT, -d],
      [X, high, -d],
      [X, low, 0],
    ];
    if (side > 0) s.brick.quad(at[0], at[1], at[2], at[3], brick);
    else s.brick.quad(at[1], at[0], at[3], at[2], brick);
  }
  s.brick.quad([half, FOOT, -d], [-half, FOOT, -d], [-half, high, -d], [half, high, -d], brick);
  const boards = Math.round(w / 0.17);
  for (let i = 0; i < boards; i++) {
    const [p, q] = [p0 + (i * w) / boards, p0 + ((i + 1) * w) / boards];
    m.quad(
      [p + 0.005, 0, -0.06],
      [q - 0.005, 0, -0.06],
      [q - 0.005, h, -0.06],
      [p + 0.005, h, -0.06],
      paint,
      0.86 + 0.2 * chance(i, 31)
    );
  }
  for (const y of [0.3, h - 0.3])
    m.block(p0 + 0.02, p1 - 0.16, y - 0.018, y + 0.018, -0.06, -0.045, IRON, 'k');
  m.block(p1 - 0.12, p1 - 0.07, h * 0.52, h * 0.52 + 0.12, -0.06, -0.02, IRON, 'k');
  m.block(p0 - 0.1, p1 + 0.1, h, h + 0.12, 0, 0.025, STONE, 'k');
  m.block(p0 - 0.05, p1 + 0.05, -0.02, 0.03, -0.06, 0.2, '#b2a78f', 'bk');
  const run = Math.hypot(d + 0.1, high - low);
  coursedSlope(m, {
    foot: [-half - 0.06, low - 0.01, 0.1],
    along: [1, 0, 0],
    up: [0, (high - low) / run, -(d + 0.1) / run],
    length: width + 0.12,
    slope: run + 0.02,
    tile: 0.28,
    course: 0.22,
    colours: SLATE,
    seed: o.seed ?? width * 10,
  });
  m.block(-half - 0.06, half + 0.06, high, high + 0.07, -d - 0.04, -d + 0.08, STONE, 'b');
}
