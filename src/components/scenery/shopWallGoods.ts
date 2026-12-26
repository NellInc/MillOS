/**
 * WHAT HANGS AND STANDS ON THE PETROL SHOP'S YARD WALL (art entry F13): words on the
 * notice board's three papers, and cans behind the front of the drinks machine. All of
 * it is laid into the forecourt's own painted batch; the board and the machine
 * themselves are boxes of `createStationDetailLayout`.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { strokedLetters } from '../yardLife/plateLetters';

const INK = '#25302c';
const RED = '#a8321f';
const GREEN = '#1d5a49';
const CREAM = '#ece1c8';
const STEEL = '#b9c0bd';

/** The board's middle: over the ice chest, clear of the drinks machine and of the old pump. */
export const NOTICE_BOARD = { x: -13.2, y: 1.72 } as const;
/** Its papers, about that middle: x, y, width and height. */
export const NOTICE_SHEETS = [
  [-0.35, 0.02, 0.3, 0.4],
  [0, -0.05, 0.28, 0.32],
  [0.35, 0.06, 0.3, 0.36],
] as const;
/** Faces of the papers and of the machine's front. Both look toward -z. */
const PAPER_Z = -5.0335;
const FRONT_Z = -5.8105;

/** Lines of each paper, from its top: words, height, how far down, ink. */
const NOTICES: readonly (readonly (readonly [string, number, number, string])[])[] = [
  [
    ['VILLAGE', 0.04, 0.07, GREEN],
    ['DANCE', 0.058, 0.14, RED],
    ['SATURDAY', 0.031, 0.225, INK],
    ['TOWN HALL', 0.028, 0.28, INK],
    ['ALL WELCOME', 0.022, 0.335, INK],
  ],
  [
    ['LOST', 0.058, 0.07, RED],
    ['GREY CAT', 0.032, 0.15, INK],
    ['WHITE FEET', 0.025, 0.205, INK],
    ['ASK INSIDE', 0.025, 0.255, INK],
  ],
  [
    ['FARM', 0.045, 0.07, GREEN],
    ['EGGS', 0.058, 0.145, GREEN],
    ['\u00a32.00', 0.045, 0.235, RED],
    ['FOR SIX', 0.026, 0.305, INK],
  ],
];

/** The front of the machine: the window's middle and size, as the layout has it. */
const WINDOW = { x: -9.67, y: 1.2, wide: 0.56, high: 1.05 } as const;
const CANS = ['#b3261e', '#e8dfc8', '#2f7a45', '#d9862b', '#28598f'] as const;

export function addShopWallGoods(g: Pick<PlotGeometry, 'add' | 'box'>) {
  const words = (text: string, height: number, x: number, y: number, z: number, colour: string) =>
    g.add(strokedLetters(text, height, 0.8).rotateY(Math.PI).translate(x, y, z), colour);

  NOTICE_SHEETS.forEach(([dx, dy, , high], i) => {
    const x = NOTICE_BOARD.x + dx;
    const top = NOTICE_BOARD.y + dy + high / 2;
    // A drawing pin at the head of each.
    g.box([0.016, 0.016, 0.012], [x, top - 0.018, PAPER_Z], RED);
    for (const [text, height, down, ink] of NOTICES[i])
      words(text, height, x, top - down, PAPER_Z, ink);
  });

  // A frame round the machine's window, proud of the door, with the shelves inside it.
  const { x, y, wide, high } = WINDOW;
  const [deep, bar] = [0.066, 0.034];
  const z = FRONT_Z - deep / 2;
  for (const side of [-1, 1]) {
    g.box([bar, high + bar, deep], [x + (side * wide) / 2, y, z], STEEL);
    g.box([wide - bar, bar, deep], [x, y + (side * high) / 2, z], STEEL);
  }
  const [rows, across] = [4, 6];
  const step = (high - bar) / rows;
  for (let row = 0; row < rows; row++) {
    const foot = y - high / 2 + bar / 2 + row * step;
    if (row) g.box([wide - bar, 0.014, deep - 0.008], [x, foot + 0.003, z + 0.004], '#6d7674');
    for (let i = 0; i < across; i++) {
      // One kind of can to every two places; one place is sold out.
      if (row === 2 && i === 4) continue;
      const cx = x + (i - (across - 1) / 2) * 0.086;
      const can = CANS[(row * 2 + (i >> 1)) % CANS.length];
      const at = (geometry: THREE.BufferGeometry, up: number) =>
        geometry.translate(cx, foot + 0.01 + up, FRONT_Z - 0.026);
      g.add(at(new THREE.CylinderGeometry(0.031, 0.031, 0.118, 10, 1, true), 0.064), can);
      g.add(
        at(new THREE.CylinderGeometry(0.0318, 0.0318, 0.034, 10, 1, true), 0.064),
        can === CANS[1] ? RED : CREAM
      );
      g.add(at(new THREE.CylinderGeometry(0.025, 0.031, 0.012, 10), 0.129), STEEL);
    }
  }
  words('COLD DRINKS', 0.09, -9.55, 1.824, FRONT_Z - 0.002, CREAM);
  // Keys, and what a can costs.
  for (let i = 0; i < 12; i++)
    g.box(
      [0.03, 0.022, 0.006],
      [-9.24 + ((i % 3) - 1) * 0.048, 1.45 - Math.floor(i / 3) * 0.04, FRONT_Z - 0.0085],
      CREAM
    );
  g.box([0.15, 0.07, 0.004], [-9.24, 1.57, FRONT_Z - 0.0075], '#9cc3a4');
  words('\u00a31.20', 0.04, -9.24, 1.18, FRONT_Z - 0.0085, CREAM);
}
