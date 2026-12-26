import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  fbmNoise,
  getTexture,
} from '../../../utils/textureGenerator';
import { applyWorldSurface } from '../../../utils/worldSurface';
import { TOWN_HALL_RAMP, townHallRampHeight } from '../../../constants/accessibilityLayout';
import { END_SQUARE } from './endSquare';
import { chance, HouseMesh, type V2, type V3 } from './houseMesh';

/**
 * THE TOWN HALL'S STONE FACING (F2): fine ashlar over the hall's flat cream
 * walls, in the hall's own frame and in its own cream (D-004). The courses are
 * a picture with a fine relief, not modelled blocks: a joint a few millimetres
 * wide has to melt into the wall from across the square, and only mip levels
 * do that without a shimmer. The model's quoins stand 3 cm proud and its
 * windows, porches and string courses 6 cm or more, so the facing keeps under
 * 2.6 cm and passes behind all of them. Nothing here reaches a door or a ramp.
 */
const WALL_STONE = '#e0d5ba';
const DRESSED = '#e7ddc4';
const PROUD = 0.024;

/** One tile of the courses: eight of them high, in metres. */
const COURSE = 0.2975;
const TILE = { courses: 8, wide: 3.6, high: 8 * COURSE, px: 1024, py: 512 } as const;
/** The middle of a stone, for parts that have no courses of their own. */
const PLAIN: readonly [number, number, number, number] = [0.06, 0.0625, 0.06, 0.0625];

/** Where each course of the tile is jointed, as fractions of its width. */
const JOINTS: readonly (readonly number[])[] = Array.from({ length: TILE.courses }, (_, row) => {
  // Four stones to a course, of unequal length, never joint over joint.
  const shift = row % 2 ? 0.125 : 0;
  return [0, 1, 2, 3].map((k) => shift + k / 4 + 0.05 * (chance(row * 5 + k, 4) - 0.5));
});

/** Which stone a point of the tile is on, and how far it is from the nearest joint, in metres. */
function stoneAt(u: number, v: number): { stone: number; joint: number } {
  const row = Math.min(TILE.courses - 1, Math.floor(v * TILE.courses));
  const up = (v * TILE.courses - row) * COURSE;
  let joint = Math.min(up, COURSE - up);
  let stone = 3;
  JOINTS[row].forEach((at, k) => {
    const off = Math.abs(u - at);
    joint = Math.min(joint, Math.min(off, 1 - off) * TILE.wide);
    if (u >= at) stone = k;
  });
  return { stone: row * 4 + (u < JOINTS[row][0] ? 3 : stone), joint };
}

const JOINT = 0.0045;
/** 1 in the middle of a joint, 0 on the stone. */
const inJoint = (joint: number) => 1 - THREE.MathUtils.smoothstep(joint, JOINT * 0.4, JOINT * 1.6);

/** Which stone each texel is on and how deep in a joint. */
function layStones() {
  const { px, py } = TILE;
  const raked = new Float32Array(px * py);
  const which = new Uint8Array(px * py);
  for (let y = 0, i = 0; y < py; y++)
    for (let x = 0; x < px; x++, i++) {
      const { stone, joint } = stoneAt((x + 0.5) / px, (y + 0.5) / py);
      which[i] = stone;
      raked[i] = inJoint(joint);
    }
  return { raked, which };
}

