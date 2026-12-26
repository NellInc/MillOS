import {
  MILL_MARK,
  MILL_WORDMARK,
  STAMP_CAP_HEIGHT,
  STAMP_GLYPHS,
  type StampRings,
} from './millStampShapes';

/**
 * Printing the mill's own name and marks in code: flat inks filled from the
 * outlines in `millStampShapes.ts` into a plain RGBA sheet, for the sacks and
 * for anything else that carries the mill's print. No canvas, no picture file,
 * so a sheet comes out the same in the game, in a worker and in a test.
 *
 * Sheet pixels run x right, y down from the top left; the rows are stored
 * bottom first, which is how a `DataTexture` reads them.
 */
export type Ink = readonly [number, number, number];

export interface StampSheet {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

export const createStampSheet = (width: number, height: number): StampSheet => ({
  width,
  height,
  data: new Uint8Array(width * height * 4).fill(255),
});

/** `#rrggbb` as three bytes. */
export const ink = (hex: string): Ink => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** Scanlines per pixel row. Along the row the edges are exact. */
const ROW_SAMPLES = 4;

/** Lay `colour` over one pixel; `cover` is 0 to 1. */
const blend = (sheet: StampSheet, x: number, y: number, colour: Ink, cover: number) => {
  const at = ((sheet.height - 1 - y) * sheet.width + x) * 4;
  for (let c = 0; c < 3; c++) sheet.data[at + c] += (colour[c] - sheet.data[at + c]) * cover;
};

/** Fill closed rings (even-odd) placed at x, y and scaled to sheet pixels. */
export function fillRings(
  sheet: StampSheet,
  rings: StampRings,
  x: number,
  y: number,
  scale: number,
  colour: Ink,
  strength = 1
): void {
  let top = Infinity;
  let bottom = -Infinity;
  for (const ring of rings)
    for (let i = 1; i < ring.length; i += 2) {
      top = Math.min(top, ring[i]);
      bottom = Math.max(bottom, ring[i]);
    }
  const first = Math.max(0, Math.floor(y + top * scale));
  const last = Math.min(sheet.height - 1, Math.ceil(y + bottom * scale));
  const cover = new Float32Array(sheet.width);
  const crossings: number[] = [];
  for (let row = first; row <= last; row++) {
    cover.fill(0);
    let any = false;
    for (let sample = 0; sample < ROW_SAMPLES; sample++) {
      const line = row + (sample + 0.5) / ROW_SAMPLES;
      crossings.length = 0;
      for (const ring of rings) {
        const count = ring.length;
        for (let i = 0; i < count; i += 2) {
          const y0 = y + ring[i + 1] * scale;
          const y1 = y + ring[(i + 3) % count] * scale;
          if (y0 <= line === y1 <= line) continue;
          const x0 = ring[i];
          const x1 = ring[(i + 2) % count];
          crossings.push(x + (x0 + ((line - y0) / (y1 - y0)) * (x1 - x0)) * scale);
        }
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = Math.max(0, crossings[i]);
        const to = Math.min(sheet.width, crossings[i + 1]);
        for (let px = Math.floor(from); px < to; px++) {
          cover[px] += Math.min(to, px + 1) - Math.max(from, px);
          any = true;
        }
      }
    }
    if (!any) continue;
    for (let px = 0; px < sheet.width; px++)
      if (cover[px] > 0) blend(sheet, px, row, colour, (cover[px] / ROW_SAMPLES) * strength);
  }
}

/** A plain ruled block, its edges falling part way over a pixel where they must. */
export const fillBlock = (
  sheet: StampSheet,
  x: number,
  y: number,
  width: number,
  height: number,
  colour: Ink,
  strength = 1
) => fillRings(sheet, [[0, 0, width, 0, width, height, 0, height]], x, y, 1, colour, strength);

/** The inks of the mark, in the order they are laid. */
export const MARK_INKS = {
  dark: ink('#17565c'),
  teal: ink('#248a8c'),
  light: ink('#6fc7c0'),
  gold: ink('#cc9330'),
  seam: ink('#8a5a1a'),
} as const;

/** Width of the mark, or of the wordmark, for a height of 1. */
export const MARK_ASPECT = MILL_MARK.width / MILL_MARK.height;
export const WORDMARK_ASPECT = MILL_WORDMARK.width / MILL_WORDMARK.height;

/** The wheel, water and M with the grain, `height` pixels tall. */
export function stampMark(
  sheet: StampSheet,
  x: number,
  y: number,
  height: number,
  inks: Readonly<Record<keyof typeof MARK_INKS, Ink>> = MARK_INKS
): void {
  const scale = height / MILL_MARK.height;
  for (const layer of ['dark', 'teal', 'light', 'gold', 'seam'] as const)
    for (const ring of MILL_MARK[layer]) fillRings(sheet, [ring], x, y, scale, inks[layer]);
}

/** One grain from the mark, `height` pixels tall, centred on `x`. */
export function stampGrain(sheet: StampSheet, x: number, y: number, height: number, colour: Ink) {
  const [ring] = MILL_MARK.gold;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    left = Math.min(left, ring[i]);
    right = Math.max(right, ring[i]);
    top = Math.min(top, ring[i + 1]);
    bottom = Math.max(bottom, ring[i + 1]);
  }
  const scale = height / (bottom - top);
  fillRings(sheet, [ring], x - ((left + right) / 2) * scale, y - top * scale, scale, colour);
}

/** "MillOS" in the brand's own letters, `height` pixels tall. */
export const stampWordmark = (
  sheet: StampSheet,
  x: number,
  y: number,
  height: number,
  colour: Ink
) => fillRings(sheet, MILL_WORDMARK.ink, x, y, height / MILL_WORDMARK.height, colour);

/** Width of a line of stencil letters for a capital height of 1. */
export const stampTextWidth = (text: string, tracking = 0): number => {
  let width = 0;
  for (const char of text)
    width += char === ' ' ? 0.34 : (STAMP_GLYPHS[char]?.[0] ?? 0) / STAMP_CAP_HEIGHT + tracking;
  return width - tracking;
};

/** A line of capitals and figures centred on `x`, its capital line at `y`. */
export function stampText(
  sheet: StampSheet,
  text: string,
  x: number,
  y: number,
  capHeight: number,
  colour: Ink,
  tracking = 0
): void {
  let pen = x - (stampTextWidth(text, tracking) * capHeight) / 2;
  for (const char of text) {
    if (char === ' ') {
      pen += 0.34 * capHeight;
      continue;
    }
    const glyph = STAMP_GLYPHS[char];
    if (!glyph) throw new Error(`No stencil letter for "${char}"`);
    fillRings(sheet, glyph[1], pen, y, capHeight / STAMP_CAP_HEIGHT, colour);
    pen += (glyph[0] / STAMP_CAP_HEIGHT + tracking) * capHeight;
  }
}
