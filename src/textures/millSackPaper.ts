/**
 * THE PAPER OF A FILLED SACK: where it is creased, and what that does to its
 * print. `millSackPrint.ts` paints with it and makes the relief map from it.
 *
 * Everything here is laid out on the skin unrolled, in metres of the full-size
 * sack, so that a crease runs on over every edge:
 *   round  across the top from its middle (0), over the long edge and down the side
 *   along  the length from the middle (0), over the end and down to the seam
 * The two long sides wear one picture, turned end for end, and so do the two
 * ends. Whatever comes near an edge of the top is therefore there twice, the
 * second time turned half round; what is there once keeps to the middle. The
 * underside wears the top's picture too, so the lower half of a side or an end
 * is its upper half turned half round, and creases run on under the sack.
 *
 * Pure numbers: the same paper every time, in the game, a worker or a test. All the
 * mill's flours are packed in it, so it is worked out once.
 */
export type SackPanel = 'face' | 'side' | 'end';

export interface SackSize {
  readonly width: number;
  readonly height: number;
  readonly length: number;
}

/** The tape over the sewn mouth and its thread, in metres down the end from its top edge. */
export const SACK_TAPE = {
  top: 0.1,
  height: 0.046,
  thread: { from: 0.0195, height: 0.0065, start: 0.012, pitch: 0.021, long: 0.0135 },
} as const;

/** One value for every texel of a panel and of a margin round it. */
export interface PaperField {
  readonly columns: number;
  readonly rows: number;
  /** Texels to the metre. */
  readonly scale: number;
  /** Metres that the paper stands out. */
  readonly relief: Float32Array;
  /** 0 to 1: how deep a texel lies in a fold. */
  readonly fold: Float32Array;
  /** 0 to 1: how far it stands out on the ridge of a crease. */
  readonly ridge: Float32Array;
  /** 0 to 1: flour left by the filling and by hands. */
  readonly flour: Float32Array;
}
/** Texels of margin round a panel's own. */
export const PAPER_MARGIN = 6;
/** Which paper: another number, other creases. */
const SEED = 7919;

const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Repeatable numbers, 0 to 1, one after another. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const corner = (x: number, y: number): number => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
/** Smooth noise, -1 to 1, one cell to a unit. */
const noise = (x: number, y: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const low = corner(i, j) + (corner(i + 1, j) - corner(i, j)) * su;
  const high = corner(i, j + 1) + (corner(i + 1, j + 1) - corner(i, j + 1)) * su;
  return low + (high - low) * sv;
};

interface Crease {
  /** Its middle, and the way it runs, as a cosine (round) and a sine (along). */
  round: number;
  along: number;
  cos: number;
  sin: number;
  /** Half its length and half its width. */
  long: number;
  wide: number;
  /** Metres: below zero a fold, above it a ridge. */
  deep: number;
  bend: number;
  /** How sharp the paper breaks along the line: 1 is a knife fold, 2 is soft. */
  soft: number;
  /** It starts full at its far end, under the tape, and dies out over the paper. */
  sewn: boolean;
  /** Kept off the edges, because it is there only once. */
  single: boolean;
}

