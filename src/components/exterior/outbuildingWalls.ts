/**
 * Blank walls round the yard (art entry finYard), dressed as the back of a yard building is:
 * a brick foot, high windows with sills, a door under a hood, gutter and downpipe with a green
 * run below it, a vent, a meter box, a hose reel or a lamp, weeds along the foot.
 *
 * Everything goes in the building's own merged craft mesh, so it costs no draw. A wall is
 * given by its left end seen from outside, and what is on it by metres along, up and out.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Size = readonly [along: number, high: number, deep: number];

const BRICK = ['#8a4b39', '#94533f', '#7e4434', '#8f4f3a', '#86463a'];
const MORTAR = '#6f5a4e';
const FRAME = '#d9d2bf';
const GLASS = '#26343a';
const GLASS_LIGHT = '#53676c';
const SILL = '#a39f94';
const IRON = '#2b3335';
const DOOR = '#345a4b';
const DOOR_LOW = '#2c4d40';
const ZINC = '#929c9f';
/** Under the lip of a board. */
const SHADE = '#3e5159';
const MOSS = '#5d6b48';
/** The office's stucco as the game draws it. */
const STUCCO = '#a99f8c';
const WEEDS = ['#4d6b34', '#5f7d3c', '#3f5a2e'];

/** A wall's own frame: `left` end on the ground, facing `yaw` (0 is +z). */
function wallFrame(g: PlotGeometry, left: readonly [number, number], yaw: number) {
  const along = [Math.cos(yaw), -Math.sin(yaw)];
  const out = [Math.sin(yaw), Math.cos(yaw)];
  const at = (s: number, y: number, o: number): [number, number, number] => [
    left[0] + along[0] * s + out[0] * o,
    y,
    left[1] + along[1] * s + out[1] * o,
  ];
  return {
    at,
    yaw,
    box: (size: Size, s: number, y: number, o: number, colour: string) =>
      g.box(size, at(s, y, o), colour, yaw),
    add: (geometry: THREE.BufferGeometry, s: number, y: number, o: number, colour: string) =>
      g.add(geometry.rotateY(yaw).translate(...at(s, y, o)), colour),
  };
}
type Wall = ReturnType<typeof wallFrame>;

/** One window's glass, for whoever lights it (`litOfficePanes.ts`). */
export interface Pane {
  /** The glass's middle and which way it looks, in the building's own frame. */
  readonly at: [number, number, number];
  readonly yaw: number;
  readonly wide: number;
  readonly high: number;
  /** How much of it the blind covers, from the top. */
  readonly blind: number;
}
let listed: Pane[] | null = null;
/** The windows one of the walls below has, without its shapes. */
export function panesOf(walls: () => void): readonly Pane[] {
  const list: Pane[] = (listed = []);
  walls();
  listed = null;
  return list;
}

/** A brick with its joint: 215 mm by 65 in a 10 mm bed. */
const STRETCHER = 0.225;

/** Courses of brick to `high`, each half a brick on from the one below, broken where the door stands. */
function brickFoot(w: Wall, wide: number, high: number, gap?: readonly [number, number]) {
  const rows = Math.round(high / 0.075);
  const course = high / rows;
  const runs = gap
    ? [
        [0, gap[0]],
        [gap[1], wide],
      ]
    : [[0, wide]];
  for (const [a, b] of runs) {
    if (b - a < 0.1) continue;
    w.box([b - a, high, 0.045], (a + b) / 2, high / 2, 0.0225, MORTAR);
    for (let row = 0; row < rows; row++)
      for (let i = 0, from = a; from < b - 0.02; i++) {
        const to = Math.min(b, a + (i + (row % 2 ? 0.5 : 1)) * STRETCHER);
        // What is left over at a corner goes to the brick beside it.
        const end = b - to < 0.06 ? b : to;
        w.add(
          new THREE.PlaneGeometry(end - from - 0.01, course - 0.01),
          (from + end) / 2,
          (row + 0.5) * course,
          0.055,
          BRICK[(row * 7 + i * 5 + ((i * row) % 4)) % BRICK.length]
        );
        from = end;
      }
    w.box([b - a + 0.02, 0.06, 0.12], (a + b) / 2, high + 0.03, 0.06, SILL);
  }
}

