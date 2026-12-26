import * as THREE from 'three';
import { HALL_TRIM } from '../infrastructure/hallMasonry';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

/**
 * The lamp board on the hall side of each dock's wall (art entry B8), over the
 * dock's own signal lamp: a steel case of amber lamps saying what the bay is
 * doing. It stands in for the see-through panel that used to hang there.
 *
 * Shapes and dots only; `DockLampBoard.tsx` lights them. Dock frame, as
 * `dockIronwork.ts`: x across, y up, -z into the hall.
 */
export const DOCK_BOARD = {
  /** Between the door's track and the next column, at both docks. */
  x: -3.12,
  y: 3.22,
  /** The painted brick's face, less the dock frame's 2 m. */
  wall: -1.97,
  width: 1.5,
  height: 0.46,
  depth: 0.1,
  /** Lamps across and down, and the picture's pixels to each. */
  columns: 111,
  rows: 28,
  pixels: 6,
} as const;
/** The lit face, inside the case's rim. */
export const DOCK_BOARD_FACE = {
  width: 1.36,
  height: (1.36 * DOCK_BOARD.rows) / DOCK_BOARD.columns,
  z: DOCK_BOARD.wall - DOCK_BOARD.depth - 0.001,
} as const;

/** Five lamps wide and seven tall, a row to each number, its left lamp the high bit. */
const LETTERS: Readonly<Record<string, readonly number[]>> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 6, 8, 16, 31],
  '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
};

/** A line's lamps across: five to a letter, doubled or not, and one dark between two. */
const lineWidth = (line: string, wide: 1 | 2) => line.length * (5 * wide + 1) - 1;

/**
 * Which lamps are on, row by row from the top. The first line is the news:
 * twice as tall, and twice as wide where it fits, to be read from across the
 * hall. The second runs small beneath it.
 */
export function boardLamps(lines: readonly string[]): Uint8Array {
  const { columns, rows } = DOCK_BOARD;
  const lamps = new Uint8Array(columns * rows);
  const shown = lines.filter(Boolean).slice(0, 2);
  const tops = shown.length > 1 ? [2, 19] : [7];
  shown.forEach((line, i) => {
    const tall = i ? 1 : 2;
    const wide = i || lineWidth(line, 2) > columns - 2 ? 1 : 2;
    const left = Math.floor((columns - lineWidth(line, wide)) / 2);
    [...line].forEach((letter, k) => {
      const shape = LETTERS[letter];
      if (!shape) return;
      for (let row = 0; row < 7 * tall; row += 1)
        for (let bit = 0; bit < 5 * wide; bit += 1) {
          if (!(shape[Math.floor(row / tall)] & (16 >> Math.floor(bit / wide)))) continue;
          const x = left + k * (5 * wide + 1) + bit;
          if (x >= 0 && x < columns) lamps[(tops[i] + row) * columns + x] = 1;
        }
    });
  });
  return lamps;
}

const LIT = [255, 168, 34] as const;
const UNLIT = [46, 34, 22] as const;
const BOARD = [13, 13, 13] as const;

/** The board as a picture: a round lamp to every place, each with a little of its own light about it. */
export function paintBoard(lines: readonly string[], data: Uint8Array): void {
  const { columns, rows, pixels } = DOCK_BOARD;
  const lamps = boardLamps(lines);
  const width = columns * pixels;
  const height = rows * pixels;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const on = lamps[Math.floor(y / pixels) * columns + Math.floor(x / pixels)];
      const r = Math.hypot(
        ((x % pixels) + 0.5) / pixels - 0.5,
        ((y % pixels) + 0.5) / pixels - 0.5
      );
      const lamp = Math.min(1, Math.max(0, (0.46 - r) / 0.12));
      const lens = on ? LIT : UNLIT;
      // A picture's first row is its foot.
      const at = ((height - 1 - y) * width + x) * 4;
      for (let k = 0; k < 3; k += 1)
        data[at + k] = Math.round(
          BOARD[k] + (lens[k] - BOARD[k]) * lamp + (on ? (LIT[k] * (1 - lamp)) / 9 : 0)
        );
      data[at + 3] = 255;
    }
}

/** The steel case, its brackets and its conduit, added to the dock's other ironwork. */
export function addDockLampBoardCase(t: PlotGeometry): void {
  const B = DOCK_BOARD;
  const { coal, steel } = HALL_TRIM;
  const middle = B.wall - B.depth / 2;
  t.box([B.width - 0.05, B.height - 0.05, B.depth - 0.012], [B.x, B.y, middle + 0.004], coal);
  // A rolled rim proud of the lamps, deeper over the top to keep the daylight off them.
  const front = B.wall - B.depth;
  const rim = 0.045;
  for (const side of [-1, 1]) {
    t.rolled(
      [B.width, rim, side > 0 ? 0.15 : 0.07],
      [B.x, B.y + side * (B.height / 2 - rim / 2), front + (side > 0 ? 0.015 : 0.02)],
      steel,
      0.008
    );
    t.rolled(
      [rim, B.height - rim, 0.07],
      [B.x + side * (B.width / 2 - rim / 2), B.y, front + 0.02],
      steel,
      0.008
    );
    // Straps to the brick, over and under the case.
    const x = B.x + side * 0.52;
    t.box([0.05, B.height + 0.16, 0.012], [x, B.y, B.wall - 0.006], coal);
    for (const end of [-1, 1])
      t.add(
        new THREE.CylinderGeometry(0.011, 0.011, 0.014, 6)
          .rotateX(Math.PI / 2)
          .translate(x, B.y + end * (B.height / 2 + 0.05), B.wall - 0.016),
        steel
      );
  }
  // The feed comes up out of the signal lamp's box, close under it.
  t.add(
    new THREE.CylinderGeometry(0.013, 0.013, 0.13, 8).translate(
      B.x + 0.16,
      B.y - B.height / 2 - 0.045,
      B.wall - 0.02
    ),
    steel
  );
}
