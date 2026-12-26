/**
 * The garden plants' one picture (art entry E3): four tufts of leaves and four
 * kinds of flower, 256 to a cell, drawn in code.
 *
 * Leaves are grey tones about `LEAF_TONE`, flowers about `PETAL_TONE`: a
 * plant's own colour multiplies them (`GardenPlants`). Only a daisy's eye has a
 * colour here. The trees' sheet (`valleyTrees/sprayPixels.ts`) is made the same
 * way; its leaves are a tenth of a twig, too small for a pot of geraniums.
 */

import { FOLIAGE_ALPHA_TEST } from '../../textures/foliage';
import { getTexture } from '../../utils/textureGenerator';
import { stream } from '../scenery/valleyTrees/sprayPixels';
import { cutSheet } from '../scenery/valleyTrees/spraySheet';

export const SHEET_CELL = 256;
export const SHEET_COLUMNS = 4;
export const SHEET_ROWS = 2;
/** Mean linear tone of a leaf, and of a petal. */
export const LEAF_TONE = 0.4;
export const PETAL_TONE = 0.62;

const N = SHEET_CELL;
type Tint = readonly [number, number, number];
/** How dark a leaf's shade on the one beneath it is, and how many texels it reaches. */
const SHADE = 0.42,
  SHADE_REACH = 9;
const GREY: Tint = [1, 1, 1];

/** One cell: linear colour and coverage, y up, in cell units of 0 to 1. */
class Cell {
  readonly rgb = new Float32Array(N * N * 3);
  readonly alpha = new Float32Array(N * N);