/** Glass stands 5 cm out: before the stucco model's own face and before the boards. */
function window(w: Wall, s: number, y: number, wide: number, high: number, blind = 0) {
  listed?.push({ at: w.at(s, y, 0), yaw: w.yaw, wide, high, blind });
  w.box([wide, high, 0.06], s, y, 0.032, GLASS);
  // A paler pane or two, where the sky stands in it, and a blind part-way down.
  w.add(
    new THREE.PlaneGeometry(wide * 0.46, high * 0.3),
    s - wide * 0.24,
    y + high * 0.3,
    0.066,
    GLASS_LIGHT
  );
  if (blind)
    w.add(
      new THREE.PlaneGeometry(wide - 0.06, high * blind),
      s,
      y + (high * (1 - blind)) / 2,
      0.07,
      '#c9bfa4'
    );
  for (const side of [-1, 1]) {
    w.box([0.09, high + 0.16, 0.12], s + side * (wide / 2 + 0.035), y, 0.06, FRAME);
    w.box([wide + 0.16, 0.09, 0.12], s, y + side * (high / 2 + 0.035), 0.06, FRAME);
  }
  w.box([0.045, high, 0.05], s, y, 0.065, FRAME);
  w.box([wide, 0.045, 0.05], s, y + high * 0.12, 0.065, FRAME);
  w.box([wide + 0.34, 0.08, 0.22], s, y - high / 2 - 0.12, 0.11, SILL);
}

function door(w: Wall, s: number, floor: number, lens?: PlotGeometry) {
  w.box([1.24, 0.12, 0.7], s, 0.06, 0.35, SILL);
  w.box([0.96, 2.06, 0.05], s, floor + 1.03, 0.03, DOOR);
  for (const y of [0.56, 1.5])
    w.box([0.7, y < 1 ? 0.7 : 0.62, 0.014], s, floor + y, 0.058, DOOR_LOW);
  for (const side of [-1, 1]) w.box([0.1, 2.2, 0.11], s + side * 0.53, floor + 1.06, 0.055, FRAME);
  w.box([1.16, 0.1, 0.11], s, floor + 2.13, 0.055, FRAME);
  w.box([0.05, 0.16, 0.03], s + 0.38, floor + 1.04, 0.07, ZINC);
  // A sheet hood on two brackets.
  w.add(new THREE.BoxGeometry(1.5, 0.04, 0.66).rotateX(0.2), s, floor + 2.44, 0.32, IRON);
  for (const side of [-1, 1])
    w.add(
      new THREE.BoxGeometry(0.04, 0.5, 0.04).rotateX(0.8),
      s + side * 0.62,
      floor + 2.24,
      0.2,
      IRON
    );
  w.box([0.16, 0.22, 0.12], s + 0.92, floor + 1.96, 0.08, IRON);
  if (lens) lens.box([0.1, 0.12, 0.02], w.at(s + 0.92, floor + 1.93, 0.15), '#ffe6ba');
}

