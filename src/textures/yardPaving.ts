/**
 * The mill yard's old paving as one trim sheet: rough grass, kerb stone, flush
 * granite edging, a brick gutter with its iron grates, and close-laid granite
 * setts (art entry D20).
 *
 * One sheet for all five, so every strip of old ground in both yards is one
 * material and one draw. U runs along the strip and repeats every
 * `YARD_SHEET.metres`; V runs across it, and each kind of ground owns a band of
 * V that nothing tiles across. The bands lie in the order they meet on the
 * ground, so the blur of a far mip mixes neighbours that really are neighbours.
 *
 * Colour, relief and roughness come from one height field, written once, so a
 * joint is dark, sunk and rough in the same texel. Working if a wall of setts
 * read from above shows single stones, and nothing repeats inside 8 m.
 */
import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
} from '../utils/textureGenerator';
import { artOn } from '../runtime/artSwitches';

/**
 * endGround: setts are laid by hand to a string line. A course keeps to its own line within
 * a centimetre and is a little higher or lower than the next, and every stone is cut a
 * little out of square; the old ones all swayed together, and the whole sheet rippled.
 * Dirt and damp keep to whole stones and to the joints, which is where rain leaves them.
 * ART endGround: the old courses (`sway`) go when endGround is on for good.
 */
const TO_A_LINE = artOn('endGround');
/** The joints of the setts' band that runs of 28, 24 and 52 courses and the lanes' channel end on. */
const CUT_COURSES: ReadonlySet<number> = new Set([1, 3, 5, 23]);

const SIZE = 1024;
const METRES = 8;
const PX = SIZE / METRES;

/** One band: where it lies in the sheet (metres of V) and how wide it is. */
export interface YardSheetBand {
  readonly from: number;
  readonly width: number;
}

/** Texels each band is carried past its own edge, so mips do not pull in the next. */
const BLEED = 5;
const px = (from: number, width: number): YardSheetBand => ({
  from: from / PX,
  width: width / PX,
});

/** Course height of the setts, one row of stones: 16 texels, 0.125 m. */
const SETT_ROW_PX = 16;
/** Rows of setts in the sheet's band. */
const SETT_ROWS = 29;

export const YARD_SHEET = {
  metres: METRES,
  bed: px(BLEED, 384),
  kerb: px(384 + BLEED * 3, 38),
  edging: px(422 + BLEED * 5, 19),
  gutter: px(441 + BLEED * 7, 64),
  setts: px(505 + BLEED * 9, SETT_ROW_PX * SETT_ROWS),
} as const;

/** One iron grate in the gutter per sheet, at this distance along it. */
export const GUTTER_GRATE = { at: 2.4, length: 0.5, bars: 9 } as const;
/** How far the gutter's middle lies below its edges, metres (relief only). */
const GUTTER_DISH = 0.022;

