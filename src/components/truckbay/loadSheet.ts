/**
 * THE GRAIN LORRY'S SHEET (art entry D6): wheat travels covered.
 *
 * Two arms turn about the middle of the body and carry a bar over it, and the
 * cloth comes off the roll at the headboard behind the bar. Shut, it lies over the
 * heap from the headboard to past the tailgate. The driver takes it off in the
 * yard, as he starts to back, and it stays off.
 *
 * In the body's own frame, as `tipperBody.ts`. One turn of the arms and one matrix
 * for the cloth: no vertex is written again as it moves.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { motorRun } from './dockServiceMotion';
import { TIPPER } from './grainTipMotion';
import type { LorryNow } from './lorryNow';
import { createLoadGeometry, TIPPER_BOARD } from './tipperBody';

/** The sheet's colour, also of the load seen from across the valley while it is shut. */
export const SHEET_COLOUR = '#3f4a45';
const SEAM = '#56625b';
const HEM = '#323b37';
const STEEL = '#9aa3a7';
const JOINT = '#434a4e';

const TOP = TIPPER.floorY + TIPPER.sideHeight;
const PIVOT = { y: TOP - 0.1, z: TIPPER_BOARD.z };
const RISE = 0.28;
const RUN = TIPPER.frontZ + 0.05 - PIVOT.z;
const REACH = Math.hypot(RISE, RUN);
/** The arms' slope at rest along the rail, forward and, the other way round, over the tail. */
const REST = Math.atan2(RISE, RUN);
const BAR = 0.025;
/** The arms stand clear of the boards and of the cloth's edge. */
const ARM_X = TIPPER.halfWidth + 0.1;
/** Where the cloth leaves the roll, and where the bar holds its end when it is shut. */
const ROLL = { y: TOP + 0.35, z: TIPPER.frontZ - 0.02 };
const SHUT = { y: PIVOT.y + RISE + BAR, z: PIVOT.z - RUN };
const LONG = Math.hypot(ROLL.y - SHUT.y, ROLL.z - SHUT.z);

const once = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};

/** Both arms and the bar between their ends, pointing along +z from the pivots. */
export const sheetArms = once(() => {
  const g = new PlotGeometry();
  for (const side of [-1, 1]) {
    g.beam([side * ARM_X, 0, 0], [side * ARM_X, 0, REACH], 0.04, STEEL);
    g.add(
      new THREE.CylinderGeometry(0.075, 0.075, 0.05, 14)
        .rotateZ(Math.PI / 2)
        .translate(side * (ARM_X - 0.01), 0, 0),
      JOINT
    );
  }
  g.add(
    new THREE.CylinderGeometry(BAR, BAR, 2 * ARM_X + 0.04, 10)
      .rotateZ(Math.PI / 2)
      .translate(0, 0, REACH),
    STEEL
  );
  const geometry = g.finish();
  geometry.name = 'load-sheet-arms';
  return geometry;
});

type Line = readonly (readonly [z: number, y: number])[];
/** Height of a line of points, rising in z, at `z`. */
const along = (line: Line, z: number): number => {
  let i = 1;
  while (i < line.length - 1 && line[i][0] < z) i += 1;
  const [[a, from], [b, to]] = [line[i - 1], line[i]];
  return from + (to - from) * Math.max(0, Math.min(1, (z - a) / (b - a)));
};

/** The cloth's middle: pulled tight from the roll over the top of the heap to the bar. */
function ridge(): Line {
  const load = createLoadGeometry();
  const at = load.getAttribute('position');
  const top = new Map<number, number>();
  for (let i = 0; i < at.count; i += 1)
    top.set(at.getZ(i), Math.max(top.get(at.getZ(i)) ?? 0, at.getY(i)));
  load.dispose();
  const points = [...top]
    // By the headboard the roll holds it up.
    .filter(([z]) => z < ROLL.z - 0.25)
    .map(([z, y]): [number, number] => [z, y + 0.03])
    .concat([
      [SHUT.z, SHUT.y],
      [ROLL.z, ROLL.y],
    ])
    .sort((a, b) => a[0] - b[0]);
  const tight: [number, number][] = [];
  for (const p of points) {
    for (;;) {
      const [a, b] = [tight[tight.length - 2], tight[tight.length - 1]];
      if (!a || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) break;
      tight.pop();
    }
    tight.push(p);
  }
  return tight;
}

const HALF = TIPPER.halfWidth + 0.072;
/** The cloth's edge lies on the side rails, and comes up to the roll and to the bar. */
const RAIL = TOP + 0.095;
const EDGE: Line = [
  [SHUT.z, SHUT.y],
  [TIPPER.tailZ, RAIL],
  [TIPPER.frontZ - 0.6, RAIL],
  [TIPPER.frontZ - 0.25, RAIL + 0.035],
  [ROLL.z, ROLL.y],
];
const ACROSS = 13;
const SEAMS = [0.25, 0.5, 0.75];
const THICK = 0.008;