  /**
   * Lays `shade` over the square of half width `reach` round (x, y). It gets the
   * place from there and answers with a tone, and its cover through `cover`.
   */
  private stamp(
    x: number,
    y: number,
    reach: number,
    tint: Tint,
    shade: (dx: number, dy: number, out: { cover: number }) => number
  ) {
    const i0 = Math.max(3, Math.floor((x - reach) * N)),
      i1 = Math.min(N - 4, Math.ceil((x + reach) * N)),
      j0 = Math.max(3, Math.floor((y - reach) * N)),
      j1 = Math.min(N - 4, Math.ceil((y + reach) * N));
    const out = { cover: 0 };
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        out.cover = 0;
        const tone = shade((i + 0.5) / N - x, (j + 0.5) / N - y, out);
        const cover = Math.min(1, out.cover);
        const k = j * N + i;
        if (cover <= 0) {
          // Just outside the edge: the shade it throws on whatever lies under it.
          const near = cover === 0 ? 0 : 1 + cover / SHADE_REACH;
          if (near > 0) for (let c = 0; c < 3; c++) this.rgb[k * 3 + c] *= 1 - SHADE * near;
          continue;
        }
        for (let c = 0; c < 3; c++)
          this.rgb[k * 3 + c] += (tone * tint[c] - this.rgb[k * 3 + c]) * cover;
        this.alpha[k] = Math.max(this.alpha[k], cover);
      }
  }

  /** A blade from (x, y) along `angle`: pointed, toothed when `teeth` is given. */
  leaf(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    tone: number,
    { broad = 0.62, teeth = 0 }: { broad?: number; teeth?: number } = {}
  ) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    this.stamp(
      x + (cos * length) / 2,
      y + (sin * length) / 2,
      length / 2 + width / 2,
      GREY,
      (dx, dy, out) => {
        const t = (dx * cos + dy * sin) / length + 0.5;
        if (t <= 0 || t >= 1) return 0;
        const s = (-dx * sin + dy * cos) / (width / 2);
        const half =
          Math.pow(Math.sin(Math.PI * Math.pow(t, broad)), 0.85) *
          (teeth ? 1 - 0.13 * (((t * teeth) % 1) * 0.9) : 1);
        out.cover = ((half - Math.abs(s)) * width * N) / 2 + 0.5;
        const rib = Math.abs(s) < 0.1 ? 0.2 : 0.05 * Math.cos((t * 5.5 - Math.abs(s) * 1.4) * 7);
        // Darkened round the edge, so that two leaves of one tone still part.
        const edge = 0.26 * Math.pow(Math.min(1, Math.abs(s) / Math.max(half, 0.05)), 4);
        return tone * (1 + (s > 0 ? 0.1 : -0.12) + rib - edge - 0.2 * (1 - t));
      }
    );
  }

  /** A round frilled leaf seen from above, notched where its stalk joins. */
  round(x: number, y: number, angle: number, radius: number, tone: number) {
    this.stamp(x, y, radius * 1.1, GREY, (dx, dy, out) => {
      const r = Math.hypot(dx, dy) / radius;
      let a = Math.atan2(dy, dx) - angle;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      const rim =
        0.93 + 0.07 * Math.cos(a * 9) - 0.75 * Math.exp(-((Math.PI - Math.abs(a)) ** 2) * 22);
      out.cover = (rim - r) * radius * N + 0.5;
      const vein = Math.pow(Math.abs(Math.cos(a * 3.5)), 26) * 0.22 * Math.min(1, r * 3);
      const zone = -0.24 * Math.exp(-((r - 0.6) ** 2) * 60);
      return tone * (1.02 + vein + zone + 0.14 * dy * (1 / radius) - 0.34 * Math.pow(r, 6));
    });
  }

  /** A petal: a rounded lobe from (x, y) outward, shaded into its throat. */
  petal(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    tone: number,
    throat = 0.45
  ) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    this.stamp(
      x + (cos * length) / 2,
      y + (sin * length) / 2,
      length / 2 + width / 2,
      GREY,
      (dx, dy, out) => {
        const t = (dx * cos + dy * sin) / length + 0.5;
        if (t <= 0 || t >= 1) return 0;
        const s = (-dx * sin + dy * cos) / (width / 2);
        const half = Math.pow(Math.sin(Math.PI * Math.pow(t, 1.7)), 0.55);
        out.cover = ((half - Math.abs(s)) * width * N) / 2 + 0.5;
        const edge = 0.22 * Math.pow(Math.min(1, Math.abs(s) / Math.max(half, 0.05)), 5);
        return tone * (1 - throat * Math.pow(1 - t, 1.5) - edge + 0.06 * s);
      }
    );
  }
  disc(x: number, y: number, radius: number, tone: number, tint: Tint = GREY) {
    this.stamp(x, y, radius * 1.1, tint, (dx, dy, out) => {
      const r = Math.hypot(dx, dy) / radius;
      out.cover = (1 - r) * radius * N + 0.5;
      return tone * (1.12 - 0.5 * r * r + 0.12 * Math.sin(dx * 420) * Math.sin(dy * 420));
    });
  }
}

/** Leaves from the middle of the cell outward, the ones behind darker. */
function tuft(
  seed: number,
  count: number,
  reach: number,
  lay: (cell: Cell, x: number, y: number, out: number, tone: number, rand: () => number) => void
) {
  const cell = new Cell(),
    rand = stream(seed);
  const spots = Array.from({ length: count }, (_, i) => {
    // Even over the disc, the outer ones first: the middle of a tuft stands forward.
    const r = reach * Math.sqrt((count - i - 0.5) / count);
    const a = i * 2.39996 + rand() * 0.5;
    return { x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r, a };
  });
  spots.forEach(({ x, y, a }, i) =>
    lay(cell, x, y, a, LEAF_TONE * (0.66 + 0.56 * (i / count) + 0.4 * rand()), rand)
  );
  return cell;
}

