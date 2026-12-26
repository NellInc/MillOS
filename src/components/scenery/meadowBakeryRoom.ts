/**
 * The Meadow bakery's room (art entry F7): green tile to elbow height and cream plaster above it,
 * plaster between the beams, a chequered floor, a brick oven with its fire in, a bench with two
 * small tables, and boards round the shop window. It all joins the counter's one mesh and is lit
 * by the same vertex lamps, so it costs no draw and no light.
 */
import * as THREE from 'three';
import {
  BAKERY_BENCH,
  BAKERY_OPENING,
  BAKERY_OVEN,
  BAKERY_ROOM,
  BAKERY_SACKS,
  BAKERY_TABLE,
  BAKERY_TABLES,
} from '../../constants/meadowBakery';
import { BAKERY, MEADOW_ROW } from '../../constants/meadowWay';
import { DOORS_OPEN, LOAF_PASSAGE } from '../../simulation/doorways';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { chance } from '../village/square/houseMesh';
import { END_SQUARE } from '../village/square/endSquare';
import { bread } from './breadShapes';
import { Faces, pendant, type Lamp, type V3 } from './shopLight';

const { rear, front, doorWall, ovenWall, ceiling } = BAKERY_ROOM;
const oven = BAKERY_OVEN;
const plaster = '#efe3ca',
  enamel = '#19534c',
  oak = '#b6713e',
  walnut = '#623720',
  brass = '#e7ad53',
  iron = '#2b2f30',
  marble = '#e9e4d8';

const TABLE_LAMP: V3 = [(BAKERY_TABLES[0] + BAKERY_TABLES[1]) / 2, 2.12, BAKERY_TABLE.z - 0.05];
const DOOR_LAMP: V3 = [-6.3, 2.2, 150.35];
/** What lights the room besides the counter's three: two more pendants, and the fire. */
export const ROOM_LAMPS: readonly Lamp[] = [
  { at: TABLE_LAMP, power: 0.95, bulb: 0.16 },
  { at: DOOR_LAMP, power: 0.95, bulb: 0.16 },
  { at: [oven.middle, 1.12, oven.face - 0.12], power: 0.32 },
];

/** The light of what stands in the oven's mouth: brightest at the back, where the fire is. */
export function ovenGlow(light: number, [x, y, z]: V3) {
  const inside =
    Math.abs(x - oven.middle) < oven.half + 0.02 &&
    z > oven.face + 0.03 &&
    z < ovenWall - 0.02 &&
    y > 0.9 &&
    y < oven.crown + 0.03;
  if (inside) return 0.34 + 0.66 * Math.min(1, (z - oven.face) / 0.5);
  // The three slots of the fire door under it.
  if (
    Math.abs(x - oven.middle) < 0.17 &&
    y > 0.36 &&
    y < 0.6 &&
    z < oven.face - 0.034 &&
    z > oven.face - 0.04
  )
    return 0.9;
  return light;
}

type Rect = readonly [u0: number, u1: number, y0: number, y1: number];
/** What is left of a rectangle when some openings are cut from it. */
function without(r: Rect, holes: readonly Rect[]): Rect[] {
  let left: Rect[] = [r];
  for (const [a, b, c, d] of holes)
    left = left.flatMap(([u0, u1, y0, y1]): Rect[] => {
      if (u1 <= a || u0 >= b || y1 <= c || y0 >= d) return [[u0, u1, y0, y1]];
      const [m, n] = [Math.max(u0, a), Math.min(u1, b)];
      const pieces: Rect[] = [];
      if (u0 < a) pieces.push([u0, a, y0, y1]);
      if (u1 > b) pieces.push([b, u1, y0, y1]);
      if (y0 < c) pieces.push([m, n, y0, c]);
      if (y1 > d) pieces.push([m, n, d, y1]);
      return pieces;
    });
  return left;
}

/** Slow, uneven tone, as a brush leaves it. */
const washed = ([x, y, z]: V3) =>
  0.965 +
  0.022 * Math.sin(x * 2.3 + y * 3.1 + z * 1.7) +
  0.018 * Math.sin(x * 5.1 - y * 4.3 - z * 3.7);