/**
 * The cloth, shut. Its origin is where it leaves the roll, it runs back along -z,
 * and its heights are over the straight line from the roll to the bar, so that one
 * matrix (`poseSheet`) lays it, stretches it to the bar and draws it tight.
 */
export const sheetCloth = once(() => {
  const middle = ridge();
  const rows = [
    ...Array.from({ length: 25 }, (_, i) => i / 24),
    ...SEAMS.flatMap((s) => [s - 0.008, s + 0.008]),
  ].sort((a, b) => a - b);
  // One row more lies round the roll, one hangs down behind the bar, and one column more down each side.
  const columns = ACROSS + 2;
  const g = new PlotGeometry();
  for (const face of [1, -1]) {
    const position: number[] = [];
    const uv: number[] = [];
    const shade: THREE.Color[] = [];
    const [cloth, seam, hem] = [SHEET_COLOUR, SEAM, HEM].map((hex) =>
      new THREE.Color(hex).multiplyScalar(face > 0 ? 1 : 0.7)
    );
    for (let j = -1; j <= rows.length; j += 1) {
      const u = rows[Math.max(0, Math.min(j, rows.length - 1))];
      const z = ROLL.z + (SHUT.z - ROLL.z) * u;
      const line = ROLL.y + (SHUT.y - ROLL.y) * u;
      const hangs = j === rows.length;
      const sewn = SEAMS.includes(u);
      for (let i = 0; i < columns; i += 1) {
        const outer = i === 0 || i === columns - 1;
        const s = Math.max(-1, Math.min(1, ((i - 1) / (ACROSS - 1)) * 2 - 1));
        const edge = along(EDGE, z);
        let y = edge + (along(middle, z) - edge) * (1 - s * s) - line;
        // It is cloth: it ripples a little, and stands up where two breadths are sewn.
        y += 0.006 * (1 - s * s) * Math.sin(z * 7.1 + s * 5.3) * Math.cos(z * 3.3 - s * 4.1);
        if (sewn) y += 0.006;
        if (hangs) y -= 0.24;
        else if (j < 0) y -= 0.06;
        else if (outer) y -= 0.12;
        position.push(
          s * HALF + (outer ? s * 0.004 : 0),
          y - (face > 0 ? 0 : THICK),
          -u * LONG + (hangs ? -0.02 : j < 0 ? 0.07 : 0)
        );
        uv.push(s * HALF, u * LONG);
        shade.push(hangs || outer ? hem : sewn ? seam : cloth);
      }
    }
    const index: number[] = [];
    for (let j = 0; j <= rows.length; j += 1)
      for (let i = 0; i + 1 < columns; i += 1) {
        const a = j * columns + i;
        const [b, c, d] = [a + 1, a + columns, a + columns + 1];
        if (face > 0) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
      }
    const sheet = new THREE.BufferGeometry().setIndex(index);
    sheet.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sheet.computeVertexNormals();
    g.add(sheet, SHEET_COLOUR);
    const paint = sheet.getAttribute('color');
    shade.forEach((c, i) => paint.setXYZ(i, c.r, c.g, c.b));
  }
  const geometry = g.finish();
  geometry.name = 'load-sheet';
  return geometry;
});

/** Seconds the arms take from the tail to the headboard. */
export const SHEET_SECONDS = 8;
/** How far the sheet is over the load, 0..1, for what the lorry is seen to be at. */
export function sheetOver({ beat, since }: Pick<LorryNow, 'beat' | 'since'>): number {
  switch (beat) {
    case null:
    case 'docked':
    case 'leaving':
      return 0;
    case 'backing':
      return 1 - motorRun(since / SHEET_SECONDS);
    default:
      return 1;
  }
}

/** Turns the arms and lays the cloth from the roll to their bar. */
export function poseSheet(arms: THREE.Object3D, cloth: THREE.Object3D, over: number): void {
  const up = REST + over * (Math.PI - 2 * REST);
  arms.rotation.x = -up;
  const y = PIVOT.y + REACH * Math.sin(up) + BAR - ROLL.y;
  // At rest the bar lies in front of the roll: the few centimetres of cloth then stand on it.
  const z = Math.min(-0.01, PIVOT.z + REACH * Math.cos(up) - ROLL.z);
  // Off the heap it hangs in a straight line from the roll to the bar.
  const lifted = Math.min(1, (1 - over) / 0.45);
  const slack = 1 - 0.88 * lifted * lifted * (3 - 2 * lifted);
  cloth.matrix.set(1, 0, 0, 0, 0, slack, -y / LONG, ROLL.y, 0, 0, -z / LONG, ROLL.z, 0, 0, 0, 1);
  cloth.matrixWorldNeedsUpdate = true;
}
/** Where the arms are hung. */
export const SHEET_PIVOT = [0, PIVOT.y, PIVOT.z] as const;
