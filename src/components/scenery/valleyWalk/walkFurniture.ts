/**
 * The valley walk's own things (art entry E9). Gates, stiles and benches are wood and
 * join the world's one joinery mesh (`createWorldRealm`). Everything painted, the
 * fingerposts with their words and the striped poles at the zebra, is one more mesh:
 * the joinery's stone finish drew hairlines across the arms.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  GATE_LEAF,
  leafSide,
  VALLEY_ZEBRA,
  WALK_BEACONS,
  WALK_BEARING_YAW,
  WALK_BENCHES,
  WALK_BOARDS,
  WALK_GATES,
  WALK_POSTS,
  type WalkBearing,
} from '../../../constants/valleyWalk';
import type { GardenPlot } from '../../garden/gardenPlot';
import { PlotGeometry } from '../../../utils/authoredPlotGeometry';
import { createColorDataTexture, getTexture } from '../../../utils/textureGenerator';
import {
  createStampSheet,
  ink,
  stampGrain,
  stampText,
  stampTextWidth,
} from '../../../textures/millStamps';
import { MAP, onMap, paintWalkMap } from './walkMap';

type Ground = (x: number, z: number) => number;
type V3 = [number, number, number];

const CREAM = '#efe8d6';
const TAR = '#262b29';
const GREEN = '#1d4a39';
/** Weathered, pale oak: a field gate, not a park bench. */
const GATE_OAK = '#8a765c';
const OAK_DARK = '#6d5b45';

/** An arm: how tall and thick, its letters, and where the first one sits on the post. */
export const ARM = {
  height: 0.17,
  thick: 0.034,
  capital: 0.088,
  tip: 0.1,
  margin: 0.06,
  top: 2.32,
  pitch: 0.2,
} as const;
const TRACKING = 0.1;
const POST_RADIUS = 0.052;
/** The grain of the mill's mark goes before every word, so the walk is known by it. */
const GRAIN = 1.25;

const letters = (word: string) => (GRAIN + stampTextWidth(word, TRACKING)) * ARM.capital;
/** Length of the square part of an arm, from the post's middle to where the point begins. */
export const armLength = (word: string) => POST_RADIUS + letters(word) + ARM.margin * 2;

interface ArmPlace {
  readonly word: string;
  readonly at: V3;
  readonly yaw: number;
}
const armPlaces = (ground: Ground): ArmPlace[] =>
  WALK_POSTS.flatMap(({ x, z, arms }) =>
    arms.map(([bearing, word]: readonly [WalkBearing, string], i) => ({
      word,
      at: [x, ground(x, z) + ARM.top - i * ARM.pitch, z] as V3,
      yaw: WALK_BEARING_YAW[bearing],
    }))
  );

/** A board along +z from the post's middle, its end cut to a point. */
function armBoard(length: number) {
  const h = ARM.height / 2;
  const shape = new THREE.Shape([
    new THREE.Vector2(0, -h),
    new THREE.Vector2(length, -h),
    new THREE.Vector2(length + ARM.tip, 0),
    new THREE.Vector2(length, h),
    new THREE.Vector2(0, h),
  ]);
  return new THREE.ExtrudeGeometry(shape, { depth: ARM.thick, bevelEnabled: false })
    .translate(0, 0, -ARM.thick / 2)
    .rotateY(-Math.PI / 2);
}

function fingerposts(b: PlotGeometry, ground: Ground) {
  for (const { x, z, arms, already } of WALK_POSTS) {
    if (already) continue;
    const y = ground(x, z);
    const turned = (
      top: number,
      bottom: number,
      height: number,
      middle: number,
      hue: string,
      open = false // its ends are inside its neighbours
    ) =>
      b.add(
        new THREE.CylinderGeometry(top, bottom, height, 8, 1, open).translate(x, y + middle, z),
        hue
      );
    turned(0.075, 0.095, 0.34, 0.15, TAR);
    turned(POST_RADIUS, 0.062, 2.2, 1.42, CREAM, true);
    const lowest = ARM.top - (arms.length - 1) * ARM.pitch - 0.14;
    for (const at of [lowest, ARM.top + 0.13]) turned(0.07, 0.07, 0.035, at, GREEN);
    turned(0.012, 0.062, 0.12, ARM.top + 0.21, GREEN, true);
  }
  for (const { word, at, yaw } of armPlaces(ground))
    b.add(
      armBoard(armLength(word))
        .rotateY(yaw)
        .translate(...at),
      CREAM
    );
}

