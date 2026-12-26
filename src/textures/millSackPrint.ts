import * as THREE from 'three';
import { artOn } from '../runtime/artSwitches';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../utils/textureGenerator';
import {
  PAPER_MARGIN,
  SACK_TAPE,
  sackPaper,
  type PaperField,
  type SackPanel,
} from './millSackPaper';
import { printMipmaps } from './printMipmaps';
import {
  createStampSheet,
  fillBlock,
  ink,
  MARK_ASPECT,
  stampGrain,
  stampMark,
  stampText,
  stampTextWidth,
  stampWordmark,
  WORDMARK_ASPECT,
  type Ink,
  type StampSheet,
} from './millStamps';

/**
 * THE MILLOS SACK'S PRINT.
 *
 * One sheet carries every face of the mill's four printed sacks, drawn at a
 * single scale in metres: the broad face, the long side and the sewn end of
 * each. A sack anywhere in the game reads its own faces from here
 * (`utils/millSack.ts`), so the print fits each side, is never stretched, and
 * needs no second mesh for the ink.
 *
 * The mark, the lettering and the paper are the same on all four; only the
 * band, and what it says, changes with the product. The band runs right round
 * the sack, as it does on a printed tube. Semolina is sold as cornmeal (D-102).
 *
 * What a full sack does to its paper is in `millSackPaper.ts`. This sheet takes
 * its shade, its rubbed ridges and its flour from there, and the relief sheet
 * (`getMillSackRelief`) its folds, so that ink and light agree on every crease.
 */
export const MILL_SACK_PRODUCTS = ['strong', 'community', 'cornmeal', 'bran'] as const;
export type MillSackProduct = (typeof MILL_SACK_PRODUCTS)[number];

/** The filled sack lying flat, in metres: 25 kg of flour in a sewn paper sack. */
export const MILL_SACK = { width: 0.55, height: 0.25, length: 1 } as const;

const PRODUCT_PRINT: Record<
  MillSackProduct,
  { readonly name: string; readonly kind: string; readonly band: Ink; readonly onBand: Ink }
> = {
  strong: {
    name: 'STRONG WHITE',
    kind: 'BREAD FLOUR',
    band: ink('#1c5f68'),
    onBand: ink('#f3ead6'),
  },
  community: {
    name: 'COMMUNITY',
    kind: 'ALL-PURPOSE FLOUR',
    band: ink('#a2432d'),
    onBand: ink('#f5ead5'),
  },
  cornmeal: {
    name: 'CORNMEAL',
    kind: 'MILLED MAIZE',
    band: ink('#d79a2b'),
    onBand: ink('#3a2a12'),
  },
  bran: { name: 'WHEAT BRAN', kind: 'MILL FEED', band: ink('#6f5638'), onBand: ink('#f2e7d0') },
};

/** Sheet pixels to the metre: 1.5 mm to a pixel. */
export const SACK_PRINT_SCALE = 676;
const GUTTER = 8;
const px = (metres: number) => Math.round(metres * SACK_PRINT_SCALE);
const FACE = { width: px(MILL_SACK.width), height: px(MILL_SACK.length) };
const SIDE = { width: px(MILL_SACK.length), height: px(MILL_SACK.height) };
const END = { width: px(MILL_SACK.width), height: px(MILL_SACK.height) };
const ENDS_X = GUTTER + SIDE.width + GUTTER * 2;
const SIDES_Y = GUTTER + FACE.height + GUTTER * 2;

export const SACK_SHEET_SIZE = {
  width: 1536,
  height: SIDES_Y + MILL_SACK_PRODUCTS.length * (SIDE.height + GUTTER),
} as const;

export type { SackPanel };

/** A panel's place on the sheet in pixels, x right and y down. */
export function sackPanelRect(product: MillSackProduct, panel: SackPanel) {
  const index = MILL_SACK_PRODUCTS.indexOf(product);
  if (panel === 'face')
    return { x: GUTTER + index * (FACE.width + GUTTER + 2), y: GUTTER, ...FACE };
  const y = SIDES_Y + index * (SIDE.height + GUTTER);
  return panel === 'side' ? { x: GUTTER, y, ...SIDE } : { x: ENDS_X, y, ...END };
}

