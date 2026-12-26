/**
 * The parish church's surfaces (ART F4), drawn once in code.
 *
 * One sheet carries every opaque finish so the whole building is one draw: a
 * stack of bands, each tiling along u and repeated up the wall by cutting the
 * geometry at the band's height (`ChurchSheet` in `parishChurchGeometry.ts`).
 * One u is `SHEET_METRES` in every band and 213 px is a metre, so a joint keeps
 * its width from the plinth to the spire. No band carries painted light.
 *
 * The stained glass is its own small picture, used as both colour and glow.
 * Free of React and DOM access: the startup bake paints both off the main thread.
 */
import * as THREE from 'three';
import {
  createColorDataTexture,
  createLinearDataTexture,
  getTexture,
  hash,
  smoothNoise,
} from '../utils/textureGenerator';

const W = 1024;
const H = 1024;
/** Metres across one repeat of the sheet. */
export const SHEET_METRES = 4.8;

export type ChurchBand = 'ashlar' | 'slate' | 'dressed' | 'oak' | 'plain';
/** Rows of each band and the metres they stand for. */
export const CHURCH_BANDS: Record<ChurchBand, { from: number; to: number; metres: number }> = {
  // Stone lies beside stone and slate at the open end: far off, where the
  // smaller mip levels blend neighbours, a band's edge must not draw a line.
  ashlar: { from: 0, to: 512, metres: 2.4 },
  dressed: { from: 512, to: 640, metres: 1.2 },
  plain: { from: 640, to: 672, metres: 0.15 },
  oak: { from: 672, to: 768, metres: 0.45 },
  slate: { from: 768, to: 1024, metres: 1.2 },
};
export const CHURCH_SHEET_HEIGHT = H;

/** Courses of dressed limestone, 0.3 m high: block ends as fractions of the sheet. */
const ASHLAR_COURSES = 8;
const ASHLAR_CUTS = Array.from({ length: ASHLAR_COURSES }, (_, row) => {
  const blocks = 7 + ((row * 5 + 1) % 3);
  const start = hash(row, 3.1) / blocks;
  const cuts: number[] = [];
  for (let i = 0; i < blocks; i++)
    cuts.push(start + (i + (hash(i, row * 7.3) - 0.5) * 0.34) / blocks);
  return cuts.map((c) => (c + 1) % 1).sort((a, b) => a - b);
});
const SLATE_COURSES = 5;
const SLATE_WIDTHS = 17;

interface Texel {
  r: number;
  g: number;
  b: number;
  height: number;
}
const out: Texel = { r: 0, g: 0, b: 0, height: 0 };
const paint = (r: number, g: number, b: number, height: number) => {
  out.r = r;
  out.g = g;
  out.b = b;
  out.height = height;
};
const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Noise that repeats across the sheet: u wraps at `period` cells. */
const wrapNoise = (u: number, y: number, period: number, seed: number) => {
  const x = u * period;
  const t = step(0.85, 1, u);
  const a = smoothNoise(x + seed, y + seed);
  return t > 0 ? a * (1 - t) + smoothNoise(x - period + seed, y + seed) * t : a;
};

function ashlar(u: number, v: number, x: number, y: number) {
  const row = Math.min(ASHLAR_COURSES - 1, Math.floor(v * ASHLAR_COURSES));
  const fy = v * ASHLAR_COURSES - row;
  const cuts = ASHLAR_CUTS[row];
  let block = cuts.length - 1;
  while (block >= 0 && cuts[block] > u) block--;
  if (block < 0) block = cuts.length - 1;
  const left = cuts[block];
  const right = cuts[(block + 1) % cuts.length];
  const du = Math.min((u - left + 1) % 1, (right - u + 1) % 1) * SHEET_METRES;
  const dv = Math.min(fy, 1 - fy) * 0.3;
  const wobble = (smoothNoise(x / 9, y / 9) - 0.5) * 0.005;
  const d = Math.min(du, dv) + wobble;
  const joint = 1 - step(0.004, 0.011, d);
  const arris = 1 - step(0.008, 0.035, d);
  const tone = hash(block * 3.7 + 11, row * 9.1);
  const hue = hash(block * 5.3 + 2, row * 4.7 + 8);
  const grain = wrapNoise(u, y / 7, 150, 5) - 0.5;
  const stain = wrapNoise(u, y / 90, 9, 31) - 0.5;
  let value = 0.94 + (tone - 0.5) * 0.12 + grain * 0.07 + stain * 0.09 - arris * 0.05;
  // Tooling: faint slanting chisel lines across each face.
  value += Math.sin((x * 0.9 + y * 1.7 + block * 4) * 0.55) * 0.008;
  if (joint > 0) value = value * (1 - joint) + 0.78 * joint;
  paint(
    (196 + (hue - 0.5) * 9) * value,
    (188 + (hue - 0.5) * 3) * value,
    (169 - (hue - 0.5) * 11) * value,
    0.7 - joint * 0.34 - arris * 0.12 + grain * 0.12 + (tone - 0.5) * 0.06
  );
}