/** A half-round gutter's front along the eave, one downpipe, and what has run down the wall. */
function rainwater(
  w: Wall,
  wide: number,
  eave: number,
  s: number,
  foot: number,
  wall: string,
  face = 0.034
) {
  w.box([wide + 0.1, 0.13, 0.15], wide / 2, eave, 0.09, IRON);
  w.box([0.22, 0.22, 0.2], s, eave - 0.16, 0.12, IRON);
  w.add(
    new THREE.CylinderGeometry(0.05, 0.05, eave - 0.45, 8),
    s,
    (eave - 0.45) / 2 + 0.22,
    0.13,
    IRON
  );
  for (let y = 0.9; y < eave - 0.5; y += 1.7) w.box([0.2, 0.05, 0.12], s, y, 0.09, IRON);
  w.add(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8).rotateX(1), s, 0.16, 0.2, IRON);
  // The joint has wept: ragged green runs beside the pipe that thin out as they climb.
  const green = new THREE.Color(MOSS);
  const bare = new THREE.Color(wall);
  for (const [ds, broad, high] of [
    [0.13, 0.2, 2.3],
    [0.24, 0.16, 1.5],
    [-0.13, 0.17, 1.8],
    [0.36, 0.13, 1.05],
    [-0.25, 0.12, 1.2],
  ]) {
    const run = new THREE.PlaneGeometry(broad, high - foot, 1, 2).translate(
      0,
      (high + foot) / 2,
      0
    );
    const at = run.getAttribute('position');
    // Narrower and paler with height, down to the wall's own colour at the top.
    const up = Array.from({ length: at.count }, (_, i) => (at.getY(i) - foot) / (high - foot));
    up.forEach((t, i) => at.setX(i, at.getX(i) * (1 - 0.6 * t)));
    w.add(run, s + ds, 0, face, MOSS);
    const paint = run.getAttribute('color');
    const mix = new THREE.Color();
    up.forEach((t, i) => {
      mix.copy(green).lerp(bare, 0.25 + 0.75 * t);
      paint.setXYZ(i, mix.r, mix.g, mix.b);
    });
  }
}

function vent(w: Wall, s: number, y: number, wide = 0.72, high = 0.56) {
  w.box([wide + 0.1, high + 0.1, 0.05], s, y, 0.025, FRAME);
  w.box([wide, high, 0.02], s, y, 0.045, IRON);
  const slats = Math.round(high / 0.1);
  for (let i = 0; i < slats; i++)
    w.add(
      new THREE.BoxGeometry(wide, 0.014, 0.09).rotateX(0.7),
      s,
      y - high / 2 + ((i + 0.5) * high) / slats,
      0.07,
      ZINC
    );
}

function meter(w: Wall, s: number, eave: number) {
  w.box([0.46, 0.62, 0.2], s, 1.42, 0.16, '#bcc2bf');
  w.box([0.38, 0.54, 0.012], s, 1.42, 0.266, '#a9b0ae');
  w.box([0.2, 0.13, 0.014], s, 1.55, 0.274, IRON);
  w.add(
    new THREE.CylinderGeometry(0.022, 0.022, eave - 1.75, 6),
    s - 0.12,
    (eave + 1.75) / 2,
    0.08,
    ZINC
  );
  w.add(new THREE.CylinderGeometry(0.03, 0.03, 1.12, 6), s + 0.1, 0.56, 0.12, IRON);
}

/** Dock, nettle and grass in the crack between wall and ground, where feet do not go. */
function weeds(
  w: Wall,
  wide: number,
  count: number,
  clear: readonly (readonly [number, number])[]
) {
  for (let i = 0; i < count; i++) {
    const s = 0.2 + ((i * 0.618034 + 0.11) % 1) * (wide - 0.4);
    if (clear.some(([a, b]) => s > a && s < b)) continue;
    const high = 0.16 + ((i * 0.37) % 1) * 0.3;
    for (let blade = 0; blade < 4; blade++) {
      const lean = (blade - 1.5) * 0.32;
      w.add(
        new THREE.ConeGeometry(0.05, high * (1 - 0.12 * blade), 3, 1, true)
          .translate(0, high / 2, 0)
          .rotateZ(lean)
          .rotateY(i + blade),
        s + blade * 0.045,
        0,
        0.16,
        WEEDS[(i + blade) % 3]
      );
    }
  }
}

