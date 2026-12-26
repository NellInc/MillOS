/**
 * The machines' plates and signs, drawn sharp (art entry B10).
 *
 * `machineDecalAtlas.ts` packs every placard into a square 128 px cell with
 * letters stretched from a 5 x 7 bitmap: a pack line's plate, 0.47 m long, got
 * 128 px across and read as a staircase. Here each cell has the shape of the
 * plate it lands on, so a letter is drawn undistorted, and it has at least one
 * texel per 1.3 mm of a hall plate. One picture and one draw, as before.
 *
 * Same cell numbers and the same words as the old atlas; only the rectangles
 * differ, and `plateRect` hands them to `machineDecals.ts`.
 *
 * No React, no DOM: the startup bake paints it on a worker, in the old atlas's
 * place (`startupTextureRecipes.ts`).
 */
import * as THREE from 'three';
import { floorOn } from '../../constants/floorFinish';
import { createColorDataTexture, getTexture } from '../../utils/textureGenerator';
import {
  type CellRect,
  disc,
  ink,
  PlateCell,
  polygon,
  roundedRectangle,
} from './engravedLettering';

export const PLATE_ATLAS_W = 2048;
export const PLATE_ATLAS_H = 1024;
/** Clear gutter round each cell, in pixels, so small mips do not mix neighbours. */
const PAD = 8;
/**
 * The dial's needle is drawn by the placard shader in the cell's own
 * coordinates, which assume the old atlas's gutter of 6 px in 128.
 */
const DIAL_PAD = 12;

const BRASS = ink('#bda573');
const BRASS_LIT = ink('#dcc794');
const BRASS_SHADE = ink('#8a7448');
const PLATE = ink('#1d3031');
const PLATE_LINE = ink('#4d6460');
const LETTER = ink('#f3e7ce');
const SCREW = ink('#8f979a');
const SCREW_LIT = ink('#c3c9ca');
const SCREW_SLOT = ink('#2c3335');
const YELLOW = ink('#f0c419');
const BLACK = ink('#181c1e');
const WHITE = ink('#eef2f3');
const RED = ink('#c0392b');
const DIAL_INK = ink('#242923');
const DIAL_PAPER = ink('#ded8be');

interface Cell extends CellRect {
  /** Width over height of the plate this cell is stretched onto. */
  readonly aspect: number;
  readonly pad?: number;
  readonly draw: (cell: PlateCell) => void;
}

/** A slotted cheese-head screw, lit from above. `turn` sets the slot. */
function screw(cell: PlateCell, x: number, y: number, r: number, turn: number): void {
  const box = [x - r * 1.2, y - r * 1.2, x + r * 1.2, y + r * 1.2] as const;
  cell.paint(disc(x, y, r * 1.14), BLACK, box);
  cell.paint(disc(x, y, r), SCREW, box);
  cell.paint(disc(x - r * 0.12, y + r * 0.2, r * 0.62), SCREW_LIT, box);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  cell.paint(
    (px, py) => {
      const across = Math.abs((px - x) * s - (py - y) * c);
      return Math.max(across - r * 0.15, Math.hypot(px - x, py - y) - r * 0.94);
    },
    SCREW_SLOT,
    box
  );
}

/** The engraved plate itself: brass rim with a lit top edge, a fine line, four screws. */
function plateBlank(cell: PlateCell): void {
  const { aspect } = cell;
  const least = Math.min(1, aspect);
  const outline = roundedRectangle(aspect / 2, 0.5, aspect, 1, least * 0.07);
  const rim = least * 0.045;
  cell.plate(outline, BRASS);
  // Bevel: the top edge catches the light and the bottom one turns away from it.
  const edge = (x: number, y: number) => Math.abs(outline(x, y) + rim * 0.3) - rim * 0.3;
  cell.paint((x, y) => Math.max(edge(x, y), 1 - rim * 1.6 - y), BRASS_LIT);
  cell.paint((x, y) => Math.max(edge(x, y), y - rim * 1.6), BRASS_SHADE);
  cell.paint((x, y) => outline(x, y) + rim, PLATE);
  cell.paint((x, y) => Math.abs(outline(x, y) + rim * 2) - least * 0.005, PLATE_LINE);
  const inset = least * 0.14;
  const r = least * 0.043;
  [
    [inset, inset, 0.5],
    [aspect - inset, inset, 2.2],
    [inset, 1 - inset, 1.3],
    [aspect - inset, 1 - inset, 0.15],
  ].forEach(([x, y, turn]) => screw(cell, x, y, r, turn));
}

