import * as THREE from 'three';
import { artOn } from '../runtime/artSwitches';
import { createColorDataTexture, getTexture } from '../utils/textureGenerator';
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

export type SackPanel = 'face' | 'side' | 'end';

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

const NOISE = 128;
let noiseTile: Float32Array | null = null;
/** Smooth tiling noise, -1 to 1, one cell to 8 texels of its tile. */
const paperNoise = (x: number, y: number): number => {
  if (!noiseTile) {
    noiseTile = new Float32Array(NOISE * NOISE);
    const cells = NOISE / 8;
    for (let j = 0; j < NOISE; j++)
      for (let i = 0; i < NOISE; i++) {
        const cx = Math.floor(i / 8);
        const cy = Math.floor(j / 8);
        const fx = (i % 8) / 8;
        const fy = (j % 8) / 8;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const at = (a: number, b: number) => hash(a % cells, b % cells);
        const low = at(cx, cy) + (at(cx + 1, cy) - at(cx, cy)) * sx;
        const high = at(cx, cy + 1) + (at(cx + 1, cy + 1) - at(cx, cy + 1)) * sx;
        noiseTile[j * NOISE + i] = (low + (high - low) * sy) * 2 - 1;
      }
  }
  return noiseTile[(y & (NOISE - 1)) * NOISE + (x & (NOISE - 1))];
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
  const seam = end.y + 0.1 * s;
  fillBlock(sheet, end.x - GUTTER / 2, seam, end.width + GUTTER, 0.046 * s, band);
  for (let x = 0.012; x < MILL_SACK.width - 0.012; x += 0.021)
    fillBlock(sheet, end.x + x * s, seam + 0.0195 * s, 0.0135 * s, 0.0065 * s, onBand);
  const endWord = 0.17 / WORDMARK_ASPECT;
  stampWordmark(sheet, end.x + end.width / 2 - 0.085 * s, end.y + 0.165 * s, endWord * s, LETTERS);
}

/** B4: what the filling and the packers' hands have left on the paper, 0 to a half. */
function handling(x: number, y: number, reach: number, panel: SackPanel): number {
  const lumps =
    0.5 * paperNoise((x >> 3) + 11, (y >> 3) + 71) +
    0.4 * paperNoise((x >> 2) + 91, (y >> 2) + 33) +
    0.3 * paperNoise((x >> 1) + 5, (y >> 1) + 47);
  // Most by the mouth, where it was filled, and in two broad patches where it was held.
  const mouth = 0.5 * Math.exp(-Math.max(0, reach) / 0.07) + (panel === 'end' ? 0.12 : 0);
  const t = Math.max(0, Math.min(1, (lumps + mouth - 0.12) / 0.55));
  return t * t * (3 - 2 * t) * (0.46 + 0.1 * hash(x, y));
}

/**
 * Paper under the print and wear over it: a fine fibre, a soft cloudiness, the
 * creases a full sack pulls into its sewn ends, and a thin bloom of flour that
 * takes the edge off the ink.
 */
function weather(sheet: StampSheet, rect: ReturnType<typeof sackPanelRect>, panel: SackPanel) {
  const s = SACK_PRINT_SCALE;
  const floured = artOn('B4');
  for (let j = -GUTTER / 2; j < rect.height + GUTTER / 2; j++)
    for (let i = -GUTTER / 2; i < rect.width + GUTTER / 2; i++) {
      const x = rect.x + i;
      const y = rect.y + j;
      if (x < 0 || y < 0 || x >= sheet.width || y >= sheet.height) continue;
      const at = ((sheet.height - 1 - y) * sheet.width + x) * 4;
      // Metres to the nearest sewn end, and across the pull of its creases.
      const [reach, across] =
        panel === 'face'
          ? [Math.min(j, rect.height - j) / s, x]
          : panel === 'side'
            ? [Math.min(i, rect.width - i) / s, y]
            : [0.02 + Math.abs(j - 0.123 * s) / s, x];
      const pull = Math.exp(-Math.max(0, reach) / 0.05);
      const crease = pull * (paperNoise(across * 2, panel === 'end' ? 40 : 90) * 0.085 - 0.03);
      const cloud = paperNoise(x >> 3, y >> 3) * 0.022;
      const fibre = (hash(x, y) - 0.5) * 0.03 + paperNoise(x, y >> 2) * 0.012;
      const shade = 1 + crease + cloud + fibre;
      let bloom = 0.035 + 0.035 * Math.max(0, paperNoise((x >> 2) + 57, (y >> 2) + 21));
      if (floured) {
        // Not over the maker's name: a pale nick in one letter reads as another letter.
        const name = panel === 'face' && j > 0.27 * s && j < 0.37 * s;
        bloom = Math.max(bloom, handling(x, y, reach, panel) * (name ? 0.15 : 1));
      }
      for (let c = 0; c < 3; c++) {
        const value = sheet.data[at + c] * shade;
        sheet.data[at + c] = Math.max(0, Math.min(255, value + (PAPER[c] - value) * bloom));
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
    for (const panel of ['face', 'side', 'end'] as const)
      weather(sheet, sackPanelRect(product, panel), panel);
  }
  return sheet;
}

/** The sheet as a colour map, painted once. */
export const getMillSackPrint = (): THREE.DataTexture =>
  getTexture(`mill-sack-print-v1${artOn('B4') ? '-floured' : ''}`, () => {
    const sheet = paintMillSackSheet();
    const texture = createColorDataTexture(sheet.data, sheet.width, sheet.height);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.name = 'mill-sack-print';
    return texture;
  });