const DADO = 1.1;
/** One wall seen from the room: `at` turns metres along it and up into a place. */
function wall(
  f: Faces,
  long: number,
  holes: readonly Rect[],
  at: (u: number, y: number, out: number) => V3
) {
  const piece = (
    [u0, u1, y0, y1]: Rect,
    out: number,
    colour: string,
    gain: number | ((p: V3) => number)
  ) => f.quad(at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out), colour, gain);
  const [w, h] = [0.2, 0.1];
  for (const r of without([0, long, 0.1, DADO], holes)) piece(r, 0.004, '#1d3b33', 1);
  for (let row = 0; row * h + 0.1 < DADO - 0.01; row++)
    for (let k = -1; k * w < long; k++) {
      const u0 = (k + (row % 2) / 2) * w;
      const tile: Rect = [
        Math.max(0, u0) + 0.002,
        Math.min(long, u0 + w) - 0.002,
        0.1 + row * h + 0.002,
        0.1 + (row + 1) * h - 0.002,
      ];
      if (tile[1] - tile[0] < 0.01) continue;
      const n = chance(k + 40 * row, Math.round(long * 10));
      // A cream course under the capping, and the odd tile from another firing.
      const colour =
        row === 9 ? '#e6d8b4' : n > 0.93 ? '#3f7f66' : n < 0.08 ? '#245043' : '#2f6b57';
      for (const r of without(tile, holes)) piece(r, 0.012, colour, 0.88 + 0.22 * chance(k, row));
    }
  const cell = 0.34;
  for (let y = DADO; y < ceiling; y += cell)
    for (let u = 0; u < long; u += cell)
      for (const r of without([u, Math.min(long, u + cell), y, Math.min(ceiling, y + cell)], holes))
        piece(r, 0.012, plaster, washed);
  // Skirting and capping, broken where the wall is.
  for (const [y0, y1, out, colour] of [
    [0, 0.1, 0.026, walnut],
    [DADO, DADO + 0.035, 0.034, enamel],
  ] as const)
    for (const [u0, u1] of without([0, long, y0, y1], holes)) {
      piece([u0, u1, y0, y1], out, colour, 1);
      f.quad(at(u0, y1, out), at(u1, y1, out), at(u1, y1, 0), at(u0, y1, 0), colour, 1.1);
    }
}

function walls(b: PlotGeometry) {
  const f = new Faces();
  const long = front - rear;
  const { x: way, width, height } = LOAF_PASSAGE;
  const passage: Rect[] = DOORS_OPEN
    ? [[way - width / 2 - 0.04 - rear, way + width / 2 + 0.04 - rear, 0, height + 0.04]]
    : [];
  wall(f, MEADOW_ROW.front - rear, passage, (u, y, out) => [rear + u, y, doorWall + out]);
  wall(f, long, [[front - oven.maxX, front - oven.minX, 0, ceiling]], (u, y, out) => [
    front - u,
    y,
    ovenWall - out,
  ]);
  wall(
    f,
    ovenWall - BAKERY.right,
    [
      [
        BAKERY_OPENING.from - BAKERY.right,
        BAKERY_OPENING.to - BAKERY.right,
        BAKERY_OPENING.sill - 0.02,
        BAKERY_OPENING.head,
      ],
    ],
    (u, y, out) => [front - out, y, BAKERY.right + u]
  );
  // Over the tiles behind the counter, and the ceiling between the beams.
  f.quad(
    [rear + 0.05, 2.5, ovenWall],
    [rear + 0.05, 2.5, doorWall],
    [rear + 0.05, ceiling, doorWall],
    [rear + 0.05, ceiling, ovenWall],
    plaster,
    0.95
  );
  const cell = 0.42;
  for (let x = rear; x < front; x += cell)
    for (let z: number = doorWall; z < ovenWall; z += cell) {
      const [X, Z] = [Math.min(front, x + cell), Math.min(ovenWall, z + cell)];
      f.quad([x, ceiling, z], [X, ceiling, z], [X, ceiling, Z], [x, ceiling, Z], plaster, washed);
    }
  f.into(b);
  // The way in is boarded round, thin enough to leave its 1.24 m.
  const deep = 0.23;
  const x = MEADOW_ROW.front - 0.105;
  b.box([deep, 2.4, 0.016], [x, 1.2, BAKERY.right + 0.004], enamel);
  b.box(
    [deep, 0.3, BAKERY.right - BAKERY.left],
    [x - 0.005, 2.54, (BAKERY.left + BAKERY.right) / 2],
    enamel
  );
}