/** A tall plate: the kind of machine as a caption, its number across the width. */
const identity = (heading: string, name: string) => (cell: PlateCell) => {
  const { aspect } = cell;
  plateBlank(cell);
  cell.text(heading, aspect / 2, 0.69, 0.125, LETTER, { stroke: 0.18 });
  cell.text(name, aspect / 2, 0.2, 0.44, LETTER, { stroke: 0.2, maxWidth: aspect * 0.72 });
};

/** A long low plate: one line of tall letters, where a caption over a name left both too small. */
const oneLine = (words: string) => (cell: PlateCell) => {
  plateBlank(cell);
  cell.text(words, cell.aspect / 2, 0.225, 0.55, LETTER, {
    stroke: 0.19,
    maxWidth: cell.aspect - 0.52,
  });
};

/** Warning triangle with rounded corners and a black band inside its edge. */
const warning = (glyph: (cell: PlateCell) => void) => (cell: PlateCell) => {
  const corners = [
    [0.09, 0.11],
    [0.91, 0.11],
    [0.5, 0.875],
  ] as const;
  const outline = polygon(corners, 0.05);
  cell.plate(outline, BLACK);
  cell.paint((x, y) => outline(x, y) + 0.05, YELLOW);
  glyph(cell);
};

function hazard(cell: PlateCell): void {
  cell.plate(() => -1, YELLOW);
  // The same stripe count as the old cell, cut at 45 degrees on a 10:1 band.
  const turns = 27 / cell.aspect;
  cell.paint((x, y) => {
    const t = x * turns + y * 2.7;
    const f = t - Math.floor(t);
    return (Math.abs(f - 0.75) - 0.25) / Math.hypot(turns, 2.7);
  }, BLACK);
}

function dial(cell: PlateCell): void {
  cell.plate(disc(0.5, 0.5, 0.47), DIAL_INK);
  cell.paint(disc(0.5, 0.5, 0.445), DIAL_PAPER);
  // Zero is lower left, fifty is at the top, one hundred is lower right.
  for (let tick = 0; tick <= 20; tick += 1) {
    const angle = Math.PI * (1.25 - (tick / 20) * 1.5);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const long = tick % 5 === 0;
    const from = long ? 0.315 : 0.355;
    const half = long ? 0.0085 : 0.006;
    cell.paint((x, y) => {
      const along = (x - 0.5) * c + (y - 0.5) * s;
      const across = Math.abs((x - 0.5) * s - (y - 0.5) * c);
      return Math.max(across - half, from - along, along - 0.405);
    }, DIAL_INK);
  }
  const small = { stroke: 0.19 };
  cell.text('0', 0.315, 0.235, 0.08, DIAL_INK, small);
  cell.text('50', 0.5, 0.735, 0.08, DIAL_INK, small);
  cell.text('100', 0.67, 0.235, 0.08, DIAL_INK, small);
  cell.text('LOAD %', 0.5, 0.345, 0.066, DIAL_INK, small);
}

const at = (
  x: number,
  y: number,
  w: number,
  h: number,
  aspect: number,
  draw: Cell['draw'],
  pad?: number
): Cell => ({ x, y, w, h, aspect, draw, pad });

/** Real plate shapes, width over height, as `machineDecals.ts` and the install scales set them. */
const MILL = 1.02 / 1.6;
const SILO = (0.45 * (12 / 4.5)) / (0.14 * 2);
const SIFTER = 0.82 / 0.26;
const PACKER = 0.78 / 0.26;

/** An open hand, fingers up: four fingers, a thumb and a palm (finger tips x, y; half width). */
const FINGERS = [
  [0.405, 0.665, 0.029],
  [0.473, 0.725, 0.031],
  [0.543, 0.715, 0.031],
  [0.609, 0.65, 0.027],
] as const;
/** Distance to a stroke with round ends. */
const stroke =
  (ax: number, ay: number, bx: number, by: number, half: number) => (x: number, y: number) => {
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) - half;
  };
/** The sign on the packers' doors means "don't reach in". Its circle was empty. */
const HAND_ON_SIGN = floorOn(8);

const roundel = (cell: PlateCell) => {
  cell.plate(disc(0.5, 0.5, 0.47), RED);
  cell.paint(disc(0.5, 0.5, 0.37), WHITE);
  if (HAND_ON_SIGN) {
    cell.paint(roundedRectangle(0.507, 0.385, 0.235, 0.25, 0.075), BLACK);
    FINGERS.forEach(([x, y, half], i) =>
      cell.paint(stroke(0.424 + i * 0.0555, 0.44, x, y, half), BLACK)
    );
    cell.paint(stroke(0.44, 0.33, 0.315, 0.49, 0.031), BLACK);
  }
  cell.paint(
    (x, y) =>
      Math.max(
        Math.abs((x - 0.5 + (y - 0.5)) * Math.SQRT1_2) - 0.055,
        Math.hypot(x - 0.5, y - 0.5) - 0.4
      ),
    RED
  );
};