function creasesOf(size: SackSize): Crease[] {
  const next = dice(SEED);
  const halfWidth = size.width / 2;
  const halfHeight = size.height / 2;
  const halfLength = size.length / 2;
  const seam = halfLength + SACK_TAPE.top + 0.012;
  const all: Crease[] = [];
  const add = (
    round: number,
    along: number,
    angle: number,
    long: number,
    wide: number,
    deep: number,
    soft: number,
    kind: 'sewn' | 'corner' | 'pair' | 'single'
  ) => {
    const crease: Crease = {
      round,
      along,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      long,
      wide,
      deep,
      bend: (next() - 0.5) * 0.2,
      soft,
      sewn: kind === 'sewn' || kind === 'corner',
      single: kind === 'single',
    };
    all.push(crease);
    // The other copy, turned half round. A corner's fold lies on the side alone, where one
    // picture serves both: each end has its own already.
    if (kind === 'sewn' || kind === 'pair')
      all.push({ ...crease, round: -round, along: -along, cos: -crease.cos, sin: -crease.sin });
  };
  // Gathers that the sewn mouth pulls into the paper: most are short, a few run far on
  // to the face, and those by the corners lean in.
  const GATHERS = 19;
  for (let k = 0; k < GATHERS; k++) {
    const at = ((k + 0.1 + 0.8 * next()) / GATHERS) * 2 - 1;
    const round = at * (halfWidth + 0.02);
    const byCorner = smooth(0.12, 0.26, Math.abs(round));
    const run = 0.13 + 0.24 * next() ** 2.4 + 0.07 * byCorner;
    const lean = -round * (0.5 + 0.9 * byCorner * next()) + (next() - 0.5) * 0.28;
    const deep = (0.0013 + 0.0036 * next() ** 1.5) * (next() < 0.7 ? -1 : 0.8);
    add(
      round - (Math.sin(lean) * run) / 2,
      seam - (Math.cos(lean) * run) / 2,
      Math.PI / 2 - lean,
      run / 2,
      0.012 + 0.018 * next(),
      deep,
      deep < 0 ? 1.45 : 2,
      'sewn'
    );
  }
  // From each corner a fold runs in along the side, above the tape and below it.
  for (const up of [-1, 1])
    for (const end of [-1, 1]) {
      const run = 0.15 + 0.1 * next();
      const lean = up * (0.24 + 0.24 * next());
      add(
        halfWidth + halfHeight - up * 0.014 - (Math.sin(lean) * run) / 2,
        end * (halfLength + 0.012 - (Math.cos(lean) * run) / 2),
        end * (Math.PI / 2 - lean),
        run / 2,
        0.018 + 0.012 * next(),
        -(0.0024 + 0.0018 * next()),
        1.4,
        'corner'
      );
    }
  // Buckles over the long edges, where a full tube bends two ways at once.
  for (let k = 0; k < 7; k++)
    add(
      halfWidth + 0.015 + (next() - 0.5) * 0.05,
      -halfLength + 0.12 + ((k + next()) / 7) * (size.length - 0.24),
      (next() - 0.5) * 0.9,
      0.05 + 0.06 * next(),
      0.018 + 0.018 * next(),
      (next() < 0.6 ? -1 : 0.8) * (0.0012 + 0.002 * next()),
      1.5,
      'pair'
    );
  // Long shallow folds from being carried and dropped, and folds that lean where the
  // filling hangs down the sides.
  for (let k = 0; k < 17; k++)
    add(
      (next() - 0.5) * size.width * 0.86,
      (next() - 0.5) * size.length * 0.86,
      (next() - 0.5) * 1.5 + (next() < 0.35 ? Math.PI / 2 : 0),
      0.06 + 0.13 * next(),
      0.024 + 0.04 * next(),
      (next() < 0.55 ? -1 : 1) * (0.0012 + 0.0027 * next()),
      1.2,
      'single'
    );
  for (let k = 0; k < 7; k++)
    add(
      halfWidth + halfHeight + (next() - 0.5) * 0.1,
      (next() - 0.5) * size.length * 0.84,
      (next() - 0.5) * 1.1,
      0.06 + 0.09 * next(),
      0.022 + 0.034 * next(),
      (next() < 0.6 ? -1 : 1) * (0.0012 + 0.0024 * next()),
      1.25,
      'pair'
    );
  // The fine crackle that says paper and not cloth.
  for (let k = 0; k < 90; k++) {
    const pair = k % 2 === 0;
    add(
      (next() - 0.5) * (pair ? size.width + size.height * 2 : size.width * 0.9),
      (next() - 0.5) * size.length * (pair ? 1.2 : 0.92),
      next() * Math.PI,
      0.014 + 0.045 * next() ** 1.6,
      0.006 + 0.012 * next(),
      (next() < 0.55 ? -1 : 1) * (0.0003 + 0.0007 * next()),
      1.15,
      pair ? 'pair' : 'single'
    );
  }
  return all;
}

/** A run of rows on which the skin lies straight: where a texel is, and what a step moves it. */
interface Stretch {
  readonly fromRow: number;
  readonly toRow: number;
  readonly round: readonly [at: number, perColumn: number, perRow: number];
  readonly along: readonly [at: number, perColumn: number, perRow: number];
}