/** One gate, open, with the stile beside it and the rails that close the line. */
function gateway(b: GardenPlot, gate: (typeof WALK_GATES)[number], ground: Ground) {
  const { x, stile, hinge, rails } = gate;
  const y = ground(x, stile);
  const stake = (z: number, height: number, width: number, at = x) => {
    b.box([width, height, width], [at, y + height / 2 - 0.05, z], OAK_DARK);
    b.add(
      new THREE.ConeGeometry(width * 0.78, 0.07, 4)
        .rotateY(Math.PI / 4)
        .translate(at, y + height - 0.015, z),
      GATE_OAK
    );
  };
  for (const z of gate.gate) stake(z, 1.32, 0.17);
  // The leaf: five bars, two stiles and a brace, hooked back along the path.
  const leaf = hinge + leafSide(gate.gate, hinge) * 0.06;
  const [near, far] = [x + 0.12, x + GATE_LEAF];
  for (const h of [0.2, 0.38, 0.57, 0.79, 1.06])
    b.box([far - near, 0.085, 0.03], [(near + far) / 2, y + h, leaf], GATE_OAK);
  b.box([0.085, 1.12, 0.065], [near, y + 0.65, leaf], GATE_OAK);
  b.box([0.075, 1.02, 0.06], [far, y + 0.62, leaf], GATE_OAK);
  b.beam(
    [near, y + 0.24, leaf + 0.02],
    [(near + far) / 2 + 0.25, y + 1.04, leaf + 0.02],
    0.055,
    GATE_OAK
  );
  for (const h of [0.38, 0.95]) b.box([0.26, 0.05, 0.075], [x + 0.17, y + h, leaf], TAR);
  // The stile: two posts, one tall for a hand, three rails and two steps through them.
  stake(stile - 0.48, 1.12, 0.13);
  stake(stile + 0.42, 1.55, 0.13);
  for (const h of [0.42, 0.68, 0.94]) b.box([0.05, 0.1, 0.94], [x, y + h, stile - 0.03], GATE_OAK);
  for (const [z, h] of [
    [stile - 0.2, 0.3],
    [stile + 0.14, 0.54],
  ] as const) {
    b.box([0.98, 0.055, 0.21], [x, y + h, z], GATE_OAK);
    for (const side of [-1, 1])
      b.box([0.09, h, 0.13], [x + side * 0.4, y + h / 2 - 0.03, z], OAK_DARK);
  }
  for (const [from, to] of rails) {
    const n = Math.max(1, Math.round((to - from) / 1.9));
    for (let i = 0; i <= n; i++) {
      const z = from + ((to - from) * i) / n;
      if (!(gate.gate as readonly number[]).includes(z)) stake(z, 1.1, 0.12);
    }
    for (const h of [0.36, 0.64, 0.92])
      b.box([0.045, 0.1, to - from], [x - 0.05, y + h, (from + to) / 2], GATE_OAK);
  }
}

const POLE = { bands: 7, band: 0.3, radius: 0.045 } as const;
const GLOBE_Y = POLE.bands * POLE.band + 0.13;

/** What of the walk is wood and iron, for the world's joinery mesh. */
export function addWalkFurniture(
  b: GardenPlot,
  ground: Ground,
  bench: (b: GardenPlot, x: number, z: number, yaw: number, ground: Ground) => void
) {
  for (const gate of WALK_GATES) gateway(b, gate, ground);
  for (const { x, z, yaw } of WALK_BENCHES) bench(b, x, z, yaw, ground);
}

function beaconPoles(b: PlotGeometry, ground: Ground) {
  for (const [x, z] of WALK_BEACONS)
    for (let i = 0; i < POLE.bands; i++)
      b.add(
        new THREE.CylinderGeometry(POLE.radius, POLE.radius, POLE.band, 10).translate(
          x,
          ground(x, z) + (i + 0.5) * POLE.band,
          z
        ),
        i % 2 ? '#e9e6dc' : TAR
      );
}

