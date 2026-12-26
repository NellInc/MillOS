/**
 * WHAT IS PRINTED ON THE GROCER'S GOODS (endStreet).
 *
 * The shelves held smooth blocks of colour. Here the square's one printed sheet gets, in
 * the corner it had left over, ten labels that can be read, two of them jars seen through
 * their glass, three price cards, a grained board and a painted, boarded wall. Everything
 * is drawn by hand from a small set of letters, so no font and no picture is loaded.
 */
import { artOn } from '../../../runtime/artSwitches';

export const GROCER_PRINT = artOn('endStreet');

type Rgb = readonly [number, number, number];
type Rect = readonly [x: number, y: number, w: number, h: number];
type Uv = readonly [number, number, number, number];
interface Paper {
  fill(
    rect: Rect,
    colour: (u: number, v: number) => Rgb,
    lamp: (u: number, v: number) => number
  ): void;
}

/** Letters five wide and seven high, a row to a number, the top row first. */
const LETTERS: Record<string, readonly number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  Y: [17, 17, 10, 4, 4, 4, 4],
  d: [1, 1, 13, 19, 17, 19, 13],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '6': [6, 8, 16, 30, 17, 17, 14],
};

/** How much of a small patch at (u, v) of a box, 0 to 1 both ways and v upwards, is inked by `text`. */
function inked(text: string, u: number, v: number, du: number, dv: number): number {
  const units = text.length * 6 - 1;
  let sum = 0;
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const x = (u + ((i - 1) / 3) * du) * units,
        y = (1 - v - ((j - 1) / 3) * dv) * 7;
      if (x < 0 || y < 0 || x >= units || y >= 7) continue;
      const column = Math.floor(x) % 6;
      if (column < 5 && (LETTERS[text[Math.floor(x / 6)]][Math.floor(y)] >> (4 - column)) & 1)
        sum++;
    }
  return sum / 9;
}