export function ashlarMaps() {
  const { px, py } = TILE;
  // Laid only where a picture is still to be painted: the startup workers have most often done it.
  let laid: ReturnType<typeof layStones> | undefined;
  const map = getTexture('townhall-ashlar', () => {
    const { raked, which } = (laid ??= layStones());
    const data = new Uint8Array(px * py * 4);
    for (let i = 0; i < px * py; i++) {
      const stone = which[i];
      // Stones of one quarry: a few per cent between neighbours, and a fine bed.
      const tone = 0.95 + 0.045 * chance(stone, 3);
      const bed = 0.022 * (fbmNoise((i % px) / 46 + stone * 7.3, Math.floor(i / px) / 9, 2) - 0.5);
      const value = (tone + bed) * (1 - 0.2 * raked[i]);
      const warm = 0.012 * (chance(stone, 6) - 0.5);
      data[i * 4] = Math.round(255 * Math.min(1, value + warm));
      data[i * 4 + 1] = Math.round(255 * Math.min(1, value));
      data[i * 4 + 2] = Math.round(255 * Math.min(1, value - warm));
      data[i * 4 + 3] = 255;
    }
    return createColorDataTexture(data, px, py);
  });
  const normalMap = getTexture('townhall-ashlar-normal', () => {
    const { raked } = (laid ??= layStones());
    const data = new Uint8Array(px * py * 4);
    const n = new THREE.Vector3();
    // The joint is raked back 4 mm; a slope is taken over two texels.
    const depth = (x: number, y: number) => -0.004 * raked[((y + py) % py) * px + ((x + px) % px)];
    for (let y = 0, i = 0; y < py; y++)
      for (let x = 0; x < px; x++, i += 4) {
        n.set(
          (depth(x - 1, y) - depth(x + 1, y)) / ((2 * TILE.wide) / px),
          (depth(x, y - 1) - depth(x, y + 1)) / ((2 * TILE.high) / py),
          1
        ).normalize();
        data[i] = Math.round((n.x * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((n.y * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((n.z * 0.5 + 0.5) * 255);
        data[i + 3] = 255;
      }
    return createLinearDataTexture(data, px, py);
  });
  return { map, normalMap };
}

let finish: THREE.MeshStandardMaterial | undefined;
/**
 * The facing's stone. Made once, when F2 first draws it. A kept town hall is
 * washed: the profile's rain marks begin in mid-wall, under nothing, and read as smears.
 */
export function townHallStone(): THREE.MeshStandardMaterial {
  return (finish ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({ ...ashlarMaps(), vertexColors: true, roughness: 0.82 }),
    'masonry',
    { lichen: 0, streak: 0, damp: 0.08, grime: 0.2, weatherWet: true }
  ));
}

interface Hole {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
const around = (x: number, half: number, y0: number, y1: number): Hole => ({
  x0: x - half,
  x1: x + half,
  y0,
  y1,
});

/** What the model has on each wall: openings the stone stops at, well inside their frames. */
const window = (x: number) => around(x, 0.8, 1.72, 4.92);
const FRONT: readonly Hole[] = [window(-4.25), window(4.25), around(0, 1.28, 1.235, 4.15)];
const SIDE_WINDOWS = [-3.25, 0, 3.25] as const;
const SIDE: readonly Hole[] = SIDE_WINDOWS.map(window);
/** The base stops at the doors too. */
const DOORS = 1.28;

/**
 * A stretch of coursed wall between two heights. Every stretch starts on a
 * bed joint and is a whole number of courses high, so none is cut.
 */
function coursed(
  m: HouseMesh,
  half: number,
  y0: number,
  y1: number,
  holes: readonly Hole[],
  shift = 0
) {
  const rect = ({ x0, x1, y0: a, y1: b }: Hole): THREE.Vector2[] =>
    [
      [x0, a],
      [x1, a],
      [x1, b],
      [x0, b],
    ].map(([x, y]) => new THREE.Vector2(x, y));
  // A hole that starts at the wall's foot is a notch in its outline.
  const notch = holes.find((h) => h.y0 <= y0);
  const outline = rect({ x0: -half, x1: half, y0, y1 });
  if (notch) {
    const [a, b, c, d] = rect(notch);
    a.y = b.y = y0;
    outline.splice(1, 0, a, d, c, b);
  }
  const shape = new THREE.Shape(outline);
  shape.holes = holes.filter((h) => h !== notch).map((h) => new THREE.Path(rect(h)));
  const g = new THREE.ShapeGeometry(shape);
  const uv = g.getAttribute('uv');
  const count = Math.max(1, Math.round((y1 - y0) / COURSE));
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (uv.getX(i) + shift) / TILE.wide,
      (((uv.getY(i) - y0) / (y1 - y0)) * count) / TILE.courses
    );
  m.add(g.translate(0, 0, PROUD), WALL_STONE);
}

/** One block of the base: a flat face with a chamfer all round, 10 triangles. */
function block(m: HouseMesh, x0: number, x1: number, y0: number, y1: number, shade: number) {
  const joint = 0.018,
    c = 0.014,
    z = 0.006;
  const [a0, a1, b0, b1] = [x0 + joint / 2, x1 - joint / 2, y0 + joint / 2, y1 - joint / 2];
  const [l, r, b, t] = [a0 + c, a1 - c, b0 + c, b1 - c];
  const at = (x: number, y: number, k: number): V3 => [x, y, k];
  const lay = (p: V3, q: V3, s: V3, u: V3, k: number) => m.quad(p, q, s, u, WALL_STONE, k, PLAIN);
  lay(at(l, b, PROUD), at(r, b, PROUD), at(r, t, PROUD), at(l, t, PROUD), shade);
  lay(at(a0, b0, z), at(a1, b0, z), at(r, b, PROUD), at(l, b, PROUD), shade * 0.9);
  lay(at(l, t, PROUD), at(r, t, PROUD), at(a1, b1, z), at(a0, b1, z), shade);
  lay(at(a0, b0, z), at(l, b, PROUD), at(l, t, PROUD), at(a0, b1, z), shade * 0.95);
  lay(at(r, b, PROUD), at(a1, b0, z), at(a1, b1, z), at(r, t, PROUD), shade * 0.95);
}

/** The base: two courses of big blocks with a chamfered joint, clear of the doors. */
function base(m: HouseMesh, half: number, doors: boolean, seed: number) {
  const free: V2[] = doors
    ? [
        [-half, -DOORS],
        [DOORS, half],
      ]
    : [[-half, half]];
  for (let row = 0; row < 2; row++)
    for (const [a, b] of free) {
      const [y0, y1] = [0.375 * (row + 1), 0.375 * (row + 2)];
      m.quad(
        [a, y0, 0.004],
        [b, y0, 0.004],
        [b, y1, 0.004],
        [a, y1, 0.004],
        WALL_STONE,
        0.7,
        PLAIN
      );
      const stones = Math.max(1, Math.round((b - a) / 1.2));
      const joints = [a];
      for (let k = row % 2 ? 0.5 : 1; k < stones; k++) joints.push(a + ((b - a) * k) / stones);
      joints.push(b);
      for (let i = 0; i < joints.length - 1; i++)
        block(m, joints[i], joints[i + 1], y0, y1, 0.93 + 0.05 * chance(seed + row * 17 + i, 8));
    }
}

/** A stone band round a wall, weathered on top. */
function band(m: HouseMesh, half: number, y0: number, y1: number, out: number) {
  m.quad([-half, y0, out], [half, y0, out], [half, y1, out], [-half, y1, out], DRESSED, 1, PLAIN);
  m.quad(
    [-half, y1, out],
    [half, y1, out],
    [half, y1 + 0.04, 0],
    [-half, y1 + 0.04, 0],
    DRESSED,
    1,
    PLAIN
  );
  m.quad([-half, y0, 0], [half, y0, 0], [half, y0, out], [-half, y0, out], DRESSED, 0.72, PLAIN);
}

/** A side window's cornice on two consoles, with a keystone: the front's have theirs already. */
function windowHead(m: HouseMesh, x: number) {
  m.block(x - 1.1, x + 1.1, 5.02, 5.13, 0, 0.2, DRESSED, 'k', PLAIN);
  m.block(x - 1.2, x + 1.2, 5.13, 5.21, 0, 0.29, DRESSED, 'k', PLAIN);
  for (const side of [-1, 1]) {
    const c = x + side * 0.98;
    m.block(c - 0.08, c + 0.08, 4.74, 5.02, 0, 0.15, DRESSED, 'kt', PLAIN);
    m.block(c - 0.06, c + 0.06, 4.62, 4.74, 0, 0.08, DRESSED, 'kt', PLAIN);
  }
}

/**
 * A console under the eaves, from its foot on the wall to its nose under the
 * boards. The model's soffit is at 6.95, and its crown moulding stands 9 cm
 * out from the wall at 6.85: the console swallows it.
 */
const CONSOLE: readonly V2[] = [
  [0, 6.5],
  [0.07, 6.51],
  [0.13, 6.58],
  [0.18, 6.68],
  [0.29, 6.75],
  [0.44, 6.77],
  [0.5, 6.82],
  [0.5, 6.955],
];
function eavesConsole(m: HouseMesh, x: number) {
  const w = 0.075;
  for (let i = 0; i < CONSOLE.length - 1; i++) {
    const [[z0, y0], [z1, y1]] = [CONSOLE[i], CONSOLE[i + 1]];
    m.quad(
      [x - w, y0, z0],
      [x + w, y0, z0],
      [x + w, y1, z1],
      [x - w, y1, z1],
      DRESSED,
      0.94,
      PLAIN
    );
  }
  // Its cheeks, as strips up to the boards.
  for (const side of [-1, 1] as const)
    for (let i = 0; i < CONSOLE.length - 2; i++) {
      const [[z0, y0], [z1, y1]] = [CONSOLE[i], CONSOLE[i + 1]];
      const X = x + side * w;
      const [a, b, c, d]: V3[] = [
        [X, y0, z0],
        [X, y1, z1],
        [X, 6.955, z1],
        [X, 6.955, z0],
      ];
      if (side < 0) m.quad(a, b, c, d, DRESSED, 0.9, PLAIN);
      else m.quad(b, a, d, c, DRESSED, 0.9, PLAIN);
    }
}

/**
 * The school's walls in the same stone, in smaller courses (endSquare): five metres of one flat
 * cream had nothing on them. The school keeps its cream (D-004). Its windows, doors and sills
 * stand 5 cm or more out of the wall and its corner stones 3 cm, so a skin of 12 mm passes
 * behind them all and needs no openings. The panels go with the hall's own, in one draw.
 */
const SCHOOL = {
  // The school in the village, seen from the hall, which stands at z 20 and looks the other way.
  place: new THREE.Matrix4()
    .makeRotationY(Math.PI)
    .setPosition(0, 0, 20)
    .invert()
    .multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(22, 0, 40)),
  walls: { x: 5, z: 3.5, foot: 0.33, top: 5.858, skin: 0.012 },
  courses: 25,
  stone: '#d9cdb0',
} as const;
function schoolWalls(m: HouseMesh) {
  const { place, courses, stone } = SCHOOL;
  const { x, z, foot, top, skin } = SCHOOL.walls;
  const course = (top - foot) / courses;
  const long = (course / COURSE) * TILE.wide;
  for (const [i, [yaw, half, out]] of [
    [0, x, z],
    [Math.PI, x, z],
    [Math.PI / 2, z, x],
    [-Math.PI / 2, z, x],
  ].entries()) {
    m.frame.copy(place).multiply(new THREE.Matrix4().makeRotationY(yaw));
    const shift = i * 0.31;
    // The lowest courses are a shade darker, where rain splashes.
    for (const [a, b, shade] of [
      [0, 4, [0.86, 1]],
      [4, courses, [1, 1]],
    ] as const)
      m.quad(
        [-half, foot + a * course, out + skin],
        [half, foot + a * course, out + skin],
        [half, foot + b * course, out + skin],
        [-half, foot + b * course, out + skin],
        stone,
        shade,
        [shift, a / TILE.courses, shift + (2 * half) / long, b / TILE.courses]
      );
  }
}

/**
 * The open sides of the ramp in the same stone (endSquare), four low courses under its pale kerb,
 * the lowest dark with damp. They were blank slabs. The kerb stands a finger out over them, away
 * from the ramp, so nothing here narrows the way.
 */
function rampStone(m: HouseMesh) {
  const r = TOWN_HALL_RAMP;
  const course = 0.2;
  const tile = (course / COURSE) * TILE.wide;
  const skin = 0.012;
  const nose = 0.03;
  /**
   * One face: along it in metres, how high the ramp is there, where it stands, and whether it
   * meets another at an outer corner at either end.
   */
  const face = (
    line: readonly number[],
    high: (at: number) => number,
    place: THREE.Matrix4,
    corners: readonly [0 | 1, 0 | 1]
  ) => {
    m.frame.copy(place);
    const to = (reach: number) =>
      line.map((x, i) =>
        i ? (i === line.length - 1 ? x + corners[1] * reach : x) : x - corners[0] * reach
      );
    const along = to(skin);
    for (const [low, upTo, stone] of [
      [0, 1, '#a99f88'],
      [1, 5, '#d6cbb0'],
    ] as const) {
      const [y0, y1] = [low * course - (low ? 0 : 0.03), upTo * course];
      const crest = along.map(
        (x, i) => new THREE.Vector2(x, Math.max(y0, Math.min(y1, high(line[i]))))
      );
      const wall = crest.filter((p, i) =>
        [crest[i - 1], p, crest[i + 1]].some((q) => q && q.y > y0 + 1e-4)
      );
      if (wall.length < 2) continue;
      const g = new THREE.ShapeGeometry(
        new THREE.Shape([
          new THREE.Vector2(wall[0].x, y0),
          new THREE.Vector2(wall[wall.length - 1].x, y0),
          ...wall.reverse().filter((p) => p.y > y0 + 1e-4),
        ])
      );
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) / tile + 0.37, uv.getY(i) / (course * TILE.courses));
      m.add(g.translate(0, 0, skin), stone);
    }
    // The kerb's nose.
    const lip = to(nose);
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [lip[i], lip[i + 1]];
      const [p, q] = [high(line[i]), high(line[i + 1])];
      const lay = (y: number, z: number, y2: number, z2: number, shade: number) =>
        m.quad([a, p + y, z], [b, q + y, z], [b, q + y2, z2], [a, p + y2, z2], KERB, shade, PLAIN);
      lay(0.01, 0, 0.01, nose, 0.7);
      lay(0.01, nose, 0.08, nose, 1);
      lay(0.08, nose, 0.09, 0, 1);
    }
  };
  const side = (x: number) => new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x, 0, 0);
  const [upper, lower] = r.flights;
  const halfway = lower.fromZ + (lower.toZ - lower.fromZ) / 2;
  face(
    [
      lower.toZ,
      halfway,
      lower.fromZ,
      upper.toZ,
      (upper.toZ + upper.fromZ) / 2,
      upper.fromZ,
      r.top.maxZ,
    ],
    (z) => townHallRampHeight(r.minX + 0.05, z - (z === r.top.maxZ ? 0.01 : 0)) ?? 0,
    side(r.minX),
    [0, 1]
  );
  const level = () => r.landingY;
  face(
    [r.top.minX, r.apron.minX],
    level,
    new THREE.Matrix4().setPosition(0, 0, r.top.maxZ),
    [1, 0]
  );
  face(
    [r.apron.minX, r.apron.maxX],
    level,
    new THREE.Matrix4().setPosition(0, 0, r.apron.maxZ),
    [1, 0]
  );
  face([r.top.maxZ, r.apron.maxZ], level, side(r.apron.minX), [0, 1]);
}
const KERB = '#ece8de';