function stretchesOf(
  panel: SackPanel,
  size: SackSize,
  columns: number,
  rows: number
): readonly Stretch[] {
  const halfWidth = size.width / 2;
  const halfHeight = size.height / 2;
  const halfLength = size.length / 2;
  const x = (panel === 'side' ? size.length : size.width) / columns;
  const y = (panel === 'face' ? size.length : size.height) / rows;
  const whole = { fromRow: -PAPER_MARGIN, toRow: rows + PAPER_MARGIN };
  const [i, j] = [0.5 * x, 0.5 * y];
  if (panel === 'face')
    return [{ ...whole, round: [i - halfWidth, x, 0], along: [j - halfLength, 0, y] }];
  if (panel === 'side')
    return [{ ...whole, round: [halfWidth + j, 0, y], along: [halfLength - i, -x, 0] }];
  // The end comes down from the top to the seam, and up to it from below.
  const middle = Math.round(rows / 2);
  return [
    {
      fromRow: -PAPER_MARGIN,
      toRow: middle,
      round: [i - halfWidth, x, 0],
      along: [halfLength + j, 0, y],
    },
    {
      fromRow: middle,
      toRow: rows + PAPER_MARGIN,
      round: [halfWidth - i, -x, 0],
      along: [halfLength + 2 * halfHeight - j, 0, -y],
    },
  ];
}

const papers = new Map<string, PaperField>();

/** One panel of the sack, `columns` by `rows` texels, from its top left. Kept: two sheets read it. */
export function sackPaper(
  size: SackSize,
  panel: SackPanel,
  columns: number,
  rows: number
): PaperField {
  const key = [panel, columns, rows].join();
  const known = papers.get(key);
  if (known) return known;
  const width = columns + PAPER_MARGIN * 2;
  const height = rows + PAPER_MARGIN * 2;
  const relief = new Float32Array(width * height);
  const flour = new Float32Array(width * height);
  const scale = columns / (panel === 'side' ? size.length : size.width);
  const halfWidth = size.width / 2;
  const halfLength = size.length / 2;
  const creases = creasesOf(size);
  const once = (round: number, along: number) =>
    0.0036 * noise(round / 0.105 + SEED, along / 0.13) +
    0.0015 * noise(round / 0.045 + 9, along / 0.05 + SEED);
  const marks = (round: number, along: number) =>
    0.55 * noise(round / 0.1 + 31, along / 0.12 + SEED) +
    0.35 * noise(round / 0.042 + SEED, along / 0.05 + 17) +
    0.25 * noise(round / 0.017 + 3, along / 0.019 + SEED);
  /** 0 at the edges of the top and beyond them, 1 in the middle of it. */
  const inside = (round: number, along: number) =>
    panel === 'face'
      ? smooth(0, 0.07, Math.min(halfWidth - Math.abs(round), halfLength - Math.abs(along)))
      : 0;
  for (const { fromRow, toRow, round: r, along: l } of stretchesOf(panel, size, columns, rows)) {
    for (let row = fromRow; row < toRow; row++)
      for (let column = -PAPER_MARGIN; column < columns + PAPER_MARGIN; column++) {
        const round = r[0] + r[1] * column + r[2] * row;
        const along = l[0] + l[1] * column + l[2] * row;
        const at = (row + PAPER_MARGIN) * width + column + PAPER_MARGIN;
        const own = inside(round, along);
        const both = (f: (a: number, b: number) => number) =>
          own >= 1
            ? f(round, along)
            : own * f(round, along) + (1 - own) * 0.7 * (f(round, along) + f(-round, -along));
        relief[at] = both(once);
        // Most by the mouth, where it was filled, and in soft patches where it was held.
        const mouth = 0.42 * Math.exp(-Math.max(0, halfLength - Math.abs(along)) / 0.06);
        flour[at] = smooth(0.18, 0.95, both(marks) + mouth);
      }
    // Each crease only over the texels it can reach.
    for (const crease of creases) {
      const spread = crease.wide * 1.6;
      const reachRound = Math.abs(crease.cos) * crease.long + spread;
      const reachAlong = Math.abs(crease.sin) * crease.long + spread;
      const range = (
        [at, perColumn, perRow]: Stretch['round'],
        middle: number,
        reach: number
      ): readonly [onRows: boolean, from: number, to: number] => {
        const step = perColumn || perRow;
        const ends = [(middle - reach - at) / step, (middle + reach - at) / step];
        return [perColumn === 0, Math.floor(Math.min(...ends)), Math.ceil(Math.max(...ends))];
      };
      let [top, bottom, left, right] = [
        fromRow,
        toRow - 1,
        -PAPER_MARGIN,
        columns + PAPER_MARGIN - 1,
      ];
      for (const [onRows, from, to] of [
        range(r, crease.round, reachRound),
        range(l, crease.along, reachAlong),
      ])
        if (onRows) [top, bottom] = [Math.max(top, from), Math.min(bottom, to)];
        else [left, right] = [Math.max(left, from), Math.min(right, to)];
      for (let row = top; row <= bottom; row++)
        for (let column = left; column <= right; column++) {
          const round = r[0] + r[1] * column + r[2] * row;
          const along = l[0] + l[1] * column + l[2] * row;
          const [a, b] = [round - crease.round, along - crease.along];
          const t = (a * crease.cos + b * crease.sin) / crease.long;
          if (t <= -1 || t >= 1) continue;
          const wide = crease.wide * (crease.sewn ? 1.15 - 0.4 * t : 1 - 0.45 * Math.abs(t));
          const off = Math.abs(
            b * crease.cos - a * crease.sin + crease.bend * crease.long * (t * t - 0.4)
          );
          if (off >= wide) continue;
          const fade = crease.sewn ? smooth(-1, 0.5, t) : (1 - t * t) ** 2;
          relief[(row + PAPER_MARGIN) * width + column + PAPER_MARGIN] +=
            crease.deep *
            fade *
            (1 - off / wide) ** crease.soft *
            (crease.single ? inside(round, along) : 1);
        }
    }
  }
  if (panel === 'side')
    for (const values of [relief, flour]) turnUnder(values, width, height, scale);
  if (panel === 'end') sewMouth(relief, columns, rows, scale);
  const { fold, ridge } = shadeOf(relief, width, height);
  const paper = { columns, rows, scale, relief, fold, ridge, flour };
  papers.set(key, paper);
  return paper;
}