/** Red and cream quarries, corner to corner with the walls, paler where people walk. */
function floor(b: PlotGeometry) {
  const f = new Faces();
  // endSquare: the tiles run on under the counter to the wall behind the baker, where the lawn came in.
  const size = 0.305;
  const customers = BAKERY.counter - 0.09;
  const west = END_SQUARE
    ? customers - size * Math.ceil((customers - MEADOW_ROW.back) / size)
    : customers;
  const east = MEADOW_ROW.front + 0.02;
  const near = (from: number, to: number, v: number, reach: number) =>
    Math.min(1, Math.max(from - v, v - to, 0) / reach);
  const shade = ([x, , z]: V3) => {
    const by = (x0: number, x1: number, z0: number, z1: number, dark: number, reach = 0.35) =>
      1 - dark * (1 - Math.min(1, Math.hypot(near(x0, x1, x, reach), near(z0, z1, z, reach))));
    return (
      (END_SQUARE
        ? by(BAKERY.counter - 0.52, BAKERY.counter, 148, 155, 0.55)
        : by(-12, BAKERY.counter, 148, 155, 0.55)) *
      by(oven.minX, oven.maxX, oven.face, 155, 0.45) *
      by(BAKERY_BENCH.minX, BAKERY_BENCH.maxX, BAKERY_BENCH.front, 155, 0.6) *
      BAKERY_TABLES.reduce(
        (k, t) => k * by(t - 0.1, t + 0.1, BAKERY_TABLE.z - 0.1, BAKERY_TABLE.z + 0.1, 0.4),
        1
      ) *
      by(front, front + 1, BAKERY.right, 155, 0.4)
    );
  };
  for (let i = 0; west + i * size < east; i++)
    for (let j = 0; doorWall + j * size < ovenWall; j++) {
      const x0 = Math.max(west + i * size, END_SQUARE ? MEADOW_ROW.back + 0.02 : west);
      const z0 = doorWall + j * size;
      // Past the front wall only the doorway has a floor.
      const end = z0 > BAKERY.right - 0.02 ? front : east;
      const [x1, z1] = [
        Math.min(end, west + (i + 1) * size) - 0.004,
        Math.min(ovenWall, z0 + size) - 0.004,
      ];
      if (x1 <= x0) continue;
      const n = chance(i * 31 + j, 5);
      f.quad(
        [x0, 0.012, z1],
        [x1, 0.012, z1],
        [x1, 0.012, z0],
        [x0, 0.012, z0],
        (i + j) % 2 ? '#a4553a' : '#dcc8a0',
        (p) => (0.88 + 0.2 * n) * shade(p)
      );
    }
  f.into(b);
}