const draw: readonly (() => Cell)[] = [
  // box
  () =>
    tuft(3.7, 170, 0.4, (cell, x, y, out, tone, rand) => {
      const size = 0.8 + rand() * 0.4;
      cell.leaf(x, y, out + (rand() - 0.5) * 2.2, 0.1 * size, 0.062 * size, tone);
    }),
  // rose
  () =>
    tuft(9.2, 46, 0.31, (cell, x, y, out, tone, rand) => {
      const size = 0.78 + rand() * 0.42;
      cell.leaf(x, y, out + (rand() - 0.5) * 1.9, 0.205 * size, 0.128 * size, tone, {
        teeth: 11,
        broad: 0.7,
      });
    }),
  // geranium
  () =>
    tuft(5.4, 30, 0.35, (cell, x, y, out, tone, rand) => {
      cell.round(x, y, out + (rand() - 0.5) * 1.6, 0.098 + rand() * 0.034, tone);
    }),
  // herb
  () =>
    tuft(7.9, 120, 0.2, (cell, x, y, out, tone, rand) => {
      const size = 0.7 + rand() * 0.5;
      cell.leaf(x, y, out + (rand() - 0.5) * 0.9, 0.3 * size, 0.034 * size, tone, { broad: 0.8 });
    }),
  // double
  () => {
    const cell = new Cell(),
      rand = stream(2.6);
    for (let ring = 0; ring < 6; ring++) {
      const share = ring / 5,
        petals = [9, 8, 7, 6, 5, 3][ring];
      for (let i = 0; i < petals; i++) {
        const a = ((i + (ring % 2) * 0.5 + 0.2 * rand()) * Math.PI * 2) / petals;
        const from = 0.13 * (1 - share);
        const length = (0.36 - 0.24 * share) * (0.92 + 0.16 * rand());
        cell.petal(
          0.5 + Math.cos(a) * from,
          0.5 + Math.sin(a) * from,
          a,
          length,
          length * 0.92 + 0.02,
          PETAL_TONE * (1.22 - 0.42 * share + 0.14 * rand()),
          0.62
        );
      }
    }
    return cell;
  },
  // daisy
  () => {
    const cell = new Cell(),
      rand = stream(4.4);
    for (let i = 0; i < 26; i++) {
      const a = (i * Math.PI * 2 * 8) / 21 + rand() * 0.12;
      cell.petal(0.5, 0.5, a, 0.42 + 0.05 * rand(), 0.135, PETAL_TONE * (1.05 + 0.4 * rand()), 0.3);
    }
    cell.disc(0.5, 0.5, 0.125, 0.62, [1.25, 0.72, 0.08]);
    return cell;
  },
  // truss
  () => {
    const cell = new Cell(),
      rand = stream(6.1);
    for (let i = 0; i < 19; i++) {
      const r = 0.34 * Math.sqrt((18.5 - i) / 19),
        a = i * 2.39996;
      const x = 0.5 + Math.cos(a) * r,
        y = 0.5 + Math.sin(a) * r,
        turn = rand() * 6.3,
        tone = PETAL_TONE * (0.74 + 0.5 * (i / 19) + 0.2 * rand());
      for (let p = 0; p < 5; p++)
        cell.petal(x, y, turn + (p * Math.PI * 2) / 5, 0.125, 0.105, tone, 0.5);
      cell.disc(x, y, 0.014, PETAL_TONE * 0.5);
    }
    return cell;
  },
  // spire
  () => {
    const cell = new Cell(),
      rand = stream(8.3);
    cell.leaf(0.5, 0.02, Math.PI / 2, 0.96, 0.035, PETAL_TONE * 0.3);
    for (let i = 0; i < 64; i++) {
      const t = 1 - i / 64,
        wide = 0.03 + 0.17 * Math.pow(t, 0.7);
      const y = 0.97 - 0.8 * t + 0.02 * rand(),
        side = ((i * 0.618) % 1) * 2 - 1;
      const x = 0.5 + side * wide * 0.8;
      cell.petal(
        x,
        y,
        Math.PI / 2 - side * 1.1 + (rand() - 0.5) * 0.6,
        0.05 + 0.055 * t,
        0.045 + 0.05 * t,
        PETAL_TONE * (0.75 + 0.6 * rand()),
        0.4
      );
    }
    return cell;
  },
];

