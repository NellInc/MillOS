/**
 * Cracks and mends for the yard's and the valley road's tarmac (art entry D13),
 * four to a sheet: a sealed square patch, a net of crazing, a poured seal and an
 * open crack. Colour with alpha; each fades out inside its own cell, so nothing
 * is cut off at a quad's edge, and thin lines thin further down the mips until
 * they are gone rather than flickering.
 */
import * as THREE from 'three';
import { createColorDataTexture, fbmNoise, getTexture, hash } from '../utils/textureGenerator';
import { TARMAC_GRAIN_KEY } from '../utils/groundGrain';

const WIDTH = 1024;
const HEIGHT = 768;

/** Cells of the sheet in UV: [u0, v0, u1, v1]. */
export const MEND_CELLS = {
  patch: [0, 0, 0.5, 512 / HEIGHT],
  craze: [0.5, 0, 1, 512 / HEIGHT],
  seal: [0, 512 / HEIGHT, 1, 640 / HEIGHT],
  crack: [0, 640 / HEIGHT, 1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const signed = (x: number, y: number, octaves: number) => fbmNoise(x, y, octaves) * 2 - 1;

/** A slow field over a cell, worked out every eighth texel and read between. */
const slow = (at: (x: number, y: number) => number) => {
  const STEP = 8;
  const side = 512 / STEP + 1;
  const grid = new Float32Array(side * side);
  for (let j = 0; j < side; j += 1)
    for (let i = 0; i < side; i += 1) grid[j * side + i] = at(i * STEP, j * STEP);
  return (x: number, y: number) => {
    const i = x >> 3;
    const j = y >> 3;
    const fx = (x & 7) / STEP;
    const fy = (y & 7) / STEP;
    const o = j * side + i;
    const top = grid[o] + (grid[o + 1] - grid[o]) * fx;
    const low = grid[o + side] + (grid[o + side + 1] - grid[o + side]) * fx;
    return top + (low - top) * fy;
  };
};

/** The sheet's texels, RGBA. */
export function paintGroundMends(): Uint8Array {
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  const put = (x: number, y: number, tone: number, warm: number, alpha: number) => {
    const o = (y * WIDTH + x) * 4;
    data[o] = Math.max(0, Math.min(255, tone * (1 + warm) * 255));
    data[o + 1] = Math.max(0, Math.min(255, tone * 255));
    data[o + 2] = Math.max(0, Math.min(255, tone * (1 - warm) * 255));
    data[o + 3] = Math.max(0, Math.min(255, alpha * 255));
  };
  // THE PATCH: a fill a shade off its neighbours, tamped at the edge, in a frame
  // of brushed bitumen that wandered as it was poured.
  const pour = slow((x, y) => signed(x / 46 + 3, y / 46 + 9, 3) * 5);
  const brush = slow((x, y) => signed(x / 30, y / 30, 2) * 4);
  const tamp = slow((x, y) => signed(x / 120 + 20, y / 90 + 4, 3) * 0.03);
  for (let y = 0; y < 512; y += 1)
    for (let x = 0; x < 512; x += 1) {
      const wander = pour(x, y);
      const edge = Math.min(x, 511 - x, y, 511 - y) - 14 + wander;
      const band = smooth(-9, -5, edge) * (1 - smooth(7, 12, edge + brush(x, y)));
      const inside = smooth(-2, 3, edge);
      const chips = hash(x >> 1, (y >> 1) + 77) * 0.07 + hash(x, y + 911) * 0.04;
      const fill = 0.225 + chips + tamp(x, y) - 0.03 * (1 - smooth(0, 40, edge));
      put(x, y, fill * (1 - band) + 0.105 * band, 0.012, Math.max(inside * 0.9, band));
    }
  // CRAZING: a net of cells, closest in the middle, dying out at a ragged rim.
  const cells: [number, number][] = [];
  const grid = 11;
  for (let j = -1; j <= grid; j += 1)
    for (let i = -1; i <= grid; i += 1)
      cells.push([
        ((i + 0.15 + 0.7 * hash(i + 31, j + 5)) / grid) * 512,
        ((j + 0.15 + 0.7 * hash(i + 71, j + 13)) / grid) * 512,
      ]);
  const row = grid + 2;
  const bendX = slow((x, y) => signed(x / 40, y / 40 + 50, 2) * 9);
  const bendY = slow((x, y) => signed(x / 40 + 60, y / 40, 2) * 9);
  const ragged = slow((x, y) => signed(x / 70 + 9, y / 70 + 2, 3) * 0.3);
  for (let y = 0; y < 512; y += 1)
    for (let x = 0; x < 512; x += 1) {
      const r = Math.hypot(x - 256, y - 256) / 256 + ragged(x, y);
      const keep = 1 - smooth(0.5, 0.92, r);
      if (keep === 0) {
        put(x + 512, y, 0.17, 0.02, 0);
        continue;
      }
      const px = x + bendX(x, y);
      const py = y + bendY(x, y);
      const ci = Math.floor((px / 512) * grid);
      const cj = Math.floor((py / 512) * grid);
      let near = 1e9;
      let next = 1e9;
      for (let j = cj - 1; j <= cj + 1; j += 1)
        for (let i = ci - 1; i <= ci + 1; i += 1) {
          const at = cells[(j + 1) * row + i + 1];
          if (!at || i < -1 || i > grid) continue;
          const d = Math.hypot(px - at[0], py - at[1]);
          if (d < near) {
            next = near;
            near = d;
          } else if (d < next) next = d;
        }
      const wide = 1.2 + 2.6 * keep;
      const line = 1 - smooth(wide * 0.6, wide * 1.5, next - near);
      const sunk = (1 - smooth(0.2, 0.75, r)) * 0.24;
      put(
        x + 512,
        y,
        line > 0.4 ? 0.075 : 0.17,
        0.02,
        Math.max(line * smooth(0, 0.35, keep), sunk)
      );
    }
  // THE SEAL and THE CRACK: one wandering line each, 1024 long, dying at the ends.
  const wanderAt = (x: number, lane: number, fret = 7) =>
    64 + signed(x / 150 + lane * 7, lane * 3.1, 4) * 34 + signed(x / 26, lane * 5.7 + 40, 2) * fret;
  // Two forks leave the open crack and run back to nothing.
  const forks = [
    { from: 230, length: 210, side: 1 },
    { from: 560, length: 260, side: -1 },
  ];
  for (let x = 0; x < WIDTH; x += 1) {
    const end = smooth(0, 60, x) * smooth(0, 60, WIDTH - 1 - x);
    // A poured line is drawn along the crack's run, not round its every corner,
    // and traffic has since worn holes in it.
    const poured = wanderAt(x, 1, 2.5);
    const worn = 0.62 + 0.38 * smooth(0.36, 0.56, fbmNoise(x / 38, 21.4, 3));
    const half = (6.5 + signed(x / 34, 8.2, 3) * 3.4) * (0.35 + 0.65 * end);
    const split = wanderAt(x, 2);
    const open = 1.5 * end + signed(x / 12, 3.3, 2) * 0.8;
    const branch = forks.map(({ from, length, side }) => {
      const t = (x - from) / length;
      return t < 0 || t > 1
        ? null
        : { at: split + side * (t * 30 + signed(x / 19, from, 2) * 6), thin: t * 1.8 + 0.5 };
    });
    for (let y = 0; y < 128; y += 1) {
      const off = Math.abs(y - poured);
      const seal = (1 - smooth(half - 2.5, half + 2.5, off)) * smooth(0.02, 0.5, end) * worn;
      const sheen = 0.17 + 0.06 * (1 - smooth(0, half, off)) * hash(x >> 2, y >> 1);
      put(x, y + 512, sheen, -0.01, seal);
      let near = Math.abs(y - split);
      for (const b of branch) if (b) near = Math.min(near, Math.abs(y - b.at) + b.thin);
      const crack = (1 - smooth(open, open + 1.7, near)) * smooth(0, 0.1, end);
      const crumb = (1 - smooth(3, 9, near)) * 0.22 * end * hash(x >> 1, (y >> 1) + 5);
      put(x, y + 640, crack > 0.3 ? 0.06 : 0.15, 0.03, Math.max(crack, crumb));
    }
  }
  return data;
}

/** The sheet, painted on first use and shared. */
export function groundMendMap(): THREE.DataTexture {
  return getTexture('ground-mends-v3', () => {
    const texture = createColorDataTexture(paintGroundMends(), WIDTH, HEIGHT);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    // A mend is tarmac too, and shows its chips up close.
    texture.userData[TARMAC_GRAIN_KEY] = 1;
    return texture;
  });
}