const LAMP_IRON = '#35443c';

/**
 * The name board. endSquare fixes it to the beam of the porch, over the door, where nothing
 * stands in its way: on the wall behind it filled the space between the gable and the eaves.
 * It is as wide as its painting there, so no blank ends are left.
 */
export const TOWN_HALL_BOARD = END_SQUARE
  ? ({ y: 4.462, z: 6.18, halfWidth: 1.62, width: 3.24, height: 0.54 } as const)
  : ({ y: 6.42, z: 5.19, halfWidth: 2.45, width: 4.9, height: 0.66 } as const);

/** The bracket under the eaves, from its foot on the wall round to its nose: out and up. */
const SCROLL: readonly V2[] = [
  [0, 6.47],
  [0.055, 6.465],
  [0.095, 6.485],
  [0.115, 6.525],
  [0.115, 6.58],
  [0.13, 6.64],
  [0.17, 6.695],
  [0.235, 6.73],
  [0.32, 6.74],
  [0.41, 6.725],
  [0.48, 6.7],
  [0.54, 6.7],
  [0.58, 6.735],
  [0.59, 6.79],
  [0.565, 6.85],
];
/** Where its cap begins; the boards of the eaves are at 6.95. */
const CAP = 6.85;
function eavesScroll(m: HouseMesh, x: number) {
  const w = 0.085;
  const last = SCROLL.length - 1;
  const lean = SCROLL.map((_, i): V3 => {
    const [a, b] = [SCROLL[Math.max(0, i - 1)], SCROLL[Math.min(last, i + 1)]];
    return [0, a[0] - b[0], b[1] - a[1]];
  });
  for (let i = 0; i < last; i++) {
    const [[z0, y0], [z1, y1]] = [SCROLL[i], SCROLL[i + 1]];
    // What looks down is in the bracket's own shade.
    const shade = lean[i][1] < 0 && y1 - y0 < 0.03 ? 0.74 : 0.94;
    m.quad(
      [x - w, y0, z0],
      [x + w, y0, z0],
      [x + w, y1, z1],
      [x - w, y1, z1],
      DRESSED,
      shade,
      PLAIN,
      [lean[i], lean[i], lean[i + 1], lean[i + 1]]
    );
  }
  for (const side of [-1, 1]) {
    const outline = [[0, CAP], ...SCROLL].map(([z, y]) => new THREE.Vector2(-side * z, y));
    m.add(
      new THREE.ShapeGeometry(new THREE.Shape(outline))
        .rotateY((side * Math.PI) / 2)
        .translate(x + side * w, 0, 0),
      CHEEK,
      [PLAIN[0], PLAIN[1]]
    );
  }
  m.block(x - w - 0.02, x + w + 0.02, CAP, 6.955, 0.02, 0.63, DRESSED, 'kt', PLAIN);
}
const CHEEK = '#d2c8ae';
const COFFER = '#b9ae93';

