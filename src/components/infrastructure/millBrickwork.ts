/**
 * THE FRONTAGE'S PIERS, CORNERS AND FOOT (art step finBrick).
 *
 * One brick, one band and one stone foot run round the hall. At a corner both
 * walls' work goes on to the line where the two outer faces meet, and neither
 * draws the end the other covers, so nothing stands open or lies double.
 *
 * All in the frontage's own frame: x along the wall, y up, z out from the wall
 * line. `half` is half the wall's length.
 */
import * as THREE from 'three';
import { MILL_BRICK_SHEET } from '../../textures/millBrick';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { hash } from '../../utils/textureGenerator';
import { HALL_BRICK_TINT, HALL_TRIM, HALL_WALL } from './hallMasonry';

const { stone, ashlar, coal, copper, steel } = HALL_TRIM;
/** The bed between two foot stones, a finger back from their faces. */
const JOINT = '#6f665a';
const GAP = 0.009;
const BED = 0.014;

type Side = 1 | -1;
type Point = readonly [number, number, number];
/** A box's faces, in the order three builds them. */
const FACE = { right: 0, left: 1, top: 2, bottom: 3, front: 4, back: 5 } as const;

/** A box from corner to corner, without the faces nobody can see. */
function piece(from: Point, to: Point, hidden: readonly number[]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(to[0] - from[0], to[1] - from[1], to[2] - from[2]).translate(
    (from[0] + to[0]) / 2,
    (from[1] + to[1]) / 2,
    (from[2] + to[2]) / 2
  );
  g.setIndex(Array.from(g.index!.array).filter((_, i) => !hidden.includes(Math.floor(i / 6))));
  g.clearGroups();
  return g;
}

/** Where a pier stands: its brick's two edges, and which one is the building's corner. */
export interface Pier {
  readonly from: number;
  readonly to: number;
  readonly corner: Side | 0;
}
/** How far the piers' brick stands out from the wall line. */
export const PIER_FACE = 0.526;
/** Widths are odd numbers of headers, so a pier ends in the same joint left and right. */
export function pierAt(x: number, half: number): Pier {
  if (Math.abs(x) < half - 1) return { from: x - 0.66, to: x + 0.66, corner: 0 };
  const inner = Math.abs(x) - 0.775,
    outer = half + PIER_FACE;
  return x > 0 ? { from: inner, to: outer, corner: 1 } : { from: -outer, to: -inner, corner: -1 };
}

/** A course round a pier, `over` metres wider than its brick; at a corner it goes on to the other wall's. */
function course(
  t: PlotGeometry,
  at: Pier,
  half: number,
  y: readonly [number, number],
  z: readonly [number, number],
  over: number,
  colour: string
) {
  const from = at.corner === -1 ? -half - z[1] : at.from - over;
  const to = at.corner === 1 ? half + z[1] : at.to + over;
  const hidden = at.corner ? [at.corner === 1 ? FACE.right : FACE.left] : [];
  t.add(piece([from, y[0], z[0]], [to, y[1], z[1]], hidden), colour);
}

/** A course the whole length of a wall, and round to the next one. */
export function wallCourse(
  t: PlotGeometry,
  half: number,
  y: readonly [number, number],
  z: readonly [number, number],
  colour: string
) {
  const end = half + z[1];
  t.add(piece([-end, y[0], z[0]], [end, y[1], z[1]], [FACE.left, FACE.right]), colour);
}

const shade = new THREE.Color();
/**
 * One course of foot stones, each a shade of its own, over a darker bed.
 * `ends` says which of the two ends of the run can be seen.
 */
export function footStones(
  t: PlotGeometry,
  from: number,
  to: number,
  y: readonly [number, number],
  z: readonly [number, number],
  ends: { left?: boolean; right?: boolean } = {}
) {
  const front = z[1];
  const buried = [
    FACE.bottom,
    FACE.back,
    ...(ends.left ? [] : [FACE.left]),
    ...(ends.right ? [] : [FACE.right]),
  ];
  t.add(
    piece(
      [from + (ends.left ? BED : 0), y[0], z[0]],
      [to - (ends.right ? BED : 0), y[1] - BED, front - BED],
      buried
    ),
    JOINT
  );
  const count = Math.max(1, Math.round((to - from) / 0.72));
  const wide = (to - from) / count;
  const cuts = Array.from({ length: count + 1 }, (_, i) => from + i * wide);
  if (count > 2)
    for (let i = 1; i < count; i++)
      cuts[i] += (hash(from + 3.1 * i, y[0] * 9 + 1.7) - 0.5) * wide * 0.34;
  for (let i = 0; i < count; i++) {
    const [left, right] = [i === 0 && ends.left, i === count - 1 && ends.right];
    const hidden: number[] = [FACE.bottom, FACE.back];
    if (!left) hidden.push(FACE.left);
    if (!right) hidden.push(FACE.right);
    const tone = 0.93 + 0.15 * hash(cuts[i] * 7.3 + 11, y[0] * 5 + 3.3);
    shade.set(ashlar).multiplyScalar(tone);
    t.add(
      piece(
        [cuts[i] + (i ? GAP / 2 : 0), y[0], z[0]],
        [cuts[i + 1] - (i + 1 < count ? GAP / 2 : 0), y[1], front],
        hidden
      ),
      `#${shade.getHexString()}`
    );
  }
}