/** Half the height, in metres, over which one half of a side goes over into the other. */
const TURN = 0.03;

/** Gives a side its upper half again below, turned half round. */
function turnUnder(values: Float32Array, width: number, height: number, scale: number) {
  for (let y = 0; y < height / 2; y++) {
    const upper = 0.5 + 0.5 * smooth(0, TURN, ((height - 1) / 2 - y) / scale);
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      const turned = values.length - 1 - at;
      values[at] = values[turned] = upper * values[at] + (1 - upper) * values[turned];
    }
  }
}

/** The tape lies on the gathers, and the thread draws it in. */
function sewMouth(relief: Float32Array, columns: number, rows: number, scale: number) {
  const { top, height, thread } = SACK_TAPE;
  const width = columns + PAPER_MARGIN * 2;
  const middle = top + thread.from + thread.height / 2;
  for (let row = -PAPER_MARGIN; row < rows + PAPER_MARGIN; row++) {
    const down = (row + 0.5) / scale;
    const on =
      smooth(top - 0.002, top + 0.001, down) * (1 - smooth(-0.001, 0.002, down - top - height));
    if (on === 0) continue;
    const groove = Math.exp(-(((down - middle) / 0.007) ** 2));
    for (let column = -PAPER_MARGIN; column < columns + PAPER_MARGIN; column++) {
      const across = (column + 0.5) / scale;
      const at = (row + PAPER_MARGIN) * width + column + PAPER_MARGIN;
      const beat = (((across - thread.start) / thread.pitch) % 1) * thread.pitch;
      const stitch = Math.abs(down - middle) < thread.height / 2 && beat > 0 && beat < thread.long;
      relief[at] =
        relief[at] * (1 - 0.72 * on) +
        on * (0.0024 + 0.0005 * noise(across / 0.012 + SEED, down / 0.03)) +
        on * (stitch ? 0.0008 : -0.001 * groove);
    }
  }
}

/** Where light does not reach, and where the paper is rubbed: from the relief alone. */
function shadeOf(relief: Float32Array, width: number, height: number) {
  const fold = new Float32Array(relief.length);
  const ridge = new Float32Array(relief.length);
  const at = (x: number, y: number) =>
    relief[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const here = relief[y * width + x];
      const near = (at(x - 2, y) + at(x + 2, y) + at(x, y - 2) + at(x, y + 2)) / 4;
      const far =
        (at(x - 6, y) +
          at(x + 6, y) +
          at(x, y - 6) +
          at(x, y + 6) +
          at(x - 4, y - 4) +
          at(x + 4, y - 4) +
          at(x - 4, y + 4) +
          at(x + 4, y + 4)) /
        8;
      const sharp = (here - near) / 0.0012;
      fold[y * width + x] = Math.min(
        1,
        Math.max(0, -0.45 * sharp - (0.55 * (here - far)) / 0.0024)
      );
      ridge[y * width + x] = Math.min(1, Math.max(0, 1.1 * sharp - 0.2));
    }
  return { fold, ridge };
}