/**
 * The cornice of endSquare: a string of stone, brackets that carry the eaves at an even beat all
 * the way round, a bed moulding behind them and a sunk panel in the boards between each two.
 * The model's crown moulding, 9 cm out at 6.85, disappears behind the bed.
 */
const BED: readonly V2[] = [
  [0.03, 6.77],
  [0.055, 6.785],
  [0.085, 6.8],
  [0.105, 6.825],
  [0.125, 6.84],
  [0.125, 6.955],
];
function cornice(m: HouseMesh, half: number) {
  const line = (z: number, y: number): [V3, V3] => [
    [-half - z, y, z],
    [half + z, y, z],
  ];
  BED.slice(1).forEach(([z1, y1], i) => {
    const [z0, y0] = BED[i];
    const [[a, b], [d, c]] = [line(z0, y0), line(z1, y1)];
    m.quad(a, b, c, d, DRESSED, i === 4 ? 0.94 : 0.8, PLAIN);
  });
  m.quad(...line(0, 6.77), line(0.03, 6.77)[1], line(0.03, 6.77)[0], DRESSED, 0.6, PLAIN);
  band(m, half - 0.02, 6.4, 6.46, 0.06);
  const count = 2 * Math.round(half / 0.75) + 1;
  // The last of each wall stand under the corner's own, a hand from the edge.
  const at = (k: number) => (half - 0.16) * ((2 * k) / (count - 1) - 1);
  for (let k = 0; k < count; k++) {
    eavesScroll(m, at(k));
    if (!k) continue;
    const [a, b] = [at(k - 1) + 0.17, at(k) - 0.17];
    m.quad([a, 6.944, 0.2], [b, 6.944, 0.2], [b, 6.944, 0.82], [a, 6.944, 0.82], COFFER, 1, PLAIN);
  }
}
/** The board's frame: a leaded top that throws the rain off, and ends that close it. */
function boardFrame(m: HouseMesh) {
  const { y, z, halfWidth: w, height } = TOWN_HALL_BOARD;
  // The front wall's own frame begins at the wall, 5 m out.
  const [back, front] = [z - 5.09, z - 5 + 0.142];
  const [low, top] = [y - height / 2 - 0.012, y + height / 2];
  for (const side of [-1, 1]) {
    const [a, b] = [side * (w + 0.012), side * (w + 0.062)];
    m.block(Math.min(a, b), Math.max(a, b), low, top, back, front, FRAME, 'k', PLAIN);
  }
  m.block(-w - 0.09, w + 0.09, top + 0.004, top + 0.04, back, front + 0.03, FRAME, 'k', PLAIN);
  m.block(-w - 0.11, w + 0.11, top + 0.04, top + 0.055, back, front + 0.05, LEAD, 'k', PLAIN);
}
const FRAME = '#2b3a3a';
const LEAD = '#6d7476';