function brickOven(b: PlotGeometry) {
  const { minX, maxX, middle, face, hearth, half, spring, crown } = oven;
  const f = new Faces();
  const [wide, z] = [maxX - minX, (face + ovenWall) / 2];
  const deep = ovenWall - face;
  // The breast behind the bricks: sides, and a front with the mouth left out of it.
  for (const x of [minX + 0.02, maxX - 0.02])
    b.box([0.04, ceiling, deep], [x, ceiling / 2, z], '#c9b48c');
  const arch = (r: number, rise: number, foot: number) => {
    const s = new THREE.Shape();
    s.moveTo(-r, foot);
    s.lineTo(-r, spring);
    for (let i = 1; i < 12; i++)
      s.lineTo(-r * Math.cos((i * Math.PI) / 12), spring + rise * Math.sin((i * Math.PI) / 12));
    s.lineTo(r, spring);
    s.lineTo(r, foot);
    return s;
  };
  const board = new THREE.Shape();
  board.moveTo(-wide / 2, 0);
  board.lineTo(wide / 2, 0);
  board.lineTo(wide / 2, ceiling);
  board.lineTo(-wide / 2, ceiling);
  board.holes.push(arch(half, crown - spring, hearth));
  b.add(new THREE.ShapeGeometry(board).rotateY(Math.PI).translate(middle, 0, face), '#5d4a3a');
  // White-glazed brick with a green course over the mouth; plaster from the shelf up.
  const [w, h] = [0.22, 0.075];
  const TOP = 1.95;
  const inMouth = (x: number, y: number, more: number) => {
    const d = Math.abs(x - middle);
    if (d > half + more || y < hearth - 0.05) return false;
    if (y < spring) return true;
    return (d / (half + more)) ** 2 + ((y - spring) / (crown - spring + more)) ** 2 < 1;
  };
  for (let row = 0; row * h < TOP; row++)
    for (let k = -1; k * w < wide; k++) {
      const u0 = (k + (row % 2) / 2) * w;
      const [x0, x1] = [minX + Math.max(0, u0) + 0.004, minX + Math.min(wide, u0 + w) - 0.004];
      if (x1 - x0 < 0.02) continue;
      const [y0, y1] = [row * h + 0.004, (row + 1) * h - 0.004];
      if (
        inMouth((x0 + x1) / 2, (y0 + y1) / 2, 0.1) ||
        inMouth(x0, (y0 + y1) / 2, 0.02) ||
        inMouth(x1, (y0 + y1) / 2, 0.02)
      )
        continue;
      const green = row === 23 || row < 2;
      const soot =
        1 -
        0.35 * Math.max(0, 1 - Math.hypot((x0 + x1) / 2 - middle, (y0 - crown - 0.1) * 0.8) / 0.55);
      const gain = (0.86 + 0.2 * chance(k, row + 70)) * soot;
      f.quad(
        [x1, y0, face - 0.012],
        [x0, y0, face - 0.012],
        [x0, y1, face - 0.012],
        [x1, y1, face - 0.012],
        green ? '#2b6350' : '#efe6d0',
        gain
      );
    }
  for (let y = TOP; y < ceiling; y += 0.25)
    for (let x = minX; x < maxX; x += wide / 5)
      f.quad(
        [x + wide / 5, y, face - 0.004],
        [x, y, face - 0.004],
        [x, Math.min(ceiling, y + 0.25), face - 0.004],
        [x + wide / 5, Math.min(ceiling, y + 0.25), face - 0.004],
        plaster,
        washed
      );
  // Red voussoirs round the mouth, the hearth's stone, and what is seen inside it.
  for (let i = 0; i < 11; i++) {
    const a = (Math.PI * (i + 0.5)) / 11;
    b.add(
      new THREE.BoxGeometry(0.105, 0.115, 0.05)
        .rotateZ(Math.PI / 2 - a)
        .translate(
          middle + (half + 0.055) * Math.cos(a),
          spring + (crown - spring + 0.055) * Math.sin(a),
          face - 0.012
        ),
      ['#a5512f', '#b9623b', '#8f4529'][i % 3]
    );
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i++)
      b.box(
        [0.1, 0.07, 0.05],
        [middle + s * (half + 0.055), hearth + 0.04 + i * 0.08, face - 0.012],
        i ? '#a5512f' : '#b9623b'
      );
  b.box([2 * half + 0.34, 0.075, 0.24], [middle, hearth - 0.04, face - 0.1], '#8b867c');
  for (const s of [-1, 1])
    b.box([0.07, 0.16, 0.16], [middle + s * 0.42, hearth - 0.155, face - 0.07], '#77736b');
  const back = ovenWall - 0.05;
  f.quad(
    [middle + half, hearth, face],
    [middle - half, hearth, face],
    [middle - half, hearth, back],
    [middle + half, hearth, back],
    '#d9803a'
  );
  f.quad(
    [middle + half, hearth, back],
    [middle - half, hearth, back],
    [middle - half, crown + 0.02, back],
    [middle + half, crown + 0.02, back],
    '#ffc163'
  );
  const ring = (i: number): readonly [number, number] => {
    const a = (Math.PI * i) / 8;
    return [middle + half * Math.cos(a), spring + (crown - spring) * Math.sin(a)];
  };
  const line = [
    [middle + half, hearth] as const,
    ...Array.from({ length: 9 }, (_, i) => ring(i)),
    [middle - half, hearth] as const,
  ];
  for (let i = 0; i + 1 < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i], line[i + 1]];
    f.quad([x1, y1, face], [x0, y0, face], [x0, y0, back], [x1, y1, back], '#d8702c');
  }
  // Embers against the back, and the morning's last loaves before them.
  for (let i = 0; i < 9; i++)
    b.add(
      new THREE.IcosahedronGeometry(0.03 + 0.02 * chance(i, 3), 0).translate(
        middle - 0.3 + i * 0.075,
        hearth + 0.02,
        back - 0.06 - 0.05 * chance(i, 4)
      ),
      i % 3 ? '#ff9a2e' : '#8a2d10'
    );
  bread(b, 'cob', [middle - 0.17, hearth, face + 0.24], { turn: 0.4, bake: 0.7, size: 1.05 });
  bread(b, 'cob', [middle + 0.14, hearth, face + 0.2], {
    turn: 1.3,
    bake: 0.9,
    seed: 4,
    size: 1.05,
  });
  // The iron door runs up on its chains, and its weight hangs beside it.
  b.box([0.86, 0.4, 0.022], [middle, 1.79, face - 0.045], iron);
  for (const y of [1.66, 1.92]) b.box([0.9, 0.04, 0.03], [middle, y, face - 0.05], '#3b4142');
  b.box([0.2, 0.024, 0.024], [middle, 1.72, face - 0.1], brass);
  for (const s of [-1, 1]) {
    b.box([0.012, 0.012, 0.05], [middle + s * 0.09, 1.72, face - 0.08], brass);
    b.box(
      [0.012, ceiling - 1.99, 0.012],
      [middle + s * 0.38, (ceiling + 1.99) / 2, face - 0.05],
      '#5a5f5e'
    );
  }
  // Fire door, its slots, and the dial over it.
  b.box([0.46, 0.36, 0.024], [middle, 0.48, face - 0.02], iron);
  for (let i = 0; i < 3; i++)
    b.box([0.3, 0.024, 0.012], [middle, 0.41 + i * 0.07, face - 0.032], '#ff9a3c');
  for (const y of [0.37, 0.59])
    b.box([0.16, 0.03, 0.02], [middle + 0.18, y, face - 0.04], '#4a4f4f');
  b.box([0.03, 0.09, 0.03], [middle - 0.19, 0.48, face - 0.045], brass);
  const dial = [middle - 0.66, 1.36] as const;
  b.add(
    new THREE.CylinderGeometry(0.075, 0.075, 0.03, 18)
      .rotateX(Math.PI / 2)
      .translate(...dial, face - 0.028),
    brass
  );
  b.add(
    new THREE.CylinderGeometry(0.062, 0.062, 0.006, 18)
      .rotateX(Math.PI / 2)
      .translate(...dial, face - 0.046),
    '#f6eed8'
  );
  b.add(
    new THREE.BoxGeometry(0.006, 0.05, 0.004)
      .translate(0, 0.02, 0)
      .rotateZ(-0.7)
      .translate(...dial, face - 0.051),
    '#9e3220'
  );
  // An oak shelf on top of the brickwork with the proving baskets.
  b.box([wide + 0.06, 0.045, 0.2], [middle, TOP + 0.03, face - 0.07], oak);
  for (const [i, dx] of [-0.62, -0.36, 0.5].entries()) {
    b.add(
      new THREE.CylinderGeometry(0.115, 0.085, 0.085, 14).translate(
        middle + dx,
        TOP + 0.095,
        face - 0.06
      ),
      '#c49a5e'
    );
    b.add(
      new THREE.CylinderGeometry(0.119, 0.119, 0.016, 14).translate(
        middle + dx,
        TOP + 0.135,
        face - 0.06
      ),
      i % 2 ? '#a97c44' : '#b78a50'
    );
  }
  f.into(b);
  // Two peels lean in the corner, blades up.
  for (const [x, lean, long, blade] of [
    [maxX + 0.09, 0.16, 1.62, 0.2],
    [maxX + 0.24, 0.2, 1.5, 0.15],
  ] as const) {
    const foot: V3 = [x, 0.01, ovenWall - 0.06 - long * lean],
      top: V3 = [x, long, ovenWall - 0.06];
    b.beam(foot, top, 0.028, '#c08a52');
    const g = new THREE.CapsuleGeometry(blade / 2, 0.2, 3, 10).scale(1, 1, 0.09);
    b.add(g.rotateX(lean).translate(top[0], top[1] + 0.12, top[2] + 0.02), '#cf9f66');
  }
}