const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const grain = (k: number) => {
  const s = Math.sin(k * 91.7 + 3.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Name, ground, ink and rules; `glass` is what a jar holds behind its paper. */
const LABELS = {
  tea: ['TEA', '#2c5a44', '#f1e4bf', '#cfa14a'],
  cocoa: ['COCOA', '#6a2c20', '#f2dfb2', '#d2a04c'],
  mustard: ['MUSTARD', '#dcab33', '#5e1f18', '#7c2a1e'],
  flour: ['FLOUR', '#eadfc3', '#27415f', '#b2352c'],
  biscuits: ['BISCUITS', '#a8322a', '#f6e8c6', '#e0b458'],
  oats: ['OATS', '#27415f', '#f1e4bf', '#cfa14a'],
  rice: ['RICE', '#dfe4dc', '#24625f', '#2f6a68'],
  salt: ['SALT', '#3f749c', '#f7f3e6', '#f7f3e6'],
  honey: ['HONEY', '#efe2bd', '#5b3414', '#b5762a', '#c9821f'],
  jam: ['JAM', '#f2e8d2', '#5d2038', '#8e3350', '#6d2034'],
} as const satisfies Record<string, readonly string[]>;
export type Label = keyof typeof LABELS;
const ORDER = Object.keys(LABELS) as Label[];
const CARDS = ['4d', '6d', '1d'] as const;

const [ROW_Y, ROW_H, COLUMN_X, COLUMN_W, COLUMN_Y] = [440, 68, 418, 88, 72];
/** Four along the top of the sheet, six down the column beside the windows. */
const labelAt = (i: number): Rect =>
  i < 4 ? [4 + i * 103, ROW_Y, 99, ROW_H - 2] : [COLUMN_X, COLUMN_Y + (i - 4) * 58, COLUMN_W, 55];
const GRAIN: Rect = [COLUMN_X, COLUMN_Y + 6 * 58, COLUMN_W, 32];
const BOARDS: Rect = [COLUMN_X, COLUMN_Y + 6 * 58 + 35, COLUMN_W, 32];
const cardAt = (i: number): Rect => [COLUMN_X + i * 30, COLUMN_Y + 6 * 58 + 70, 27, 18];

const uvOf = ([x, y, w, h]: Rect): Uv => [
  (x + 0.7) / 1024,
  (y + 0.7) / 512,
  (x + w - 0.7) / 1024,
  (y + h - 0.7) / 512,
];
export const labelUv = (name: Label) => uvOf(labelAt(ORDER.indexOf(name)));
export const cardUv = (i: number) => uvOf(cardAt(i % CARDS.length));
export const BOARD_UV = uvOf(GRAIN);
export const WALL_UV = uvOf(BOARDS);
/** How much of the wall one printing of its boards covers, in metres. */
export const WALL_REPEAT = 0.9;

export function paintGrocer(sheet: Paper) {
  ORDER.forEach((id, i) => {
    const [text, ground, ink, rule, held] = LABELS[id] as readonly string[];
    const rect = labelAt(i);
    const [, , w, h] = rect;
    const [paper, letters, line] = [rgb(ground), rgb(ink), rgb(rule)];
    // A long name is set narrower; the sides of a tin turn it out of sight.
    const wide = Math.min(0.45, 0.105 * text.length),
      tall = held ? 0.2 : 0.3,
      low = held ? 0.34 : 0.42;
    const printed = (u: number, v: number): Rgb => {
      let c = paper;
      // Two fine rules above and below, and a wreath of dots under the name.
      for (const y of held ? [0.24, 0.62] : [0.1, 0.14, 0.86, 0.9])
        if (Math.abs(v - y) < 0.6 / h + 0.006) c = line;
      const dots = Math.hypot(((u - 0.5) * w) / h, v - (held ? 0.285 : 0.27));
      if (!held && (dots < 0.055 || Math.abs(dots - 0.095) < 0.018)) c = line;
      return mix(
        c,
        letters,
        inked(text, (u - 0.5) / wide + 0.5, (v - low) / tall, 1 / (w * wide), 1 / (h * tall))
      );
    };
    // Light from the shop's lamps down one side of a round thing, and its edges in shade.
    const round = (u: number) =>
      0.72 + 0.34 * Math.sin(Math.PI * u) + 0.26 * Math.exp(-(((u - 0.33) / 0.07) ** 2));
    sheet.fill(
      rect,
      (u, v) => {
        let c: Rgb;
        const k = round(u);
        if (held && (v < 0.2 || v > 0.66 || Math.abs(u - 0.5) > 0.36)) {
          // Glass: what is in it, dark at the edge, the light through its shoulder.
          const full = v < 0.8 ? rgb(held) : rgb('#b9c4b8');
          c = mix(full, [255, 236, 190], 0.55 * Math.exp(-(((u - 0.3) / 0.035) ** 2)));
          c = mix(c, full, 0.2);
        } else c = printed(u, v);
        return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
      },
      () => 0.66
    );
  });
  // A planed board: long grain, a little uneven, one knot.
  const wood = rgb('#93643c');
  sheet.fill(
    GRAIN,
    (u, v) => {
      const bend = 0.05 * Math.sin(u * 7 + 1) + 0.12 * Math.exp(-(((u - 0.62) / 0.07) ** 2));
      const ring = Math.sin((v + bend * (v - 0.4) * 4) * 46 + Math.sin(u * 9) * 0.6);
      const k = 0.9 + 0.12 * ring + 0.1 * (grain(Math.floor(v * 32)) - 0.5);
      return [wood[0] * k, wood[1] * k, wood[2] * k];
    },
    () => 0.56
  );
  // Tongue-and-groove, painted buttermilk, a bead beside each joint.
  const milk = rgb('#d3c39b');
  sheet.fill(
    BOARDS,
    (u) => {
      const board = u * 8;
      const at = board - Math.floor(board);
      const k =
        (at < 0.09 ? 0.74 : at < 0.18 ? 1.05 : at < 0.25 ? 0.92 : 1) *
        (0.95 + 0.09 * grain(Math.floor(board)));
      return [milk[0] * k, milk[1] * k, milk[2] * k];
    },
    () => 0.62
  );
  CARDS.forEach((text, i) =>
    sheet.fill(
      cardAt(i),
      (u, v) =>
        mix(
          [240, 232, 208],
          [54, 40, 32],
          inked(text, (u - 0.24) / 0.52, (v - 0.2) / 0.62, 1 / 14, 1 / 11)
        ),
      () => 0.68
    )
  );
}