const u0 = MILL_BRICK_SHEET.header / 2 / MILL_BRICK_SHEET.width;
/**
 * English bond on a pier: a joint at both edges, and on the faces beside them
 * the headers where this one has stretchers, as bricks turn a corner.
 */
function bondPier(g: THREE.BufferGeometry, at: Pier, turned: boolean) {
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal'),
    uv = g.getAttribute('uv');
  const { width, height, header, courses } = MILL_BRICK_SHEET;
  const across = (Math.round((at.to - at.from) / header) * header) / width;
  for (let i = 0; i < p.count; i++) {
    const end = Math.sign(Math.round(n.getX(i)));
    const deep = (PIER_FACE - p.getZ(i)) / width;
    const along = (p.getX(i) - at.from) / (at.to - at.from);
    const lift = (end !== 0) === turned ? 0 : 1 / courses;
    uv.setXY(i, end ? u0 * end + deep * end : u0 + along * across, p.getY(i) / height + lift);
  }
}

/** Rainwater off the valley gutter: a cast pipe in the angle of each corner, on both dock faces. */
function downpipe(t: PlotGeometry, x: number) {
  const z = PIER_FACE + 0.094;
  const round = (r0: number, r1: number, from: number, to: number, sides = 8) =>
    t.add(
      new THREE.CylinderGeometry(r1, r0, to - from, sides, 1).translate(x, (from + to) / 2, z),
      coal
    );
  round(0.058, 0.058, 0.2, 19.6);
  for (const y of [0.9, 3.6, 6.3, 9, 11.7, 14.4, 17.1]) round(0.077, 0.077, y, y + 0.11);
  // The hopper under the capital, and the shoe over its gully.
  round(0.07, 0.17, 19.5, 19.82, 4);
  round(0.19, 0.19, 19.82, 20.0, 4);
  t.beam([x, 0.26, z], [x, 0.09, z + 0.13], 0.1, coal);
  t.box([0.34, 0.03, 0.34], [x, 0.012, z + 0.2], coal);
}

/**
 * One pier: brick, foot, bands, strips, cap and its lamps. Call what it returns
 * once the frontage has laid its brick, to bond this pier's own.
 */
export function pierWork(
  b: PlotGeometry,
  t: PlotGeometry,
  lit: PlotGeometry,
  x: number,
  half: number,
  eave: number,
  dock: boolean
): () => void {
  const at = pierAt(x, half);
  const { corner } = at;
  const outerEnd = corner === 1 ? FACE.right : FACE.left;
  // In two lengths, met behind the middle band: each has its own lamp at its head,
  // and the lamp's wash is laid from the head of a length to its foot. The back
  // shows from the hall, through the glass.
  const bricks = [
    [0.84, 8.85],
    [8.85, eave],
  ].map(([y0, y1]) => {
    const body = piece(
      [at.from, y0, 0.136],
      [at.to, y1, PIER_FACE],
      [FACE.top, FACE.bottom, ...(corner ? [outerEnd] : [])]
    );
    b.add(body, corner ? HALL_BRICK_TINT.corner : HALL_BRICK_TINT.pier);
    return body;
  });

  // The foot: two courses of stone, the lower one level with the walls'.
  const foot = HALL_WALL.foot.height;
  for (const [y0, y1, z1] of [
    [0, foot, 0.55],
    [foot, 0.85, 0.538],
  ] as const) {
    const over = z1 - PIER_FACE + 0.05;
    footStones(
      t,
      corner === -1 ? -half - z1 : at.from - over,
      corner === 1 ? half + z1 : at.to + over,
      [y0, y1],
      [0.092, z1],
      { left: corner !== -1, right: corner !== 1 }
    );
  }
  for (const y of [1, 8.85, 16.54, 20.27, 21.96]) {
    const depth = y < 3 ? 0.52 : 1.06;
    course(t, at, half, [y - 0.13, y + 0.13], [0.105, 0.105 + depth], 0.13, stone);
    course(t, at, half, [y - 0.2455, y - 0.1305], [0.101, 0.101 + depth * 0.9], 0.065, ashlar);
  }
  // Pale strips from the first band up to the capital. A corner's own edge stays brick.
  for (const s of [-1, 1] as const) {
    if (s === corner) continue;
    const edge = s === 1 ? at.to : at.from;
    t.box([0.104, 19.06, 0.106], [edge - s * (corner ? 0.122 : 0.104), 10.66, 0.567], ashlar);
    t.box([0.162, 2.83, 0.267], [edge - s * 0.13, 18.392, 0.695], stone);
  }
  if (corner && dock) downpipe(t, corner * (half + 0.24));
  course(t, at, half, [22.074, 22.386], [-0.11, 1.27], 0.21, coal);
  course(t, at, half, [22.3755, 22.5865], [-0.017, 1.153], 0.11, copper);
  t.box([0.76, 0.18, 0.49], [x, 20.053, 0.789], coal);
  lit.box([0.68, 0.106, 0.18], [x, 19.934, 0.853], stone);
  t.box([0.683, 0.268, 0.426], [x, 8.5, 0.698], steel);
  lit.box([0.562, 0.095, 0.215], [x, 8.351, 0.766], stone);
  return () => bricks.forEach((body) => bondPier(body, at, !dock));
}