/** The same place as texture coordinates: left, bottom, right, top. */
export function sackPanelUv(product: MillSackProduct, panel: SackPanel) {
  const rect = sackPanelRect(product, panel);
  const { width, height } = SACK_SHEET_SIZE;
  return [
    rect.x / width,
    1 - (rect.y + rect.height) / height,
    (rect.x + rect.width) / width,
    1 - rect.y / height,
  ] as const;
}

/** The band across the middle, and its hairlines, along the sack's length in metres. */
const BAND = { from: 0.412, to: 0.588, hairline: 0.007, gap: 0.011 } as const;
const PAPER = ink('#e9dfc8');
const LETTERS = ink('#1a4d53');

const hash = (x: number, y: number): number => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const paintBand = (
  sheet: StampSheet,
  rect: { x: number; y: number; width: number; height: number },
  along: 'x' | 'y',
  band: Ink
) => {
  const s = SACK_PRINT_SCALE;
  // Printed on into the gutter, so a far, blurred sack shows no pale edge.
  const spill = GUTTER / 2;
  const stripe = (from: number, to: number) =>
    along === 'y'
      ? fillBlock(
          sheet,
          rect.x - spill,
          rect.y + from * s,
          rect.width + spill * 2,
          (to - from) * s,
          band
        )
      : fillBlock(
          sheet,
          rect.x + from * s,
          rect.y - spill,
          (to - from) * s,
          rect.height + spill * 2,
          band
        );
  stripe(BAND.from, BAND.to);
  stripe(BAND.from - BAND.gap - BAND.hairline, BAND.from - BAND.gap);
  stripe(BAND.to + BAND.gap, BAND.to + BAND.gap + BAND.hairline);
};

/** The capital height, in metres, at which a line fills `width`, up to `most`. */
const fitLine = (text: string, width: number, most: number, tracking = 0) =>
  Math.min(most, width / stampTextWidth(text, tracking));

function paintProduct(sheet: StampSheet, product: MillSackProduct): void {
  const s = SACK_PRINT_SCALE;
  const { name, kind, band, onBand } = PRODUCT_PRINT[product];

  // The broad face, read with the sack stood on end.
  const face = sackPanelRect(product, 'face');
  const middle = face.x + face.width / 2;
  const down = (metres: number) => face.y + metres * s;
  stampMark(sheet, middle - (0.175 * MARK_ASPECT * s) / 2, down(0.075), 0.175 * s);
  const word = 0.34 / WORDMARK_ASPECT;
  stampWordmark(sheet, middle - 0.17 * s, down(0.283), word * s, LETTERS);
  paintBand(sheet, face, 'y', band);
  const nameCap = fitLine(name, 0.42, 0.058, 0.03);
  stampText(sheet, name, middle, down(0.5 - nameCap * 0.5 - 0.021), nameCap * s, onBand, 0.03);
  stampText(sheet, kind, middle, down(0.538), 0.024 * s, onBand, 0.12);
  stampText(sheet, '25 kg', middle, down(0.665), 0.072 * s, LETTERS);
  stampText(sheet, 'ROLLER MILLED', middle, down(0.772), 0.021 * s, LETTERS, 0.18);
  for (const offset of [-0.052, 0, 0.052])
    stampGrain(sheet, middle + offset * s, down(0.828), 0.058 * s, band);

  // The long side: the name either side of the band, read with the sack lying.
  const side = sackPanelRect(product, 'side');
  paintBand(sheet, side, 'x', band);
  const sideWord = 0.3 / WORDMARK_ASPECT;
  stampWordmark(
    sheet,
    side.x + 0.05 * s,
    side.y + (0.125 - sideWord / 2) * s,
    sideWord * s,
    LETTERS
  );
  const label = side.x + 0.8 * s;
  const sideCap = fitLine(name, 0.29, 0.038, 0.03);
  stampText(sheet, name, label, side.y + 0.068 * s, sideCap * s, LETTERS, 0.03);
  stampText(sheet, '25 kg', label, side.y + 0.13 * s, 0.05 * s, LETTERS);

  // The sewn end: a folded tape over the mouth, stitched through.
  const end = sackPanelRect(product, 'end');
  const seam = end.y + SACK_TAPE.top * s;
  const { thread } = SACK_TAPE;
  fillBlock(sheet, end.x - GUTTER / 2, seam, end.width + GUTTER, SACK_TAPE.height * s, band);
  for (let x = thread.start; x < MILL_SACK.width - thread.start; x += thread.pitch)
    fillBlock(
      sheet,
      end.x + x * s,
      seam + thread.from * s,
      thread.long * s,
      thread.height * s,
      onBand
    );
  const endWord = 0.17 / WORDMARK_ASPECT;
  stampWordmark(sheet, end.x + end.width / 2 - 0.085 * s, end.y + 0.165 * s, endWord * s, LETTERS);
}