function chair(b: PlotGeometry, x: number, z: number) {
  // It looks at the bench across its table, a finger's breadth out of true.
  const start = b.parts.length;
  const wood = '#4a2a1a';
  b.add(new THREE.CylinderGeometry(0.19, 0.185, 0.03, 18).translate(0, 0.45, 0), '#8f5a34');
  b.add(
    new THREE.TorusGeometry(0.186, 0.014, 6, 18).rotateX(Math.PI / 2).translate(0, 0.436, 0),
    wood
  );
  for (const [dx, dz] of [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ] as const)
    b.beam([dx * 0.13, 0.44, dz * 0.12], [dx * 0.18, 0.0, dz * 0.18], 0.026, wood);
  b.add(new THREE.TorusGeometry(0.15, 0.01, 5, 16).rotateX(Math.PI / 2).translate(0, 0.2, 0), wood);
  // One bent hoop makes the back, a second fills it.
  for (const [r, up, thick] of [
    [0.17, 0.27, 0.014],
    [0.105, 0.21, 0.01],
  ] as const) {
    const hoop = new THREE.CatmullRomCurve3(
      Array.from({ length: 9 }, (_, i) => {
        const a = (Math.PI * i) / 8;
        const y = Math.sin(a) ** 0.7;
        return new THREE.Vector3(r * Math.cos(a), 0.45 + (up + 0.13) * y, -0.165 - 0.05 * y);
      })
    );
    b.add(new THREE.TubeGeometry(hoop, 14, thick, 6), wood);
  }
  const place = new THREE.Matrix4()
    .makeRotationY(0.24 * (chance(Math.round(x * 100), 2) - 0.5))
    .setPosition(x, 0.012, z);
  for (const g of b.parts.slice(start)) g.applyMatrix4(place);
}

