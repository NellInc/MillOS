/**
 * Engraved lettering, drawn from strokes rather than from a bitmap.
 *
 * A machine plate is cut with a round-nosed tool, so every letter is one line of
 * constant width with round ends. Each glyph here is a short list of straight
 * cuts and arcs, and a pixel's ink is its true distance to the nearest cut. The
 * edges are therefore as sharp as the picture allows at any size, and a curve is
 * a curve: nothing is stretched from a 5 x 7 grid.
 *
 * No React, no DOM: the startup bake worker can run it.
 */

/** A straight cut, or an arc counter-clockwise from `from` to `to` (degrees). */
type Cut =
  | readonly [x0: number, y0: number, x1: number, y1: number]
  | readonly [cx: number, cy: number, r: number, from: number, to: number];

interface Glyph {
  /** Width between the outermost centre lines, in cap heights. */
  readonly w: number;
  readonly cuts: readonly Cut[];
}

const glyph = (w: number, ...cuts: Cut[]): Glyph => ({ w, cuts });

/** Centre lines in cap heights: 0 on the line, 1 at the top of a capital. */
export const ENGRAVED_GLYPHS: Readonly<Record<string, Glyph>> = {
  ' ': glyph(0.22),
  '.': glyph(0, [0, 0, 0, 0]),
  '-': glyph(0.3, [0, 0.47, 0.3, 0.47]),
  '/': glyph(0.36, [0, 0, 0.36, 1]),
  '%': glyph(0.74, [0.08, 0, 0.66, 1], [0.15, 0.82, 0.15, 0, 360], [0.59, 0.18, 0.15, 0, 360]),
  A: glyph(0.66, [0, 0, 0.33, 1], [0.33, 1, 0.66, 0], [0.115, 0.34, 0.545, 0.34]),
  B: glyph(
    0.56,
    [0, 0, 0, 1],
    [0, 1, 0.29, 1],
    [0.29, 0.76, 0.24, -90, 90],
    [0, 0.52, 0.3, 0.52],
    [0.3, 0.26, 0.26, -90, 90],
    [0, 0, 0.3, 0]
  ),
  C: glyph(0.57, [0.3, 0.7, 0.3, 28, 180], [0, 0.7, 0, 0.3], [0.3, 0.3, 0.3, 180, 332]),
  D: glyph(
    0.58,
    [0, 0, 0, 1],
    [0, 1, 0.27, 1],
    [0.27, 0.69, 0.31, 0, 90],
    [0.58, 0.69, 0.58, 0.31],
    [0.27, 0.31, 0.31, -90, 0],
    [0, 0, 0.27, 0]
  ),
  E: glyph(0.48, [0, 0, 0, 1], [0, 1, 0.48, 1], [0, 0.52, 0.42, 0.52], [0, 0, 0.48, 0]),
  F: glyph(0.47, [0, 0, 0, 1], [0, 1, 0.47, 1], [0, 0.52, 0.41, 0.52]),
  G: glyph(
    0.6,
    [0.3, 0.7, 0.3, 28, 180],
    [0, 0.7, 0, 0.3],
    [0.3, 0.3, 0.3, 180, 360],
    [0.6, 0.3, 0.6, 0.47],
    [0.6, 0.47, 0.35, 0.47]
  ),
  H: glyph(0.58, [0, 0, 0, 1], [0.58, 0, 0.58, 1], [0, 0.52, 0.58, 0.52]),
  I: glyph(0, [0, 0, 0, 1]),
  J: glyph(0.42, [0.42, 1, 0.42, 0.24], [0.18, 0.24, 0.24, 195, 360]),
  K: glyph(0.55, [0, 0, 0, 1], [0.53, 1, 0, 0.38], [0.2, 0.61, 0.55, 0]),
  L: glyph(0.45, [0, 1, 0, 0], [0, 0, 0.45, 0]),
  M: glyph(0.72, [0, 0, 0, 1], [0, 1, 0.36, 0.34], [0.36, 0.34, 0.72, 1], [0.72, 1, 0.72, 0]),
  N: glyph(0.6, [0, 0, 0, 1], [0, 1, 0.6, 0], [0.6, 0, 0.6, 1]),
  O: glyph(
    0.6,
    [0.3, 0.7, 0.3, 0, 180],
    [0, 0.7, 0, 0.3],
    [0.3, 0.3, 0.3, 180, 360],
    [0.6, 0.3, 0.6, 0.7]
  ),
  P: glyph(0.55, [0, 0, 0, 1], [0, 1, 0.29, 1], [0.29, 0.74, 0.26, -90, 90], [0, 0.48, 0.29, 0.48]),
  Q: glyph(
    0.6,
    [0.3, 0.7, 0.3, 0, 180],
    [0, 0.7, 0, 0.3],
    [0.3, 0.3, 0.3, 180, 360],
    [0.6, 0.3, 0.6, 0.7],
    [0.36, 0.24, 0.6, -0.03]
  ),
  R: glyph(
    0.57,
    [0, 0, 0, 1],
    [0, 1, 0.29, 1],
    [0.29, 0.74, 0.26, -90, 90],
    [0, 0.48, 0.29, 0.48],
    [0.3, 0.48, 0.57, 0]
  ),
  S: glyph(0.53, [0.265, 0.745, 0.255, 28, 270], [0.265, 0.245, 0.245, -152, 90]),
  T: glyph(0.56, [0, 1, 0.56, 1], [0.28, 1, 0.28, 0]),
  U: glyph(0.58, [0, 1, 0, 0.29], [0.29, 0.29, 0.29, 180, 360], [0.58, 0.29, 0.58, 1]),
  V: glyph(0.62, [0, 1, 0.31, 0], [0.31, 0, 0.62, 1]),
  W: glyph(0.88, [0, 1, 0.2, 0], [0.2, 0, 0.44, 0.8], [0.44, 0.8, 0.68, 0], [0.68, 0, 0.88, 1]),
  X: glyph(0.58, [0, 0, 0.58, 1], [0, 1, 0.58, 0]),
  Y: glyph(0.6, [0, 1, 0.3, 0.46], [0.6, 1, 0.3, 0.46], [0.3, 0.46, 0.3, 0]),
  Z: glyph(0.54, [0, 1, 0.54, 1], [0.54, 1, 0, 0], [0, 0, 0.54, 0]),
  '0': glyph(
    0.54,
    [0.27, 0.73, 0.27, 0, 180],
    [0, 0.73, 0, 0.27],
    [0.27, 0.27, 0.27, 180, 360],
    [0.54, 0.27, 0.54, 0.73]
  ),
  '1': glyph(0.22, [0, 0.76, 0.22, 1], [0.22, 1, 0.22, 0]),
  '2': glyph(0.53, [0.26, 0.74, 0.26, -38, 172], [0.465, 0.58, 0, 0], [0, 0, 0.53, 0]),
  '3': glyph(0.53, [0.25, 0.755, 0.245, -90, 155], [0.25, 0.255, 0.255, -155, 90]),
  '4': glyph(0.58, [0.4, 1, 0, 0.28], [0, 0.28, 0.58, 0.28], [0.42, 0.56, 0.42, 0]),
  '5': glyph(0.54, [0.49, 1, 0.08, 1], [0.08, 1, 0.03, 0.52], [0.24, 0.3, 0.3, -152, 134]),
  '6': glyph(0.54, [0.27, 0.27, 0.27, 0, 360], [0.035, 0.405, 0.4, 1]),
  '7': glyph(0.52, [0, 1, 0.52, 1], [0.52, 1, 0.15, 0]),
  '8': glyph(0.52, [0.26, 0.76, 0.24, 0, 360], [0.26, 0.26, 0.26, 0, 360]),
  '9': glyph(0.54, [0.27, 0.73, 0.27, 0, 360], [0.505, 0.595, 0.14, 0]),
};