/** The amber globes on the striped poles. */
export function beaconGlobes(ground: Ground) {
  const globes = WALK_BEACONS.map(([x, z]) =>
    new THREE.SphereGeometry(0.15, 16, 12).translate(x, ground(x, z) + GLOBE_Y, z)
  );
  const whole = mergeGeometries(globes)!;
  globes.forEach((g) => g.dispose());
  return whole;
}

// ---------------------------------------------------------------------------
// The letters
// ---------------------------------------------------------------------------

const WORDS = [...new Set(WALK_POSTS.flatMap((p) => p.arms.map(([, word]) => word)))].sort();
/** Sheet pixels to the metre: 2 mm to a pixel. */
const SCALE = 500;
const ROW = Math.ceil(ARM.height * SCALE) + 6;
const COLUMN = Math.ceil(Math.max(...WORDS.map(letters)) * SCALE) + 12;
/**
 * The words, a white row that everything plain is painted from, and the boards' map
 * under them.
 */
const MAP_TOP = (Math.ceil(WORDS.length / 2) + 1) * ROW;
const SHEET = { width: Math.max(COLUMN * 2, MAP.width), height: MAP_TOP + MAP.height } as const;
const BLANK = [0.5, 1 - (MAP_TOP - ROW / 2) / SHEET.height] as const;

/** Dark green letters on white, which the arm's own cream multiplies. */
export function paintLetters() {
  const sheet = createStampSheet(SHEET.width, SHEET.height);
  const green = ink(GREEN);
  WORDS.forEach((word, i) => {
    const middle = (i % 2) * COLUMN + COLUMN / 2;
    const cap = ARM.capital * SCALE;
    const top = Math.floor(i / 2) * ROW + (ROW - cap) / 2;
    const left = middle - (letters(word) * SCALE) / 2;
    stampGrain(sheet, left + cap * 0.36, top - cap * 0.08, cap * 1.16, green);
    stampText(sheet, word, middle + (GRAIN * cap) / 2, top, cap, green, TRACKING);
  });
  paintWalkMap(sheet, 0, MAP_TOP);
  return sheet;
}

export const walkLetteringMap = () =>
  getTexture('valley-walk-lettering', () => {
    const { data, width, height } = paintLetters();
    const map = createColorDataTexture(data, width, height);
    map.anisotropy = 8;
    return map;
  });