function cafe(b: PlotGeometry) {
  const { minX, maxX, front: edge, seat } = BAKERY_BENCH;
  const [mid, long] = [(minX + maxX) / 2, maxX - minX];
  // A boarded settle against the tiles.
  b.box(
    [long, 0.05, ovenWall - edge - 0.03],
    [mid, seat - 0.025, (edge + ovenWall) / 2 - 0.01],
    oak
  );
  b.box([long - 0.04, seat - 0.05, 0.03], [mid, (seat - 0.05) / 2 + 0.012, edge + 0.07], enamel);
  const boards = 12;
  for (let i = 0; i < boards; i++)
    b.rolled(
      [long / boards - 0.006, 0.52, 0.03],
      [minX + (long * (i + 0.5)) / boards, seat + 0.26, ovenWall - 0.045],
      i % 2 ? '#1d5b52' : '#19534c',
      0.008
    );
  b.rolled([long + 0.03, 0.05, 0.075], [mid, seat + 0.54, ovenWall - 0.05], oak, 0.014);
  for (const x of [minX - 0.004, maxX + 0.004])
    b.rolled([0.045, 0.72, 0.4], [x, 0.37, ovenWall - 0.23], oak, 0.014);
  for (const [i, dx] of [-0.72, 0.68].entries())
    b.rolled(
      [0.36, 0.3, 0.1],
      [mid + dx, seat + 0.17, ovenWall - 0.12],
      i ? '#b98a4a' : '#a5452f',
      0.045,
      0.12
    );
  for (const [i, x] of BAKERY_TABLES.entries()) {
    const { radius, top, z } = BAKERY_TABLE;
    const turn = (r0: number, r1: number, h: number, y: number, colour: string, around = 12) =>
      b.add(new THREE.CylinderGeometry(r0, r1, h, around).translate(x, y, z), colour);
    turn(radius, radius - 0.008, 0.024, top - 0.012, marble, 28);
    turn(radius - 0.012, radius - 0.012, 0.018, top - 0.032, iron, 24);
    turn(0.024, 0.03, top - 0.1, (top - 0.02) / 2 + 0.02, iron, 8);
    turn(0.045, 0.045, 0.03, 0.42, iron, 10);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + 0.5 + i;
      const foot: V3 = [x + 0.23 * Math.cos(a), 0.025, z + 0.23 * Math.sin(a)];
      b.beam([x, 0.17, z], foot, 0.03, iron);
      b.beam(
        [x, top - 0.16, z],
        [x + 0.19 * Math.cos(a), top - 0.045, z + 0.19 * Math.sin(a)],
        0.018,
        iron
      );
    }
    chair(b, x + 0.02, z - 0.6);
    // Somebody's tea, and what is left of the bun.
    const [cx, cz] = i ? [x + 0.1, z - 0.13] : [x - 0.08, z + 0.13];
    const set = (r0: number, r1: number, h: number, y: number, colour: string, px = cx, pz = cz) =>
      b.add(new THREE.CylinderGeometry(r0, r1, h, 14).translate(px, top + y, pz), colour);
    set(0.07, 0.045, 0.012, 0.006, '#f4efe2');
    set(0.04, 0.026, 0.05, 0.037, '#f4efe2');
    set(0.035, 0.035, 0.003, 0.0615, '#7a4522');
    b.add(
      new THREE.TorusGeometry(0.017, 0.0045, 5, 10).translate(cx + 0.047, top + 0.04, cz),
      '#f4efe2'
    );
    const [px, pz] = i ? [x - 0.12, z + 0.06] : [x + 0.12, z - 0.05];
    set(0.085, 0.06, 0.012, 0.006, '#dfe6e2', px, pz);
    bread(b, 'bun', [px, top + 0.012, pz], { turn: 1 + i, bake: 0.35, seed: 7 + i });
    if (i) continue;
    // A jug with three stems of cow parsley between them.
    set(0.026, 0.034, 0.09, 0.045, '#3f6d86', x + 0.03, z + 0.2);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7;
      const head: V3 = [
        x + 0.03 + 0.05 * Math.cos(a),
        top + 0.2 + 0.02 * (k % 2),
        z + 0.2 + 0.045 * Math.sin(a),
      ];
      b.beam([x + 0.03, top + 0.08, z + 0.2], head, 0.005, '#6f8a45');
      for (let n = 0; n < 5; n++)
        b.add(
          new THREE.OctahedronGeometry(0.011).translate(
            head[0] + 0.02 * Math.cos(n * 1.26),
            head[1] + 0.004 * (n % 2),
            head[2] + 0.02 * Math.sin(n * 1.26)
          ),
          k % 2 ? '#fbf7ea' : '#f3dc86'
        );
    }
  }
}