/** The whole facing: four walls, their consoles, and the clock tower. */
export function townHallAshlar(): THREE.BufferGeometry {
  const m = new HouseMesh();
  for (const [i, { yaw, face, half, holes }] of [
    { yaw: 0, face: 5, half: 6, holes: FRONT },
    { yaw: Math.PI, face: 5, half: 6, holes: FRONT },
    { yaw: Math.PI / 2, face: 6, half: 5, holes: SIDE },
    { yaw: -Math.PI / 2, face: 6, half: 5, holes: SIDE },
  ].entries()) {
    const side = face === 6;
    m.frame.makeRotationY(yaw).multiply(new THREE.Matrix4().makeTranslation(0, 0, face));
    // The stone runs in behind the longer quoins, and stops short of the corner.
    const run = half - 0.42;
    base(m, run, !side, 20 + i * 40);
    coursed(m, run, 1.235, 5.4, holes, i * 0.7);
    coursed(m, run, 5.55, 5.55 + 4 * COURSE, [], i * 0.7 + 1.1);
    band(m, half - 0.02, 5.4, 5.53, 0.075);
    if (side) {
      band(m, half - 0.02, 1.125, 1.235, 0.12);
      for (const x of SIDE_WINDOWS) windowHead(m, x);
    }
    if (END_SQUARE) {
      cornice(m, half);
      if (yaw === 0) boardFrame(m);
    }
    // ART endSquare: the consoles and the lamp's rods go when it is on for good.
    const count = END_SQUARE ? 0 : Math.round((2 * half) / 0.62);
    for (let k = 0; k < count; k++) {
      const x = -half + ((k + 0.5) * 2 * half) / count;
      // The front carries the name board there instead.
      if (yaw === 0 && Math.abs(x) < TOWN_HALL_BOARD.halfWidth + 0.15) continue;
      eavesConsole(m, x);
    }
    if (yaw === 0 && !END_SQUARE) {
      // A second console beside the last of each row, so the board stands between pairs.
      for (const side of [-1, 1]) eavesConsole(m, side * (TOWN_HALL_BOARD.halfWidth + 0.17));
      // The board's lamp hangs from the eaves on three rods.
      for (const x of [-1.6, 0, 1.6]) {
        m.block(x - 0.014, x + 0.014, 6.76, 6.95, 0.686, 0.714, LAMP_IRON, 'bt', PLAIN);
        m.block(x - 0.05, x + 0.05, 6.93, 6.955, 0.65, 0.75, LAMP_IRON, 't', PLAIN);
      }
    }
    m.frame.makeRotationY(yaw).multiply(new THREE.Matrix4().makeTranslation(0, 0, 2));
    coursed(m, 1.86, 9.68, 10.08, []);
    // The round dial covers the stone behind it.
    coursed(m, 1.86, 10.29, 10.29 + 12 * 0.2867, [], 0.9);
  }
  if (END_SQUARE) {
    rampStone(m);
    schoolWalls(m);
  }
  return m.finish(new THREE.Matrix4())!;
}