function slate(u: number, v: number, x: number, y: number) {
  const row = Math.min(SLATE_COURSES - 1, Math.floor(v * SLATE_COURSES));
  const fy = v * SLATE_COURSES - row;
  const bond = u * SLATE_WIDTHS + (row % 2) * 0.5 + (hash(row, 2.2) - 0.5) * 0.12;
  const index = ((Math.floor(bond) % SLATE_WIDTHS) + SLATE_WIDTHS) % SLATE_WIDTHS;
  const fx = bond - Math.floor(bond);
  // Each slate's tail hangs a little lower or higher than its neighbour's.
  const tail = 0.035 + hash(index, row * 3.3) * 0.045;
  const side = Math.min(fx, 1 - fx) * (SHEET_METRES / SLATE_WIDTHS);
  const gap = Math.max(1 - step(0.002, 0.007, side), 1 - step(tail - 0.03, tail, fy));
  const tone = hash(index * 2.9 + 4, row * 6.1 + 1);
  const hue = hash(index * 7.7, row * 3.9 + 5);
  const cleft = wrapNoise(u, y / 22, 40, 12) - 0.5;
  let value = 0.96 + (tone - 0.5) * 0.24 + cleft * 0.16 + (smoothNoise(x / 2, y / 6) - 0.5) * 0.06;
  // The lower edge of a riven slate catches the light and weathers paler.
  value += (1 - step(tail, tail + 0.1, fy)) * 0.1;
  if (gap > 0) value = value * (1 - gap) + 0.42 * gap;
  paint(
    (80 + (hue - 0.5) * 16) * value,
    (96 + (hue - 0.5) * 6) * value,
    (107 - (hue - 0.5) * 9) * value,
    // A slate lies thickest at its tail, over the course below.
    0.35 + (1 - fy) * 0.45 - gap * 0.4 + cleft * 0.1
  );
}

function dressed(u: number, _v: number, _x: number, y: number) {
  const grain = wrapNoise(u, y / 2.5, 210, 9) - 0.5;
  const drift = wrapNoise(u, y / 30, 14, 3) - 0.5;
  const value = 0.99 + grain * 0.06 + drift * 0.1;
  paint(208 * value, 200 * value, 180 * value, 0.6 + grain * 0.05);
}

function oak(u: number, v: number, _x: number, y: number) {
  const plank = Math.floor(v * 3);
  const f = v * 3 - plank;
  const edge = Math.min(f, 1 - f) * 0.15;
  const gap = 1 - step(0.002, 0.006, edge);
  const wave = wrapNoise(u, plank * 9 + f * 1.6, 7, plank * 17);
  const fibre = Math.sin((f * 34 + wave * 9) * 1.4) * 0.5 + wrapNoise(u, y / 1.4, 60, 21) - 0.5;
  let value = 0.96 + (hash(plank, 5.5) - 0.5) * 0.16 + fibre * 0.1;
  if (gap > 0) value = value * (1 - gap) + 0.4 * gap;
  paint(124 * value, 92 * value, 62 * value, 0.6 - gap * 0.45 + fibre * 0.1);
}