/** The relief and the wear are worked out at half the print's size, two pixels of it to a texel. */
const PAPER_STEP = 2;
const paperOf = (panel: SackPanel): PaperField => {
  const { width, height } = { face: FACE, side: SIDE, end: END }[panel];
  return sackPaper(
    MILL_SACK,
    panel,
    Math.round(width / PAPER_STEP),
    Math.round(height / PAPER_STEP)
  );
};

/** Reads a panel's paper between its texels, at sheet pixels from the panel's own corner. */
function reader(paper: PaperField, rect: ReturnType<typeof sackPanelRect>) {
  const width = paper.columns + PAPER_MARGIN * 2;
  const height = paper.rows + PAPER_MARGIN * 2;
  const across = paper.columns / rect.width;
  const down = paper.rows / rect.height;
  return (values: Float32Array, x: number, y: number): number => {
    const u = Math.min(width - 1.001, Math.max(0, x * across + PAPER_MARGIN - 0.5));
    const v = Math.min(height - 1.001, Math.max(0, y * down + PAPER_MARGIN - 0.5));
    const i = u | 0;
    const j = v | 0;
    const at = j * width + i;
    const [s, t] = [u - i, v - j];
    return (
      (values[at] * (1 - s) + values[at + 1] * s) * (1 - t) +
      (values[at + width] * (1 - s) + values[at + width + 1] * s) * t
    );
  };
}

/**
 * Paper under the print and wear over it: a fine fibre, shade in the folds, ink
 * rubbed off along the ridges, flour where the sack was filled and held, and some
 * shade low on the sides, gone again where the underside begins.
 */
function weather(sheet: StampSheet, product: MillSackProduct, panel: SackPanel) {
  const { smoothstep } = THREE.MathUtils;
  const s = SACK_PRINT_SCALE;
  const rect = sackPanelRect(product, panel);
  const paper = paperOf(panel);
  const read = reader(paper, rect);
  const floured = artOn('B4');
  for (let j = -GUTTER / 2; j < rect.height + GUTTER / 2; j++)
    for (let i = -GUTTER / 2; i < rect.width + GUTTER / 2; i++) {
      const x = rect.x + i;
      const y = rect.y + j;
      if (x < 0 || y < 0 || x >= sheet.width || y >= sheet.height) continue;
      const at = ((sheet.height - 1 - y) * sheet.width + x) * 4;
      const fold = read(paper.fold, i + 0.5, j + 0.5);
      const ridge = read(paper.ridge, i + 0.5, j + 0.5);
      const speck = hash(x, y);
      const fibre = (speck - 0.5) * 0.03 + (hash(x, y >> 2) - 0.5) * 0.014;
      const down = panel === 'face' ? 0 : j / rect.height;
      const low = smoothstep(down, 0.5, 0.8) * (1 - smoothstep(down, 0.84, 1));
      const shade = (1 + fibre) * (1 - 0.15 * low);
      let bare = 0.03 + 0.4 * ridge;
      if (floured) {
        // Hardly any over the maker's name: a pale nick in one letter reads as another letter.
        const name = panel === 'face' && j > 0.27 * s && j < 0.37 * s;
        const flour = read(paper.flour, i + 0.5, j + 0.5) * (0.2 + 0.24 * speck + 0.16 * fold);
        bare = Math.max(bare, flour * (name ? 0.25 : 1));
      }
      for (let c = 0; c < 3; c++) {
        const value = sheet.data[at + c];
        const dim = 1 - fold * (c === 2 ? 0.2 : 0.17);
        sheet.data[at + c] = Math.max(
          0,
          Math.min(255, (value + (PAPER[c] - value) * bare) * shade * dim)
        );
      }
    }
}