/** Air between two letters' centre lines, in cap heights, before the cut's own width. */
const LETTER_GAP = 0.17;

const letterOf = (letter: string): Glyph => {
  const found = ENGRAVED_GLYPHS[letter];
  if (!found) throw new Error(`No engraved letter for "${letter}"`);
  return found;
};

/** Width of a line of letters, ink edge to ink edge, in cap heights. */
export function engravedWidth(text: string, stroke: number): number {
  const letters = [...text].map(letterOf);
  return (
    letters.reduce((sum, letter) => sum + letter.w, 0) +
    (letters.length - 1) * (LETTER_GAP + stroke) +
    stroke
  );
}

function cutDistance(cut: Cut, x: number, y: number): number {
  if (cut.length === 4) {
    const [x0, y0, x1, y1] = cut;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / length));
    return Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
  }
  const [cx, cy, r, from, to] = cut;
  const angle = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
  const along = (((angle - from) % 360) + 360) % 360;
  if (along <= to - from) return Math.abs(Math.hypot(x - cx, y - cy) - r);
  let nearest = Infinity;
  for (const end of [from, to]) {
    const a = (end * Math.PI) / 180;
    nearest = Math.min(nearest, Math.hypot(x - cx - Math.cos(a) * r, y - cy - Math.sin(a) * r));
  }
  return nearest;
}

/** Distance from a point to a letter's centre lines, in cap heights. */
export function engravedDistance(letter: string, x: number, y: number): number {
  let nearest = Infinity;
  for (const cut of letterOf(letter).cuts) nearest = Math.min(nearest, cutDistance(cut, x, y));
  return nearest;
}

export type Ink = readonly [r: number, g: number, b: number];

export const ink = (hex: string): Ink => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** Signed distance to a shape, in the cell's own units: negative inside. */
export type Shape = (x: number, y: number) => number;