function paintSheet() {
  const color = new Uint8Array(W * H * 4);
  const heights = new Float32Array(W * H);
  for (const [band, { from, to }] of Object.entries(CHURCH_BANDS) as [
    ChurchBand,
    { from: number; to: number },
  ][]) {
    const draw =
      band === 'ashlar' ? ashlar : band === 'slate' ? slate : band === 'dressed' ? dressed : oak;
    for (let y = from; y < to; y++) {
      const v = (y - from + 0.5) / (to - from);
      for (let x = 0; x < W; x++) {
        if (band === 'plain') paint(255, 255, 255, 0.5);
        else draw((x + 0.5) / W, v, x, y - from);
        const at = (y * W + x) * 4;
        color[at] = Math.min(255, Math.max(0, out.r));
        color[at + 1] = Math.min(255, Math.max(0, out.g));
        color[at + 2] = Math.min(255, Math.max(0, out.b));
        color[at + 3] = 255;
        heights[y * W + x] = out.height;
      }
    }
  }
  const normal = new Uint8Array(W * H * 4);
  for (const { from, to } of Object.values(CHURCH_BANDS)) {
    const rows = to - from;
    for (let y = from; y < to; y++) {
      // A band tiles onto itself, so its relief wraps inside the band.
      const up = from + ((y - from + 1) % rows);
      const down = from + ((y - from - 1 + rows) % rows);
      for (let x = 0; x < W; x++) {
        const dx = heights[y * W + ((x + 1) % W)] - heights[y * W + ((x + W - 1) % W)];
        const dy = heights[up * W + x] - heights[down * W + x];
        const nx = -dx * 1.9;
        const ny = -dy * 1.9;
        const length = Math.hypot(nx, ny, 1);
        const at = (y * W + x) * 4;
        normal[at] = Math.round(((nx / length) * 0.5 + 0.5) * 255);
        normal[at + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255);
        normal[at + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
        normal[at + 3] = 255;
      }
    }
  }
  // Sixteen sheet rows a texel: every band starts on one, so none is blended.
  const strip = new Uint8Array(64 * 4);
  const finish: Record<ChurchBand, number> = {
    ashlar: 0.92,
    slate: 0.62,
    dressed: 0.86,
    oak: 0.74,
    plain: 0.55,
  };
  for (const [band, { from, to }] of Object.entries(CHURCH_BANDS) as [
    ChurchBand,
    { from: number; to: number },
  ][])
    for (let row = from / 16; row < to / 16; row++)
      strip.fill(Math.round(finish[band] * 255), row * 4, row * 4 + 4);
  const roughness = createLinearDataTexture(strip, 1, 64);
  roughness.magFilter = roughness.minFilter = THREE.NearestFilter;
  roughness.generateMipmaps = false;
  const result = {
    color: createColorDataTexture(color, W, H),
    normal: createLinearDataTexture(normal, W, H),
    roughness,
  };
  result.color.name = 'parish-church-sheet';
  result.normal.name = 'parish-church-relief';
  return result;
}

/** The church's opaque sheet: colour, relief and a strip with each band's roughness. */
export function parishChurchSheet() {
  let painted: ReturnType<typeof paintSheet> | null = null;
  const paint = () => (painted ??= paintSheet());
  return {
    color: getTexture('parish-church-sheet', () => paint().color),
    normal: getTexture('parish-church-relief', () => paint().normal),
    roughness: getTexture('parish-church-finish', () => paint().roughness),
  };
}

const G = 512;
export type GlassTile = 'rose' | 'lightA' | 'lightB' | 'quarry';
/** Where each window's picture lies in the glass sheet: u0, v0, u1, v1. */
export const GLASS_TILES: Record<GlassTile, readonly [number, number, number, number]> = {
  rose: [0, 0.5, 0.5, 1],
  lightA: [0.5, 0, 0.75, 1],
  lightB: [0.75, 0, 1, 1],
  quarry: [0, 0, 0.5, 0.5],
};
type Rgb = readonly [number, number, number];
// The old rose window's own teal, amber, rose and green, a little purer: glass
// is judged against the sky by day and against candle light by night.
const TEAL: Rgb = [44, 104, 122];
const AMBER: Rgb = [214, 152, 52];
const ROSE: Rgb = [190, 78, 84];
const GREEN: Rgb = [70, 118, 82];
const BLUE: Rgb = [44, 72, 138];
const PALE: Rgb = [156, 156, 142];
const LEAD: Rgb = [24, 30, 31];
export const ROSE_PETALS = 12;

let pixel: Rgb = LEAD;
let bright = 1;
const glaze = (colour: Rgb, value = 1) => {
  pixel = colour;
  bright = value;
};

/** The rose: an amber eye, a ring of twelve lobes and a border, as before. */
function rosePixel(u: number, v: number) {
  const x = u * 2 - 1;
  const y = v * 2 - 1;
  const r = Math.hypot(x, y);
  const turn = ((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * ROSE_PETALS;
  const petal = Math.floor(turn);
  const f = Math.abs(turn - petal - 0.5) * 2;
  const colours = [TEAL, AMBER, ROSE, GREEN];
  if (r < 0.2) return glaze(AMBER, r < 0.09 ? 1.25 : 1);
  if (Math.abs(r - 0.21) < 0.012 || Math.abs(r - 0.42) < 0.012) return glaze(LEAD);
  if (r < 0.42) return f > 0.93 ? glaze(LEAD) : glaze(petal % 2 ? BLUE : ROSE, 0.95);
  // A round boss sits in each petal, on a field of the petal's own colour.
  const along = (r - 0.72) / 0.13;
  const across = ((turn - petal - 0.5) * r * Math.PI * 2) / ROSE_PETALS / 0.13;
  const boss = Math.hypot(along, across);
  if (Math.abs(boss - 1) < 0.12) return glaze(LEAD);
  if (boss < 1) return glaze(colours[(petal + 2) % 4], 1.18 - boss * 0.2);
  if (Math.abs(r - 0.93) < 0.012) return glaze(LEAD);
  if (r > 0.93) return glaze(petal % 2 ? AMBER : TEAL, 0.9);
  return glaze(colours[petal % 4], 0.9 + (r - 0.42) * 0.3);
}

/** An ear of wheat in a roundel: stalk and paired grains. True inside the ear. */
function wheatEar(x: number, y: number) {
  if (Math.abs(x) < 0.045 && y > -0.75 && y < 0.55) return true;
  for (let i = 0; i < 5; i++) {
    const cy = -0.12 + i * 0.17;
    const dx = Math.abs(x) - 0.17;
    const dy = y - cy;
    const a = dx * 0.86 - dy * 0.5;
    const b = dx * 0.5 + dy * 0.86;
    if ((a / 0.085) ** 2 + (b / 0.17) ** 2 < 1) return true;
  }
  return (x / 0.08) ** 2 + ((y - 0.72) / 0.17) ** 2 < 1;
}

/** One tall light: a jewelled border, diamond quarries and two roundels. */
function lightPixel(u: number, v: number, wheat: boolean) {
  // The light is 0.55 m wide by 2.2 m high whatever its window's size.
  const x = (u - 0.5) * 0.55;
  const y = v * 2.2;
  const edge = 0.275 - Math.abs(x);
  if (edge < 0.012) return glaze(LEAD);
  if (edge < 0.058) {
    const bead = y / 0.16;
    const f = bead - Math.floor(bead);
    if (f < 0.07) return glaze(LEAD);
    return Math.floor(bead) % 2 ? glaze(wheat ? ROSE : BLUE) : glaze(AMBER, 0.95);
  }
  if (edge < 0.07) return glaze(LEAD);
  for (let i = 0; i < 2; i++) {
    const cy = 0.66 + i * 0.86;
    const px = x / 0.2;
    const py = (y - cy) / 0.2;
    const r = Math.hypot(px, py);
    if (r > 1.05) continue;
    if (Math.abs(r - 0.78) < 0.055 || r > 0.98) return glaze(LEAD);
    if (r > 0.78) return glaze(((Math.atan2(py, px) * 4) / Math.PI) % 2 < 1 ? ROSE : TEAL, 1.05);
    const second = (i === 0) === wheat;
    if (second && wheatEar(px * 1.35, py * 1.35)) return glaze(AMBER, 1.2);
    if (!second) {
      // A plain cross in amber on green, for the lights between.
      const cross = Math.min(Math.abs(px), Math.abs(py)) < 0.13 && r < 0.62;
      if (cross) return glaze(AMBER, 1.15);
      return glaze(GREEN, 1.05);
    }
    return glaze(BLUE, 1.05);
  }
  return quarryPixel(x, y);
}

/** Diamond panes in pale glass, some of them tinted. */
function quarryPixel(x: number, y: number) {
  const a = x / 0.11 + y / 0.17;
  const b = x / 0.11 - y / 0.17;
  const fa = Math.abs(a - Math.round(a));
  const fb = Math.abs(b - Math.round(b));
  if (Math.min(fa, fb) < 0.045) return glaze(LEAD);
  const pick = hash(Math.floor(a) + 40, Math.floor(b) + 70);
  if (pick > 0.86) return glaze(TEAL, 1.1);
  if (pick < 0.08) return glaze(AMBER, 0.95);
  return glaze(PALE, 0.72 + pick * 0.3);
}

function paintGlass(): THREE.DataTexture {
  const data = new Uint8Array(G * G * 4);
  // Two samples each way: a lead line is under three texels wide.
  const taps = [0.25, 0.75];
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const ox of taps)
        for (const oy of taps) {
          const u = (x + ox) / G;
          const v = (y + oy) / G;
          if (u < 0.5 && v >= 0.5) rosePixel(u * 2, v * 2 - 1);
          else if (u < 0.5) quarryPixel(u * 2.2, v * 2.2);
          else lightPixel((u * 4) % 1, v, u < 0.75);
          r += pixel[0] * bright;
          g += pixel[1] * bright;
          b += pixel[2] * bright;
        }
      // Hand-made glass: no two inches of it are the same thickness.
      // Candles stand low in the hall, so the light through it is uneven too.
      const swirl =
        0.72 + smoothNoise(x / 11, y / 17) * 0.16 + smoothNoise(x / 46 + 7, y / 58 + 3) * 0.42;
      const at = (y * G + x) * 4;
      data[at] = Math.min(255, (r / 4) * swirl);
      data[at + 1] = Math.min(255, (g / 4) * swirl);
      data[at + 2] = Math.min(255, (b / 4) * swirl);
      data[at + 3] = 255;
    }
  const glass = createColorDataTexture(data, G, G);
  glass.name = 'parish-church-glass';
  return glass;
}

/** The stained glass, unlit: the material uses it for colour and for its glow. */
export const parishChurchGlass = () => getTexture('parish-church-glass', paintGlass);