/** In the old atlas's cell order (`DECAL_CELL`). */
const CELLS: readonly Cell[] = [
  at(1024, 640, 1024, 64, 10, hazard),
  at(
    1792,
    0,
    256,
    256,
    1,
    warning((cell) => {
      cell.paint(
        polygon(
          [
            [0.462, 0.375],
            [0.538, 0.375],
            [0.553, 0.63],
            [0.447, 0.63],
          ],
          0.012
        ),
        BLACK
      );
      cell.paint(disc(0.5, 0.265, 0.052), BLACK);
    })
  ),
  at(1792, 256, 256, 256, 1, roundel),
  at(1536, 704, 256, 256, 1, (cell) => {
    cell.plate(roundedRectangle(0.5, 0.5, 1, 1, 0.12), ink('#1f2a2e'));
    cell.paint(roundedRectangle(0.38, 0.5, 0.44, 0.18, 0.01), WHITE);
    cell.paint(
      polygon([
        [0.55, 0.22],
        [0.88, 0.5],
        [0.55, 0.78],
      ]),
      WHITE
    );
  }),
  at(1536, 512, 512, 128, 4, (cell) => {
    plateBlank(cell);
    // A blank serial plate: three stamped lines, no words that could be read.
    for (const [y, from, to] of [
      [0.72, 0.5, 2.9],
      [0.5, 0.5, 3.4],
      [0.28, 0.5, 2.2],
    ])
      cell.paint(roundedRectangle((from + to) / 2, y, to - from, 0.055, 0.0275), LETTER);
  }),
  at(1280, 704, 256, 256, 1, dial, DIAL_PAD),
  at(1792, 704, 256, 256, 1, (cell) => {
    cell.plate(disc(0.5, 0.5, 0.42), WHITE);
    cell.paint(disc(0.5, 0.5, 0.34), RED);
    cell.paint(roundedRectangle(0.5, 0.5, 0.1, 0.56, 0.01), WHITE);
    cell.paint(roundedRectangle(0.5, 0.5, 0.56, 0.1, 0.01), WHITE);
  }),
  at(
    1024,
    704,
    256,
    256,
    1,
    warning((cell) =>
      cell.paint(
        polygon([
          [0.44, 0.17],
          [0.61, 0.47],
          [0.515, 0.47],
          [0.575, 0.68],
          [0.4, 0.41],
          [0.5, 0.41],
        ]),
        BLACK
      )
    )
  ),
  ...['101', '102', '103', '104'].map((name, i) =>
    at(i * 320, 0, 320, 512, MILL, identity('R.M.', name))
  ),
  ...['ALPHA', 'BETA', 'GAMMA', 'DELTA'].map((name, i) =>
    at(1280, i * 128, 512, 128, SILO, oneLine(`SILO ${name}`))
  ),
  at(1024, 512, 512, 128, SILO, oneLine('SILO EPSILON')),
  ...['A', 'B', 'C'].map((name, i) =>
    at(0, 512 + i * 168, 512, 168, SIFTER, oneLine(`SIFTER ${name}`))
  ),
  ...['LINE 1', 'LINE 2', 'LINE 3'].map((name, i) =>
    at(512, 512 + i * 168, 512, 168, PACKER, oneLine(`PACK ${name}`))
  ),
];

export const PLATE_CELLS: readonly Readonly<CellRect & { aspect: number }>[] = CELLS;

/** Where a cell lies in the picture: left, bottom, width, height, each 0 to 1. */
export function plateRect(cell: number): readonly [number, number, number, number] {
  const { x, y, w, h } = CELLS[cell];
  return [x / PLATE_ATLAS_W, y / PLATE_ATLAS_H, w / PLATE_ATLAS_W, h / PLATE_ATLAS_H];
}

function build(): THREE.DataTexture {
  const data = new Uint8Array(PLATE_ATLAS_W * PLATE_ATLAS_H * 4);
  for (const cell of CELLS) {
    cell.draw(new PlateCell(data, PLATE_ATLAS_W, cell, cell.pad ?? PAD, cell.aspect));
  }
  const texture = createColorDataTexture(data, PLATE_ATLAS_W, PLATE_ATLAS_H);
  texture.name = 'machine-plate-atlas';
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** 2048 x 1024, 8 MiB before mips. Built once, on first use. */
export function getMachinePlateAtlas(): THREE.DataTexture {
  return getTexture(HAND_ON_SIGN ? 'machine-plate-atlas-v2' : 'machine-plate-atlas-v1', build);
}