/** Frames on the plaster: a mill on its hill, a board of the day's bread, and the coat pegs. */
function pictures(b: PlotGeometry) {
  const hang = (
    x: number,
    y: number,
    w: number,
    h: number,
    z: number,
    face: 1 | -1,
    paint: (
      px: (u0: number, u1: number, v0: number, v1: number, d: number, c: string) => void
    ) => void
  ) => {
    b.box([w + 0.07, h + 0.07, 0.025], [x, y, z + face * 0.0135], walnut);
    paint((u0, u1, v0, v1, d, c) =>
      b.box(
        [Math.abs(u1 - u0) * w, (v1 - v0) * h, 0.004],
        [
          x + face * ((u0 + u1) / 2 - 0.5) * w,
          y + ((v0 + v1) / 2 - 0.5) * h,
          z + face * (0.027 + d * 0.002),
        ],
        c
      )
    );
  };
  hang(-6.0, 1.68, 0.62, 0.44, ovenWall - 0.012, -1, (px) => {
    px(0, 1, 0, 1, 0, '#c9d6d2');
    px(0, 1, 0, 0.34, 1, '#a9a45c');
    px(0.1, 1, 0, 0.2, 2, '#d3ab4e');
    px(0.55, 0.69, 0.3, 0.7, 2, '#efe7d3');
    px(0.57, 0.67, 0.7, 0.78, 2, '#5d3a2a');
    px(0.6, 0.625, 0.5, 0.98, 3, '#6d4a33');
    px(0.46, 0.78, 0.72, 0.755, 3, '#6d4a33');
    px(0.15, 0.3, 0.34, 0.5, 2, '#5f7a45');
  });
  hang(-5.2, 1.72, 0.52, 0.72, doorWall + 0.012, 1, (px) => {
    px(0, 1, 0, 1, 0, '#2a2f2c');
    px(0.2, 0.8, 0.86, 0.92, 1, '#e8dfc6');
    for (let i = 0; i < 6; i++) {
      px(0.1, 0.42 + 0.14 * chance(i, 8), 0.72 - i * 0.115, 0.745 - i * 0.115, 1, '#d8cfb8');
      px(0.76, 0.9, 0.72 - i * 0.115, 0.745 - i * 0.115, 1, '#e2b56c');
    }
  });
  b.box([0.9, 0.07, 0.02], [-8.35, 1.72, doorWall + 0.022], oak);
  for (let i = 0; i < 4; i++)
    b.beam(
      [-8.68 + i * 0.22, 1.71, doorWall + 0.03],
      [-8.68 + i * 0.22, 1.735, doorWall + 0.1],
      0.016,
      brass
    );
  // An apron in the baker's stripe has been left on one of them, by its neck band.
  const [ax, ay, az] = [-8.46, 1.7, doorWall + 0.05];
  const f = new Faces();
  const half = (v: number) =>
    v < 0.3 ? 0.085 + 0.1 * v : 0.115 + 0.075 * Math.min(1, (v - 0.3) * 5);
  const cloth = (u: number, v: number): V3 => [
    ax + u * half(v) * (1 - 0.12 * v),
    ay - 0.1 - 0.82 * v - 0.012 * Math.cos(u * 3) * v,
    az + 0.012 + 0.026 * Math.cos(u * 9 + 0.6) * (0.25 + v),
  ];
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 7; j++) {
      const [u0, u1, v0, v1] = [i / 7 - 1, (i + 1) / 7 - 1, j / 7, (j + 1) / 7];
      f.quad(
        cloth(u0, v1),
        cloth(u1, v1),
        cloth(u1, v0),
        cloth(u0, v0),
        i % 3 === 1 ? '#2f6b57' : '#efe6d0',
        ([, y, z]) => 0.8 + 6 * (z - az) - 0.06 * (ay - y)
      );
    }
  f.into(b);
  for (const s of [-1, 1]) {
    b.beam([ax, ay + 0.022, az + 0.03], [ax + s * 0.08, ay - 0.1, az + 0.016], 0.012, '#efe6d0');
    b.beam(
      [ax + s * 0.12, ay - 0.36, az + 0.03],
      [ax + s * 0.15, ay - 0.72, az + 0.02],
      0.01,
      '#efe6d0'
    );
  }
}