export interface SheetLevel {
  width: number;
  height: number;
  data: Uint8Array<ArrayBuffer>;
}

const toByte = (linear: number) => {
  const l = Math.min(1, Math.max(0, linear));
  return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
};

/**
 * The sheet and its smaller copies. Colour is averaged by coverage, so no dark
 * fringe creeps in; coverage is scaled in each cell until the same share of it
 * passes the cut as at full size, so a plant far away keeps its body.
 */
export function sheetLevels(alphaTest: number): SheetLevel[] {
  let cell: number = N;
  let cells = draw.map((make) => make()).map(({ rgb, alpha }) => ({ rgb, alpha }));
  const passing = (alpha: Float32Array, scale: number) => {
    let hit = 0;
    for (let k = 0; k < alpha.length; k++) if (alpha[k] * scale >= alphaTest) hit++;
    return hit / alpha.length;
  };
  const target = cells.map(({ alpha }) => passing(alpha, 1));
  const levels: SheetLevel[] = [];
  const write = () => {
    const width = cell * SHEET_COLUMNS,
      height = cell * SHEET_ROWS,
      data = new Uint8Array(width * height * 4);
    cells.forEach(({ rgb, alpha }, index) => {
      let low = 0.5,
        high = 6;
      if (cell === N) low = high = 1;
      else
        for (let n = 0; n < 10; n++) {
          const mid = (low + high) / 2;
          if (passing(alpha, mid) < target[index]) low = mid;
          else high = mid;
        }
      const ox = (index % SHEET_COLUMNS) * cell,
        oy = Math.floor(index / SHEET_COLUMNS) * cell;
      const bare = (index < SHEET_COLUMNS ? LEAF_TONE : PETAL_TONE) * 0.8;
      for (let j = 0; j < cell; j++)
        for (let i = 0; i < cell; i++) {
          const k = j * cell + i,
            to = ((oy + j) * width + ox + i) * 4;
          const drawn = alpha[k] > 0.004;
          for (let c = 0; c < 3; c++) data[to + c] = toByte(drawn ? rgb[k * 3 + c] : bare);
          data[to + 3] = Math.round(255 * Math.min(1, alpha[k] * high));
        }
    });
    levels.push({ width, height, data });
  };
  write();
  while (cell > 1) {
    const half = cell >> 1;
    cells = cells.map(({ rgb, alpha }) => {
      const next = { rgb: new Float32Array(half * half * 3), alpha: new Float32Array(half * half) };
      for (let j = 0; j < half; j++)
        for (let i = 0; i < half; i++) {
          let sum = 0;
          const to = j * half + i;
          for (let q = 0; q < 4; q++) {
            const k = (j * 2 + (q >> 1)) * cell + i * 2 + (q & 1);
            sum += alpha[k];
            for (let c = 0; c < 3; c++) next.rgb[to * 3 + c] += alpha[k] * rgb[k * 3 + c];
          }
          next.alpha[to] = sum / 4;
          if (sum > 0) for (let c = 0; c < 3; c++) next.rgb[to * 3 + c] /= sum;
        }
      return next;
    });
    cell = half;
    write();
  }
  // The last two levels, 2 x 1 and 1 x 1, complete the chain the card expects.
  const last = levels[levels.length - 1];
  for (const [width, height] of [
    [2, 1],
    [1, 1],
  ]) {
    const data = new Uint8Array(width * height * 4);
    for (let k = 0; k < width * height; k++) data.set(last.data.subarray(k * 4, k * 4 + 4), k * 4);
    levels.push({ width, height, data });
  }
  return levels;
}

/** The sheet as a picture. The startup workers paint it once E3 is on for everybody. */
export const gardenSheet = () =>
  getTexture('garden-plants-v1', () => cutSheet('garden-plants', sheetLevels(FOLIAGE_ALPHA_TEST)));