/** The office on the lawn: its west wall (10 m by 7) and its back, both plain beige. */
export function addSmallOfficeWalls(g: PlotGeometry): void {
  const [x, z, eave] = [7.01, 4.95, 6.82];
  // Seen from the west the wall's left end is the back corner.
  const west = wallFrame(g, [-x, -z], -Math.PI / 2);
  const wide = 2 * z;
  brickFoot(west, wide, 0.9, [5.35, 6.65]);
  west.box([wide, 0.16, 0.06], wide / 2, 3.45, 0.03, SILL);
  window(west, 2.0, 4.95, 1.5, 1.3, 0.35);
  window(west, 5.0, 4.95, 1.5, 1.3);
  window(west, 8.0, 4.95, 1.5, 1.3, 0.6);
  window(west, 2.0, 2.15, 1.7, 1.2);
  door(west, 6, 0.12);
  meter(west, 8.55, 3.4);
  vent(west, 3.9, 2.55);
  rainwater(west, wide, eave, 9.5, 0.96, STUCCO);
  weeds(west, wide, 16, [[5.2, 6.8]]);

  const back = wallFrame(g, [x, -z], Math.PI);
  brickFoot(back, 2 * x, 0.9);
  back.box([2 * x, 0.16, 0.06], x, 3.45, 0.03, SILL);
  // The model has three tall windows of its own up here, 2.1 m wide about s 3.95, 7 and 10.05.
  // ART endYard: the four that ran under them go when endYard is on for good.
  if (artOn('endYard')) {
    window(back, 1.5, 4.95, 1.3, 1.3);
    window(back, 12.5, 4.95, 1.3, 1.3, 0.4);
  } else
    for (const [i, s] of [2.2, 5.4, 8.6, 11.8].entries())
      window(back, s, 4.95, 1.5, 1.3, i % 2 ? 0.4 : 0);
  for (const s of [2.2, 11.8]) window(back, s, 2.15, 1.7, 1.2, 0.25);
  vent(back, 7, 2.3, 1.1, 0.8);
  rainwater(back, 2 * x, eave, 13.5, 0.96, STUCCO);
  weeds(back, 2 * x, 20, []);
}

/** The security office: weather-boarded on the three sides nobody dressed, over a brick foot. */
export function addSecurityOfficeWalls(g: PlotGeometry, lens: PlotGeometry): void {
  const boards = (w: Wall, wide: number, gap?: readonly [number, number, number]) => {
    const lap = 0.21;
    for (let i = 0; i < 14; i++) {
      const y = 0.92 + i * lap;
      const tone = ['#6b838c', '#64798a', '#5f7680', '#687f86'][(i * 3) % 4];
      // A board's face, leaning out at the foot, and the lip that throws its line of shade.
      const plank = (a: number, b: number) => {
        const mid = (a + b) / 2;
        w.add(new THREE.PlaneGeometry(b - a, lap + 0.02).rotateX(-0.09), mid, y, 0.041, tone);
        const lip = new THREE.PlaneGeometry(b - a, 0.022).rotateX(Math.PI / 2);
        w.add(lip, mid, y - lap / 2 - 0.0096, 0.0405, SHADE);
      };
      if (gap && y < gap[2]) {
        plank(0.09, gap[0]);
        plank(gap[1], wide - 0.09);
      } else plank(0.09, wide - 0.09);
    }
  };
  // The back, which the yard sees.
  const back = wallFrame(g, [3, -2.5], Math.PI);
  brickFoot(back, 6, 0.75, [3.85, 5.05]);
  boards(back, 6, [3.85, 5.05, 2.2]);
  window(back, 1.25, 2.95, 1.05, 0.72, 0.4);
  window(back, 2.85, 2.95, 1.05, 0.72);
  door(back, 4.45, 0.12, lens);
  meter(back, 2.05, 3.8);
  rainwater(back, 6, 3.83, 0.42, 0.81, '#64798a', 0.06);
  weeds(back, 6, 11, [[3.7, 5.2]]);
  const west = wallFrame(g, [-3, -2.5], -Math.PI / 2);
  brickFoot(west, 5, 0.75);
  boards(west, 5);
  window(west, 1.5, 2.95, 1.05, 0.72);
  vent(west, 3.6, 2.7);
  rainwater(west, 5, 3.83, 4.55, 0.81, '#64798a', 0.06);
  weeds(west, 5, 9, []);
  // The door's side has its door, canopy and lamp already; only the wall behind them is bare.
  const east = wallFrame(g, [3, 2.5], Math.PI / 2);
  brickFoot(east, 5, 0.75, [1.18, 2.62]);
  boards(east, 5, [1.18, 2.62, 2.62]);
  window(east, 3.85, 2.95, 1.05, 0.72, 0.5);
}