/** A duckboard keeps the flour off the floor (`BakerySacks`). */
function duckboard(b: PlotGeometry) {
  const { minX, maxX, front: edge } = BAKERY_SACKS;
  for (const z of [doorWall + 0.09, edge - 0.09])
    b.box([maxX - minX, 0.028, 0.05], [(minX + maxX) / 2, 0.026, z], '#7a5a3a');
  for (let i = 0; i < 11; i++)
    b.box(
      [0.12, 0.018, edge - doorWall - 0.05],
      [minX + 0.08 + (i * (maxX - minX - 0.16)) / 10, 0.049, (doorWall + edge) / 2],
      i % 3 ? '#b08a58' : '#9d784a'
    );
}

/** Boards round the hole in the brick, seen from both sides of the glass. */
function windowBoards(b: PlotGeometry) {
  const { from, to, sill, head } = BAKERY_OPENING;
  const [mid, wide] = [(from + to) / 2, to - from];
  const x = MEADOW_ROW.front - 0.1;
  b.rolled([0.34, 0.035, wide + 0.12], [x - 0.05, sill + 0.0, mid], oak, 0.01);
  for (const [z, s] of [
    [from, 1],
    [to, -1],
  ] as const)
    b.box([0.22, head - sill, 0.02], [x, (head + sill) / 2, z + s * 0.01], '#e8dcc0');
  b.box([0.22, 0.02, wide], [x, head - 0.01, mid], '#e8dcc0');
  // The architrave on the room's side.
  for (const z of [from - 0.035, to + 0.035])
    b.box([0.03, head - sill + 0.07, 0.07], [front - 0.024, (head + sill) / 2 + 0.035, z], enamel);
  b.box([0.034, 0.08, wide + 0.2], [front - 0.026, head + 0.05, mid], enamel);
}

/** Everything of the room that is not the counter. */
export function dressBakery(b: PlotGeometry) {
  walls(b);
  floor(b);
  brickOven(b);
  cafe(b);
  pictures(b);
  duckboard(b);
  windowBoards(b);
  pendant(b, TABLE_LAMP, 2.57, enamel);
  pendant(b, DOOR_LAMP, 2.57, enamel);
}
