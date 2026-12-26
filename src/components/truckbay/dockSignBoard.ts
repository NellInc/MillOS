/**
 * THE NAME OF EACH DOCK, WHERE THE YARD CAN READ IT (art step endYard).
 *
 * The board hung on the wall behind the truck canopy: from the road the canopy's edge
 * covered its lower line, from above its roof did. Here it stands on the canopy's front
 * edge, as a goods station's name does, on four iron legs with stays behind, and three
 * swan-necked lamps hang over it. Whoever comes along the hall's wall sees that board from
 * its edge, so the canopy's two ends carry the dock's number, as the wall does.
 *
 * In the dock's own frame: x along the wall, y up, z out into the yard from the dock line.
 */
import * as THREE from 'three';
import { DOCK_CANOPY } from '../../constants/dockLoading';
import { MILL_LIVERY } from '../../constants/millLivery';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { DOCK_CANOPY_IRON } from './dockCanopyIron';
import { millSignGeometry, type SignSpec } from './millSigns';
import { LAMP_IRON, swanNeck } from './swanNeck';

const IRON = LAMP_IRON;

const board = (title: string, under: string): SignSpec => ({
  width: 6.9,
  height: 1.48,
  depth: 0.14,
  lift: 0.016,
  lines: [
    { text: title, height: 0.63, y: 0.2, spacing: 100 },
    { text: under, height: 0.25, y: -0.41, colour: MILL_LIVERY.gold, spacing: 150 },
  ],
  badges: { radius: 0.34, x: 2.82 },
});
export const DOCK_ROOF_BOARD = {
  shipping: board('SHIPPING', 'DOCK 1 · OUTBOUND'),
  receiving: board('RECEIVING', 'DOCK 2 · INBOUND'),
} as const;

/** The board's middle: so far over the zinc that neither its edge nor a pigeon on it hides a word. */
export const DOCK_ROOF_SIGN_AT = {
  y: 6.66 + DOCK_ROOF_BOARD.shipping.height / 2,
  z: DOCK_CANOPY.u + DOCK_CANOPY.modelOffsetU + DOCK_CANOPY_IRON.front - 0.56,
} as const;

const plain = (text: string, width: number, height: number, capitals: number): SignSpec => ({
  width,
  height,
  depth: 0.1,
  lines: [{ text, height: capitals, y: 0, spacing: 90 }],
});
/** On the wall over the door, as wide as the shelter under it and clear of the wall's lamp. */
export const DOCK_NUMBER = {
  shipping: plain('DOCK 1 · OUTBOUND', 4.9, 0.8, 0.31),
  receiving: plain('DOCK 2 · INBOUND', 4.9, 0.8, 0.31),
} as const;
/** Across each end of the canopy, over the edge board: which dock this is, for whoever walks along the wall. */
export const DOCK_END_BOARD = {
  shipping: plain('DOCK 1', 2.9, 0.86, 0.48),
  receiving: plain('DOCK 2', 2.9, 0.86, 0.48),
} as const;

/** The lamps' glasses, out in front of the board and over its head. */
export const DOCK_ROOF_LAMPS: readonly (readonly [number, number, number])[] = [-2.15, 0, 2.15].map(
  (x) => [x, DOCK_ROOF_SIGN_AT.y + 0.98, DOCK_ROOF_SIGN_AT.z + 0.72] as const
);

/** Board, legs, stays and lamps of one dock in one painted mesh. */
export function dockRoofSignGeometry(dock: 'shipping' | 'receiving'): THREE.BufferGeometry {
  const spec = DOCK_ROOF_BOARD[dock];
  const { y, z } = DOCK_ROOF_SIGN_AT;
  const g = new PlotGeometry();
  const roof = DOCK_CANOPY_IRON.lip.y - 0.02;
  const back = z - spec.depth / 2;
  for (const x of [-2.8, -0.95, 0.95, 2.8]) {
    g.box([0.07, y + 0.5 - roof, 0.05], [x, (y + 0.5 + roof) / 2, back - 0.026], IRON);
    g.box([0.22, 0.03, 0.22], [x, roof + 0.035, back - 0.03], IRON);
    g.beam([x, y + 0.42, back - 0.04], [x, roof + 0.13, back - 1.35], 0.045, IRON);
    g.box([0.2, 0.03, 0.2], [x, roof + 0.11, back - 1.35], IRON);
  }
  for (const dy of [-0.38, 0.38]) g.box([5.9, 0.07, 0.04], [0, y + dy, back - 0.02], IRON);
  for (const at of DOCK_ROOF_LAMPS) {
    // Up from the head of the board, then over it.
    const foot = y + spec.height / 2 - 0.05;
    g.box([0.05, at[1] - foot + 0.06, 0.04], [at[0], (at[1] + foot) / 2, z - 0.01], IRON);
    swanNeck(g, at, at[2] - z - 0.01);
  }
  // The end boards hang on the roof's edge by two straps each.
  const middle = DOCK_CANOPY.u + DOCK_CANOPY.modelOffsetU;
  const ends = [-1, 1].map((side) => {
    const x = side * (DOCK_CANOPY_IRON.half + 0.09);
    for (const along of [-1.1, 1.1])
      g.box(
        [0.06, 0.5, 0.07],
        [x - side * 0.06, DOCK_CANOPY_IRON.top - 0.12, middle + along],
        IRON
      );
    return millSignGeometry(DOCK_END_BOARD[dock])
      .rotateY((side * Math.PI) / 2)
      .translate(x, DOCK_CANOPY_IRON.top + 0.04, middle);
  });
  const iron = g.finish({ keepIndices: true });
  const enamel = millSignGeometry(spec).translate(0, y, z);
  const whole = new PlotGeometry();
  whole.parts.push(iron, enamel, ...ends);
  const made = whole.finish({ keepIndices: true });
  made.name = `dock-roof-sign-${dock}`;
  return made;
}