const fract = (v: number) => v - Math.floor(v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Integer lattice hash, 0 to 1. */
const cell = (x: number, y: number, seed: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * A 256 x 256 field of value noise in [0, 1] that wraps both ways, features
 * `period` texels wide with a half-weight octave under them. Read by texel, so
 * the whole sheet costs array reads rather than a million interpolations.
 */
const noiseTile = (period: number, seed: number): Float32Array => {
  const n = 256;
  const out = new Float32Array(n * n);
  for (const [step, weight, s] of [
    [period, 0.65, seed],
    [period / 2, 0.35, seed + 17],
  ] as const) {
    const count = n / step;
    for (let y = 0; y < n; y += 1) {
      const gy = Math.floor(y / step);
      const fy = smooth(0, 1, y / step - gy);
      const y1 = (gy + 1) % count;
      for (let x = 0; x < n; x += 1) {
        const gx = Math.floor(x / step);
        const fx = smooth(0, 1, x / step - gx);
        const x1 = (gx + 1) % count;
        out[y * n + x] +=
          weight *
          mix(
            mix(cell(gx, gy, s), cell(x1, gy, s), fx),
            mix(cell(gx, y1, s), cell(x1, y1, s), fx),
            fy
          );
      }
    }
  }
  return out;
};

/** The joints of one course along the sheet: stone ends in metres, wrapping at 8 m. */
const courseJoints = (row: number, seed: number, mean: number, spread: number): Float64Array => {
  const count = Math.round(METRES / mean);
  const joints = new Float64Array(count + 1);
  let run = 0;
  for (let i = 0; i < count; i += 1) {
    joints[i] = run;
    run += mean * (1 + (cell(i, row, seed) - 0.5) * spread);
  }
  const start = cell(row, 3, seed) * mean;
  for (let i = 0; i < count; i += 1) joints[i] = (joints[i] / run) * METRES + start;
  joints[count] = METRES + start;
  return joints;
};

/** Granite, whinstone and the odd warm sandstone, as display colours. */
const SETT_TONES = [
  [0.6, 0.575, 0.53],
  [0.53, 0.52, 0.5],
  [0.62, 0.56, 0.48],
  [0.47, 0.475, 0.48],
  [0.56, 0.5, 0.44],
  [0.66, 0.62, 0.56],
] as const;

interface YardSheetData {
  readonly colour: Uint8Array;
  readonly normal: Uint8Array;
  readonly rough: Uint8Array;
}

/** Paint the sheet: colour, tangent normals and roughness from one height field. */
export function paintYardPaving(): YardSheetData {
  const height = new Float32Array(SIZE * SIZE);
  const colour = new Uint8Array(SIZE * SIZE * 4);
  const rough = new Uint8Array(SIZE * SIZE * 4);
  const coarse = noiseTile(64, 5);
  const middle = noiseTile(32, 23);
  const fine = noiseTile(8, 41);
  const grit = noiseTile(4, 67);
  const at = (tile: Float32Array, x: number, y: number) => tile[((y & 255) << 8) | (x & 255)] - 0.5;

  const put = (i: number, r: number, g: number, b: number, h: number, ro: number) => {
    height[i] = h;
    const o = i * 4;
    colour[o] = clamp01(r) * 255;
    colour[o + 1] = clamp01(g) * 255;
    colour[o + 2] = clamp01(b) * 255;
    colour[o + 3] = 255;
    rough[o] = rough[o + 1] = rough[o + 2] = clamp01(ro) * 255;
    rough[o + 3] = 255;
  };

  /**
   * One laid stone or brick. `along` and `across` are metres from its nearest
   * joint; returns 0 in the joint and 1 on the worn face, through a rounded arris.
   */
  const face = (along: number, across: number, joint: number, arris: number) => {
    const a = along - joint / 2;
    const b = across - joint / 2;
    if (a <= 0 || b <= 0) return 0;
    // A rounded corner: distance to the inner rectangle's edge.
    const ax = Math.max(0, arris - a);
    const bx = Math.max(0, arris - b);
    return smooth(0, 1, 1 - Math.hypot(ax, bx) / arris);
  };

  const bands: ((x: number, local: number, y: number, i: number) => void)[] = [];

  // ROUGH GRASS, worn to soil where it meets the kerb, with clover and leaf litter.
  const bedPx = 384;
  bands.push((x, local, y, i) => {
    const edge = Math.min(local, bedPx - local) / PX;
    const patch = at(middle, x, y) + 0.6 * at(coarse, x + 91, y + 13);
    const blade = at(fine, x + 19, y + 53) * 0.5 + at(grit, x + 7, y + 31) * 0.9;
    const clump = at(fine, x + 37, y + 101);
    const soil = 1 - smooth(0.06, 0.34, edge + patch * 0.4 + clump * 0.12);
    const dry = smooth(0.08, 0.32, at(coarse, x + 40, y + 200) + clump * 0.4);
    const light = 1 + blade * 0.62 + clump * 0.34 + patch * 0.18;
    let r = mix(0.275, 0.4, dry) * light;
    let g = mix(0.33, 0.385, dry) * light;
    let b = mix(0.17, 0.225, dry) * light;
    const earth = 1 + at(grit, x, y) * 0.5 + at(fine, x + 9, y) * 0.3;
    r = mix(r, 0.29 * earth, soil);
    g = mix(g, 0.235 * earth, soil);
    b = mix(b, 0.17 * earth, soil);
    put(i, r, g, b, (1 - soil) * 0.012 + blade * 0.009 + clump * 0.008, 0.97);
  });

  // KERB STONE for the raised beds: the top is the upper part of the band.
  const kerbJoints = courseJoints(0, 301, 0.92, 0.12);
  const stoneRow =
    (joints: Float64Array, widthPx: number, seed: number, base: number) =>
    (x: number, local: number, y: number, i: number) => {
      const u = (x + 0.5) / PX;
      let k = 0;
      const uu = u < joints[0] ? u + METRES : u;
      while (k < joints.length - 2 && uu >= joints[k + 1]) k += 1;
      const along = Math.min(uu - joints[k], joints[k + 1] - uu);
      const across = Math.min(local + 0.5, widthPx - local - 0.5) / PX + 0.004;
      const f = face(along, across, 0.008, 0.014);
      const tone = 1 + (cell(k, seed, 7) - 0.5) * 0.18;
      const speck = at(grit, x, y) * 0.16 + at(fine, x + 60, y) * 0.1 + at(middle, x, y) * 0.16;
      const damp = smooth(0.02, 0.3, at(middle, x + 150, y + 60)) * 0.12;
      const l = base * tone * (1 + speck) * mix(0.5, 1, f) * (1 - damp);
      put(i, l * 1.02, l, l * 0.945, f * 0.006 + speck * 0.004, mix(0.95, 0.8, f));
    };
  bands.push(stoneRow(kerbJoints, 38, 1, 0.56));
  bands.push(stoneRow(courseJoints(0, 404, 0.86, 0.3), 19, 2, 0.52));

  // THE GUTTER: five courses of old brick laid lengthwise into a shallow dish,
  // dark and green along the bottom, with one iron grate.
  const gutterPx = 64;
  const courses = 5;
  const coursePx = gutterPx / courses;
  const brickJoints = Array.from({ length: courses }, (_, row) =>
    courseJoints(row, 517, 0.222, 0.04)
  );
  bands.push((x, local, y, i) => {
    const u = (x + 0.5) / PX;
    const row = Math.min(courses - 1, Math.floor((local + 0.5) / coursePx));
    const joints = brickJoints[row];
    const uu = u < joints[0] ? u + METRES : u;
    let k = Math.floor((uu - joints[0]) / 0.2222);
    k = Math.max(0, Math.min(joints.length - 2, k));
    while (k > 0 && uu < joints[k]) k -= 1;
    while (k < joints.length - 2 && uu >= joints[k + 1]) k += 1;
    const inRow = local + 0.5 - row * coursePx;
    const f = face(
      Math.min(uu - joints[k], joints[k + 1] - uu),
      Math.min(inRow, coursePx - inRow) / PX,
      0.009,
      0.012
    );
    const t = ((local + 0.5) / gutterPx) * 2 - 1;
    const dish = -GUTTER_DISH * (1 - t * t);
    const id = cell(k, row, 91);
    const tone = 0.86 + id * 0.3 + at(fine, x, y) * 0.22 + at(grit, x, y) * 0.18;
    const over = cell(k, row, 92) > 0.84 ? 0.62 : 1;
    const silt = (1 - Math.abs(t)) * (0.55 + at(middle, x, y + 30) * 0.9);
    // endGround: moss keeps to the joints; over the bricks it was a row of black blots.
    const moss =
      smooth(0.12, 0.5, silt * 0.7 + at(middle, x + 70, y) * 0.8) *
      mix(0.9, TO_A_LINE ? 0.08 : 0.35, f);
    let r = 0.52 * tone * mix(1, over, 0.8);
    let g = 0.345 * tone * mix(1, over, 0.55);
    let b = 0.275 * tone * mix(1, over, 0.25);
    const mortar = 0.35 * (1 + at(grit, x, y) * 0.3);
    r = mix(mortar, r, f);
    g = mix(mortar * 0.97, g, f);
    b = mix(mortar * 0.86, b, f);
    const wet = 1 - (TO_A_LINE ? 0.14 : 0.3) * clamp01(silt);
    r = mix(r * wet, 0.2, moss * 0.62);
    g = mix(g * wet, 0.245, moss * 0.62);
    b = mix(b * wet, 0.115, moss * 0.62);
    let h = dish + f * 0.007 + (id - 0.5) * 0.003;
    let ro = mix(0.95, 0.8, f) - 0.12 * clamp01(silt);
    // The grate: a cast frame let into the bottom of the dish, slots across it.
    const gx = u - GUTTER_GRATE.at;
    const half = GUTTER_GRATE.length / 2;
    const gz = Math.abs(t) * (gutterPx / PX / 2);
    if (Math.abs(gx) < half && gz < 0.17) {
      const rim = Math.max(Math.abs(gx) - (half - 0.035), gz - 0.135);
      const bar = fract(((gx + half) / GUTTER_GRATE.length) * GUTTER_GRATE.bars);
      const open = rim < 0 && bar > 0.42 && gz > 0.012;
      // endGround: worn bright by boots, so from a few metres it is a grate and not a hole.
      const iron = (TO_A_LINE ? 0.37 : 0.2) + at(fine, x, y) * 0.07;
      const rust = smooth(0.05, 0.3, at(middle, x + 11, y + 90));
      r = open ? 0.035 : iron + rust * 0.13;
      g = open ? 0.035 : iron + rust * 0.045;
      b = open ? 0.035 : iron;
      h = open ? dish - 0.03 : dish + 0.004;
      ro = open ? 1 : 0.62;
    }
    put(i, r, g, b, h, ro);
  });

  // THE SETTS: coursed stones, each its own colour, height and slight lean.
  const settJoints = Array.from({ length: SETT_ROWS }, (_, row) =>
    courseJoints(row, 733, 0.205, 0.55)
  );
  const settsPx = SETT_ROW_PX * SETT_ROWS;
  const rowCursor = new Int32Array(SETT_ROWS + 2);
  /**
   * endGround: the joint below a course, texels up the band: its own height and its own slow
   * drift. Where a run or a lane's channel ends on a joint (`yardGroundGeometry.ts`) it is true.
   */
  const bedLine = (course: number, x: number): number =>
    course <= 0 || course >= SETT_ROWS || CUT_COURSES.has(course)
      ? Math.max(0, Math.min(SETT_ROWS, course)) * SETT_ROW_PX
      : course * SETT_ROW_PX +
        (cell(course, 5, 149) - 0.5) * 2.6 +
        at(coarse, x + course * 83, course * 59) * 2.2 +
        at(middle, x + course * 47, course * 31) * 0.9;
  bands.push((x, local, y, i) => {
    const u = (x + 0.5) / PX;
    // Courses wander a few millimetres along the wall.
    const sway = at(coarse, x, 7) * 3.2 + at(middle, x + 33, y) * 2.4;
    const v = Math.max(0.01, Math.min(settsPx - 0.01, local + 0.5 + (TO_A_LINE ? 0 : sway)));
    let row = Math.min(SETT_ROWS - 1, Math.floor(v / SETT_ROW_PX));
    if (TO_A_LINE) {
      if (v < bedLine(row, x)) row -= 1;
      else if (v >= bedLine(row + 1, x)) row += 1;
    }
    const joints = settJoints[row];
    const uu = TO_A_LINE ? u : u + at(middle, x + 80, y + 17) * 0.022;
    const w = uu < joints[0] ? uu + METRES : uu;
    let k = rowCursor[row];
    if (k > joints.length - 2 || w < joints[k]) k = 0;
    while (k < joints.length - 2 && w >= joints[k + 1]) k += 1;
    rowCursor[row] = k;
    const bed = TO_A_LINE ? bedLine(row, x) : row * SETT_ROW_PX;
    const high = TO_A_LINE ? bedLine(row + 1, x) - bed : SETT_ROW_PX;
    const inRow = Math.max(0, Math.min(high, v - bed));
    // endGround: the end of a stone is not square to its course, nor its edge a ruled line.
    const cut = (end: number) =>
      TO_A_LINE
        ? (cell(end % (joints.length - 1), row, 150) - 0.5) * 0.034 * (inRow / high - 0.5)
        : 0;
    const length = joints[k + 1] + cut(k + 1) - joints[k] - cut(k);
    const du = w - joints[k] - cut(k);
    const chipped = TO_A_LINE
      ? Math.max(0, at(fine, x + 13, y + 71) * 0.012 + at(grit, x + 5, y + 19) * 0.008)
      : 0;
    const f = face(
      Math.min(du, length - du) - chipped,
      Math.min(inRow, high - inRow) / PX - chipped,
      TO_A_LINE ? 0.006 + cell(k, row, 151) * 0.007 : 0.008,
      TO_A_LINE ? 0.016 + cell(k, row, 152) * 0.012 : 0.022
    );
    // endGround: where the stone lies, so that it is all of it dirty, damp or sunk, or none.
    const midX = TO_A_LINE ? Math.floor((joints[k] + length / 2) * PX) : x;
    const midY = TO_A_LINE ? y - Math.round(local - (row + 0.5) * SETT_ROW_PX) : y;
    const id = cell(k, row, 137);
    const tones = SETT_TONES[Math.floor(id * SETT_TONES.length)];
    const lean = (cell(k, row, 138) - 0.5) * (du / length - 0.5);
    const sit = (cell(k, row, 139) - 0.5) * 0.008;
    const crown = 1 - ((du / length) * 2 - 1) ** 2 * 0.5 - ((inRow / high) * 2 - 1) ** 2 * 0.5;
    const speck = at(grit, x + k * 7, y) * 0.2 + at(fine, x, y + k * 5) * 0.14;
    // The wall side of the band (the top of it) keeps the damp, and its moss.
    const wall = smooth(settsPx * 0.62, settsPx, v);
    const damp = clamp01(at(coarse, midX + 120, midY + 77) * 1.5 + 0.28 + wall * 0.45);
    const tone = (0.88 + cell(k, row, 140) * 0.24) * (1 + speck) * mix(0.8, 1, f);
    const moss =
      smooth(0.3, 0.8, damp + at(middle, x, y + 55) * 0.9) * mix(0.95, 0.08 + wall * 0.18, f);
    const joint = 0.27 * (1 + at(grit, x, y) * 0.5);
    let r = mix(joint * 1.06, tones[0] * tone, f);
    let g = mix(joint, tones[1] * tone, f);
    let b = mix(joint * 0.86, tones[2] * tone, f);
    if (TO_A_LINE) {
      // Stones that have sunk hold the dirt, each as much as it has sunk; weeds stand in the
      // joints of some places, and here and there a stone was put in later.
      const low = at(coarse, midX + 200, midY + 160) + (cell(k, row, 153) - 0.5) * 0.3;
      const sunk = smooth(0.02, 0.3, low) * f;
      const weed = smooth(0.08, 0.24, at(middle, x + 150, y + 210)) * (1 - f);
      const later = cell(k, row, 154) > 0.97 ? 1.2 : 1;
      r = mix(r * later * (1 - 0.3 * sunk), 0.21, weed * 0.7);
      g = mix(g * later * (1 - 0.31 * sunk), 0.25, weed * 0.7);
      b = mix(b * later * (1 - 0.34 * sunk), 0.13, weed * 0.7);
    }
    r = mix(r, 0.265, moss * 0.45);
    g = mix(g, 0.285, moss * 0.45);
    b = mix(b, 0.195, moss * 0.45);
    put(
      i,
      r,
      g,
      b,
      // endGround: a century of wheels has worn their heads down, and the ground under them
      // has settled in shallow hollows.
      f *
        (TO_A_LINE
          ? 0.0095 + sit * 0.7 + lean * 0.011 + crown * 0.004
          : 0.013 + sit + lean * 0.014 + crown * 0.004) +
        (TO_A_LINE ? at(coarse, x + 90, y + 30) * 0.014 : 0) +
        speck * 0.0022 * f +
        moss * 0.002,
      mix(0.96, 0.72 + speck * 0.3, f)
    );
  });

  const widths = [bedPx, 38, 19, gutterPx, settsPx];
  let from = 0;
  const bandOf = new Int32Array(SIZE);
  const spans: [number, number][] = [];
  widths.forEach((width, index) => {
    const to = from + width + BLEED * 2;
    for (let y = from; y < Math.min(SIZE, to); y += 1) bandOf[y] = index;
    spans.push([from, to]);
    from = to;
  });
  for (let y = from; y < SIZE; y += 1) bandOf[y] = widths.length - 1;

  for (let y = 0; y < SIZE; y += 1) {
    const index = bandOf[y];
    // The bleed repeats the band's own last row.
    const local = Math.max(0, Math.min(widths[index] - 1, y - spans[index][0] - BLEED));
    const paint = bands[index];
    for (let x = 0; x < SIZE; x += 1) paint(x, local, y, y * SIZE + x);
  }

  // Slopes in metres over metres, so every relief reads at its true depth.
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const scale = PX / 2;
  for (let y = 0; y < SIZE; y += 1) {
    const up = bandOf[Math.min(SIZE - 1, y + 1)] === bandOf[y] ? Math.min(SIZE - 1, y + 1) : y;
    const down = bandOf[Math.max(0, y - 1)] === bandOf[y] ? Math.max(0, y - 1) : y;
    for (let x = 0; x < SIZE; x += 1) {
      const right = (x + 1) & (SIZE - 1);
      const left = (x - 1) & (SIZE - 1);
      const sx = (height[y * SIZE + right] - height[y * SIZE + left]) * scale;
      const sy = (height[up * SIZE + x] - height[down * SIZE + x]) * scale;
      const l = 1 / Math.sqrt(sx * sx + sy * sy + 1);
      const o = (y * SIZE + x) * 4;
      normal[o] = (0.5 - sx * l * 0.5) * 255;
      normal[o + 1] = (0.5 - sy * l * 0.5) * 255;
      normal[o + 2] = (0.5 + l * 0.5) * 255;
      normal[o + 3] = 255;
    }
  }
  return { colour, normal, rough };
}

/** The sheet's three maps, painted on first use and shared. */
export function yardPavingMaps(): {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
} {
  let painted: YardSheetData | undefined;
  const sheet = () => (painted ??= paintYardPaving());
  const finish = (texture: THREE.DataTexture) => {
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  };
  return {
    map: getTexture(`yard-paving-${TO_A_LINE ? 'v4' : 'v2'}`, () =>
      finish(createColorDataTexture(sheet().colour, SIZE, SIZE))
    ),
    normalMap: getTexture(`yard-paving-normal-${TO_A_LINE ? 'v4' : 'v2'}`, () =>
      finish(createLinearDataTexture(sheet().normal, SIZE, SIZE))
    ),
    roughnessMap: getTexture(`yard-paving-rough-${TO_A_LINE ? 'v4' : 'v2'}`, () =>
      finish(createLinearDataTexture(sheet().rough, SIZE, SIZE))
    ),
  };
}