/** Both faces of every arm: a word each, reading left to right whichever way it points. */
function lettering(ground: Ground) {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const { word, at, yaw } of armPlaces(ground)) {
    const cell = WORDS.indexOf(word);
    const width = letters(word) + 0.012;
    const middle = POST_RADIUS + ARM.margin + letters(word) / 2;
    const h = ARM.height / 2;
    const u = ((cell % 2) * COLUMN + COLUMN / 2) / SHEET.width;
    const du = (width * SCALE) / 2 / SHEET.width;
    const top = 1 - (Math.floor(cell / 2) * ROW + (ROW - ARM.height * SCALE) / 2) / SHEET.height;
    const dv = (ARM.height * SCALE) / SHEET.height;
    // The face looking along the arm's +x, then the one looking the other way.
    for (const face of [1, -1]) {
      const base = position.length / 3;
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        // Seen from +x, the arm's +z is on the left.
        v.set(face * (ARM.thick / 2 + 0.003), b * h, middle - (face * a * width) / 2);
        v.applyAxisAngle(up, yaw);
        position.push(v.x + at[0], v.y + at[1], v.z + at[2]);
        v.set(face, 0, 0).applyAxisAngle(up, yaw);
        normal.push(v.x, v.y, v.z);
        uv.push(u + a * du, b > 0 ? top : top - dv);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** A board's face: 1.3 m wide, its middle 1.3 m up, in reach of a chair. */
const BOARD = { width: 1.3, height: (1.3 * MAP.height) / MAP.width, middle: 1.3 } as const;

/** What of a board is plain paint, then its map: `faces` keep their own places on the sheet. */
function boards(b: PlotGeometry, ground: Ground) {
  const faces: THREE.BufferGeometry[] = [];
  const { width, height, middle } = BOARD;
  for (const { x, z, yaw } of WALK_BOARDS) {
    const stand = (g: THREE.BufferGeometry) => g.rotateY(yaw).translate(x, ground(x, z), z);
    const box = (size: V3, at: V3, hue: string) =>
      b.add(stand(new THREE.BoxGeometry(...size).translate(...at)), hue);
    const top = middle + height / 2;
    for (const side of [-1, 1]) {
      const at = side * (width / 2 + 0.045);
      box([0.09, top + 0.12, 0.09], [at, (top + 0.12) / 2 - 0.06, 0], GREEN);
      box([0.13, 0.26, 0.13], [at, 0.08, 0], TAR);
    }
    box([width, height, 0.045], [0, middle, 0], GREEN);
    // A little roof, to keep the rain off the paint.
    for (const side of [-1, 1])
      b.add(
        stand(
          new THREE.BoxGeometry(width + 0.34, 0.03, 0.19)
            .translate(0, 0, 0.085)
            .rotateX(0.5)
            .rotateY(side > 0 ? 0 : Math.PI)
            .translate(0, top + 0.13, 0)
        ),
        GREEN
      );
    const face = new THREE.PlaneGeometry(width, height).translate(0, middle, 0.0265);
    const uv = face.getAttribute('uv');
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (uv.getX(i) * MAP.width) / SHEET.width,
        1 - (MAP_TOP + (1 - uv.getY(i)) * MAP.height) / SHEET.height
      );
    faces.push(stand(face));
    // You are here.
    const [px, py] = onMap(x, z);
    const here: V3 = [
      (px / MAP.width - 0.5) * width,
      middle + (0.5 - py / MAP.height) * height,
      0.029,
    ];
    for (const [radius, off, hue] of [
      [0.021, 0, '#f4eedd'],
      [0.015, 0.002, '#c2321f'],
    ] as const)
      b.add(
        stand(new THREE.CircleGeometry(radius, 16).translate(here[0], here[1], here[2] + off)),
        hue
      );
  }
  return faces;
}

/** The fingerposts with their words, the boards and the striped poles: one mesh, one material. */
export function walkPaint(ground: Ground): THREE.BufferGeometry {
  const b = new PlotGeometry();
  fingerposts(b, ground);
  beaconPoles(b, ground);
  const faces = boards(b, ground);
  for (const part of b.parts) {
    const uv = part.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...BLANK);
  }
  b.add(lettering(ground), CREAM);
  for (const face of faces) b.add(face, '#ffffff');
  const whole = b.finish({ keepIndices: true });
  whole.computeBoundingSphere();
  return whole;
}

// ---------------------------------------------------------------------------
// The zebra over the valley road
// ---------------------------------------------------------------------------

/** Bars between the road's edge lines, and a broken give-way line a metre before them each way. */
export function valleyZebra(): THREE.BufferGeometry {
  const { minX, maxX, z, halfWidth } = VALLEY_ZEBRA;
  const position: number[] = [];
  const index: number[] = [];
  const bar = (x0: number, x1: number, z0: number, z1: number) => {
    const at = position.length / 3;
    position.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const from = minX + 0.9;
  const n = 12;
  const pitch = (maxX - 0.9 - from) / (n - 0.5);
  for (let i = 0; i < n; i++)
    bar(from + i * pitch, from + (i + 0.5) * pitch, z - halfWidth, z + halfWidth);
  for (const side of [-1, 1])
    for (let x = from; x < maxX - 1.2; x += 0.9) {
      const line = z + side * (halfWidth + 1);
      bar(x, x + 0.6, line - 0.1, line + 0.1);
    }
  const g = new THREE.BufferGeometry();
  const count = position.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      Array.from({ length: count * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)),
      3
    )
  );
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(
      Array.from({ length: count * 2 }, (_, i) => position[Math.floor(i / 2) * 3 + (i % 2) * 2]),
      2
    )
  );
  g.setIndex(index);
  return g;
}

/** The side road's white paint with this zebra's in the same draw. */
export function withValleyZebra(white: THREE.BufferGeometry): THREE.BufferGeometry {
  const zebra = valleyZebra();
  const whole = mergeGeometries([white, zebra]);
  if (!whole) throw new Error('The zebra and the road paint carry different attributes');
  white.dispose();
  zebra.dispose();
  whole.computeBoundingSphere();
  whole.computeBoundingBox();
  return whole;
}