export const roundedRectangle =
  (cx: number, cy: number, w: number, h: number, radius: number): Shape =>
  (x, y) => {
    const dx = Math.abs(x - cx) - w / 2 + radius;
    const dy = Math.abs(y - cy) - h / 2 + radius;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
  };

export const disc =
  (cx: number, cy: number, radius: number): Shape =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - radius;

/** A straight-sided polygon wound counter-clockwise, corners rounded by `radius`. */
export function polygon(points: readonly (readonly [number, number])[], radius = 0): Shape {
  return (x, y) => {
    let nearest = Infinity;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      nearest = Math.min(nearest, cutDistance([xi, yi, xj, yj], x, y));
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return (inside ? -nearest : nearest) - radius;
  };
}

export interface CellRect {
  /** Left and bottom pixel of the cell, and its size, gutter included. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * One cell of an atlas. Its height is 1 and its width is `aspect`, the plate's
 * real width over its height, so a circle drawn here is a circle on the plate.
 */
export class PlateCell {
  private readonly perPixelX: number;
  private readonly perPixelY: number;

  constructor(
    private readonly data: Uint8Array,
    private readonly stride: number,
    private readonly cell: CellRect,
    private readonly pad: number,
    readonly aspect: number
  ) {
    this.perPixelX = aspect / (cell.w - pad * 2);
    this.perPixelY = 1 / (cell.h - pad * 2);
  }

  private each(
    box: readonly [number, number, number, number],
    visit: (at: number, x: number, y: number) => void
  ): void {
    const { cell, pad, perPixelX, perPixelY } = this;
    const [x0, y0, x1, y1] = box;
    const left = Math.max(0, Math.floor(x0 / perPixelX + pad) - 1);
    const right = Math.min(cell.w - 1, Math.ceil(x1 / perPixelX + pad) + 1);
    const low = Math.max(0, Math.floor(y0 / perPixelY + pad) - 1);
    const high = Math.min(cell.h - 1, Math.ceil(y1 / perPixelY + pad) + 1);
    for (let py = low; py <= high; py += 1) {
      const y = (py + 0.5 - pad) * perPixelY;
      const row = (cell.y + py) * this.stride + cell.x;
      for (let px = left; px <= right; px += 1) {
        visit((row + px) * 4, (px + 0.5 - pad) * perPixelX, y);
      }
    }
  }

  /** Cut the plate itself: its colour everywhere, opaque only inside the shape. */
  plate(shape: Shape, colour: Ink): void {
    const pixel = (this.perPixelX + this.perPixelY) / 2;
    const { data } = this;
    // The gutter carries the plate's colour at no opacity, so a small mip never
    // drags a dark or a foreign fringe in from beyond the edge.
    this.each([-1, -1, this.aspect + 1, 2], (at, x, y) => {
      data[at] = colour[0];
      data[at + 1] = colour[1];
      data[at + 2] = colour[2];
      const inside = x >= 0 && x <= this.aspect && y >= 0 && y <= 1;
      data[at + 3] = inside
        ? Math.round(255 * Math.min(1, Math.max(0, 0.5 - shape(x, y) / pixel)))
        : 0;
    });
  }

  /** Paint a shape; `box` is where it can reach, for speed. */
  paint(
    shape: Shape,
    colour: Ink,
    box: readonly [number, number, number, number] = [0, 0, this.aspect, 1]
  ): void {
    const pixel = (this.perPixelX + this.perPixelY) / 2;
    const { data } = this;
    this.each(box, (at, x, y) => {
      const cover = Math.min(1, Math.max(0, 0.5 - shape(x, y) / pixel));
      if (cover === 0) return;
      for (let c = 0; c < 3; c += 1) {
        data[at + c] = Math.round(data[at + c] + (colour[c] - data[at + c]) * cover);
      }
    });
  }

  /** A line of letters about `centreX`, standing on `baseline`, `cap` tall over the ink. */
  text(
    words: string,
    centreX: number,
    baseline: number,
    cap: number,
    colour: Ink,
    { stroke = 0.17, maxWidth = Infinity }: { stroke?: number; maxWidth?: number } = {}
  ): void {
    // `cap` counts the round ends too, so letters sit where the layout says.
    const wide = engravedWidth(words, stroke);
    const scale = Math.min(cap / (1 + stroke), maxWidth / wide);
    let x = centreX - (wide * scale) / 2 + (stroke * scale) / 2;
    const y = baseline + (cap - scale * (1 + stroke)) / 2 + (stroke * scale) / 2;
    const half = (stroke * scale) / 2;
    for (const letter of words) {
      const { w } = letterOf(letter);
      const left = x;
      if (letterOf(letter).cuts.length > 0) {
        this.paint(
          (px, py) =>
            engravedDistance(letter, (px - left) / scale, (py - y) / scale) * scale - half,
          colour,
          [left - half, y - half, left + w * scale + half, y + scale + half]
        );
      }
      x += (w + LETTER_GAP + stroke) * scale;
    }
  }
}