/** Paint the whole sheet. Pure: the same bytes every time. */
export function paintMillSackSheet(): StampSheet {
  const sheet = createStampSheet(SACK_SHEET_SIZE.width, SACK_SHEET_SIZE.height);
  for (let i = 0; i < sheet.data.length; i += 4)
    for (let c = 0; c < 3; c++) sheet.data[i + c] = PAPER[c];
  for (const product of MILL_SACK_PRODUCTS) {
    paintProduct(sheet, product);
    for (const panel of ['face', 'side', 'end'] as const) weather(sheet, product, panel);
  }
  return sheet;
}

const onSack = (texture: THREE.DataTexture, name: string) => {
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.name = name;
  return texture;
};

/** The sheet as a colour map, painted once. Its smaller copies are made to keep small letters sharp. */
export const getMillSackPrint = (): THREE.DataTexture =>
  getTexture(`mill-sack-print-v2${artOn('B4') ? '-floured' : ''}`, () => {
    const sheet = paintMillSackSheet();
    const texture = createColorDataTexture(sheet.data, sheet.width, sheet.height);
    texture.mipmaps = printMipmaps(sheet) as unknown as typeof texture.mipmaps;
    texture.generateMipmaps = false;
    return onSack(texture, 'mill-sack-print');
  });

/** Slopes are stored this much steeper than they are: finer steps in a byte, undone by `normalScale`. */
export const SACK_RELIEF_GAIN = 1 / 0.55;

/** The folds of every panel as a normal map, laid out as the print is, at half its size. */
export const getMillSackRelief = (): THREE.DataTexture =>
  getTexture('mill-sack-relief-v1', () => {
    const width = SACK_SHEET_SIZE.width / PAPER_STEP;
    const height = SACK_SHEET_SIZE.height / PAPER_STEP;
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i += 4) data.set([128, 128, 255, 255], i);
    const spill = GUTTER / 2 / PAPER_STEP + 1;
    for (const product of MILL_SACK_PRODUCTS)
      for (const panel of ['face', 'side', 'end'] as const) {
        const rect = sackPanelRect(product, panel);
        const paper = paperOf(panel);
        const read = reader(paper, rect);
        const steep = (paper.scale * SACK_RELIEF_GAIN) / 2;
        const last = {
          x: Math.ceil((rect.x + rect.width) / PAPER_STEP) + spill,
          y: Math.ceil((rect.y + rect.height) / PAPER_STEP) + spill,
        };
        for (let y = Math.max(0, Math.floor(rect.y / PAPER_STEP) - spill); y < last.y; y++)
          for (let x = Math.max(0, Math.floor(rect.x / PAPER_STEP) - spill); x < last.x; x++) {
            if (x >= width || y >= height) continue;
            const i = (x + 0.5) * PAPER_STEP - rect.x;
            const j = (y + 0.5) * PAPER_STEP - rect.y;
            const { relief } = paper;
            const right = read(relief, i + PAPER_STEP, j) - read(relief, i - PAPER_STEP, j);
            const up = read(relief, i, j - PAPER_STEP) - read(relief, i, j + PAPER_STEP);
            const [nx, ny] = [-right * steep, -up * steep];
            const long = Math.hypot(nx, ny, 1);
            const at = ((height - 1 - y) * width + x) * 4;
            data[at] = Math.round((0.5 + (nx / long) * 0.5) * 255);
            data[at + 1] = Math.round((0.5 + (ny / long) * 0.5) * 255);
            data[at + 2] = Math.round((0.5 + 0.5 / long) * 255);
          }
      }
    return onSack(createLinearDataTexture(data, width, height), 'mill-sack-relief');
  });
