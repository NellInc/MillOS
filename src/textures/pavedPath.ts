/**
 * Tileable British weathered Yorkstone / Cotswold dressed-flagstone footpath
 * maps for `GravelPath` and `CurvedPath` (`type="paved"`).
 *
 * Replaces dark road-tarmac on paved parkland and site pedestrian links with a
 * periodic running-bond paving slab grid (colour, bevelled tangent-space normal,
 * and matte dielectric stone roughness) sharing the same 2 m world-metre tile
 * cadence as `gravelPath.ts`.
 */
import * as THREE from 'three';
import {
  getTexture,
  createColorDataTexture,
  createLinearDataTexture,
} from '../utils/textureGenerator';
import { markSurfaceSubstrate } from '../utils/worldSurface';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const wrapInt = (value: number, period: number): number => {
  const m = value % period;
  return m < 0 ? m + period : m;
};

const intHash = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

const tileHash = (x: number, y: number, period: number): number =>
  intHash(wrapInt(x, period), wrapInt(y, period));

const tileValueNoise = (x: number, y: number, period: number): number => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = tileHash(ix, iy, period);
  const n10 = tileHash(ix + 1, iy, period);
  const n01 = tileHash(ix, iy + 1, period);
  const n11 = tileHash(ix + 1, iy + 1, period);
  return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
};

const tileFbm = (u: number, v: number, cells: number, octaves: number): number => {
  let value = 0;
  let amplitude = 0.5;
  let freq = 1;
  let maxValue = 0;
  for (let i = 0; i < octaves; i += 1) {
    const period = cells * freq;
    value += tileValueNoise(u * period, v * period, period) * amplitude;
    maxValue += amplitude;
    amplitude *= 0.5;
    freq *= 2;
  }
  return value / maxValue;
};

// Warm weathered British Yorkstone & Cotswold flagstone palette (sRGB 0..1)
const FLAGSTONE_PALETTE: readonly [number, number, number][] = [
  [0.64, 0.61, 0.54], // cool buff Yorkstone
  [0.59, 0.57, 0.52], // weathered limestone grey
  [0.68, 0.63, 0.55], // warm sandstone flag
  [0.55, 0.55, 0.51], // slate-grey stone
  [0.63, 0.59, 0.51], // honey-buff slab
];

interface SlabSample {
  height: number;
  slabMask: number;
  jointMask: number;
  paletteIndex: number;
  slabTone: number;
  grain: number;
  weather: number;
}

// 4 rows x 4 cols over 2 m -> 50 cm x 50 cm staggered running-bond stone flags
const ROWS = 4;
const COLS = 4;

const samplePavedSlab = (u: number, v: number): SlabSample => {
  const rowFloat = v * ROWS;
  const row = Math.floor(rowFloat);
  const fv = rowFloat - row;
  const wrappedRow = wrapInt(row, ROWS);
  const stagger = (wrappedRow % 2) * 0.5;
  const colFloat = u * COLS + stagger;
  const col = Math.floor(colFloat);
  const fu = colFloat - col;
  const wrappedCol = wrapInt(col, COLS);

  // Subtle organic edge irregularity so slabs feel hand-dressed, not razor CAD lines
  const wobble = (tileFbm(u + 0.21, v + 0.57, 16, 2) - 0.5) * 0.012;
  const distU = Math.min(fu, 1 - fu) + wobble;
  const distV = Math.min(fv, 1 - fv) - wobble;
  const edgeDist = Math.min(distU, distV);

  const jointHalf = 0.022;
  const bevelWidth = 0.042;
  const t = clamp01((edgeDist - jointHalf) / bevelWidth);
  const slabMask = t * t * (3 - 2 * t);
  const jointMask = 1 - slabMask;

  const grain = tileFbm(u + 0.17, v + 0.43, 24, 3);
  const fine = tileFbm(u + 0.61, v + 0.13, 64, 2);
  const weather = tileFbm(u + 0.31, v + 0.79, 6, 2);

  const seed = tileHash(wrappedCol * 7 + 13, wrappedRow * 11 + 29, 64);
  const paletteIndex = Math.min(
    FLAGSTONE_PALETTE.length - 1,
    Math.floor(seed * FLAGSTONE_PALETTE.length)
  );
  const slabTone = (tileHash(wrappedCol * 19 + 5, wrappedRow * 23 + 3, 64) - 0.5) * 0.07;

  // Slightly proud stone face with micro mineral grain and recessed mortar seam
  const height =
    slabMask * (0.64 + (grain - 0.5) * 0.16 + (fine - 0.5) * 0.08 + slabTone * 0.35) +
    jointMask * (0.18 + (fine - 0.5) * 0.06);

  return {
    height,
    slabMask,
    jointMask,
    paletteIndex,
    slabTone,
    grain,
    weather,
  };
};

export const generatePavedPathColor = (size = 512): THREE.DataTexture =>
  getTexture(`paved-path-color-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const s = samplePavedSlab(u, v);
        const base = FLAGSTONE_PALETTE[s.paletteIndex];
        const grainShift = (s.grain - 0.5) * 0.09 + s.slabTone;
        const weatherMul = 0.93 + s.weather * 0.14;
        const stoneR = (base[0] + grainShift) * weatherMul;
        const stoneG = (base[1] + grainShift * 0.96) * weatherMul;
        const stoneB = (base[2] + grainShift * 0.9) * weatherMul;
        // Weathered sandy-mossy mortar joint sitting quietly darker than stone face
        const mossTint = clamp01((s.weather - 0.52) * 1.4);
        const jointR = 0.35 - mossTint * 0.04;
        const jointG = 0.35 + mossTint * 0.02;
        const jointB = 0.31 - mossTint * 0.04;

        const r = stoneR * s.slabMask + jointR * s.jointMask;
        const g = stoneG * s.slabMask + jointG * s.jointMask;
        const b = stoneB * s.slabMask + jointB * s.jointMask;
        const i = (y * size + x) * 4;
        data[i] = Math.round(clamp01(r) * 255);
        data[i + 1] = Math.round(clamp01(g) * 255);
        data[i + 2] = Math.round(clamp01(b) * 255);
        data[i + 3] = 255;
      }
    }
    const texture = markSurfaceSubstrate(createColorDataTexture(data, size, size), 'paving');
    texture.anisotropy = 8;
    return texture;
  });

export const generatePavedPathNormal = (size = 512): THREE.DataTexture =>
  getTexture(`paved-path-normal-v1-${size}`, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = samplePavedSlab((x + 0.5) / size, (y + 0.5) / size).height;
      }
    }
    const gradX = new Float32Array(count);
    const gradY = new Float32Array(count);
    let sqSum = 0;
    for (let y = 0; y < size; y += 1) {
      const up = ((y - 1 + size) % size) * size;
      const down = ((y + 1) % size) * size;
      const row = y * size;
      for (let x = 0; x < size; x += 1) {
        const left = (x - 1 + size) % size;
        const right = (x + 1) % size;
        const gx = (heights[row + right] - heights[row + left]) * 0.5;
        const gy = (heights[down + x] - heights[up + x]) * 0.5;
        gradX[row + x] = gx;
        gradY[row + x] = gy;
        sqSum += gx * gx + gy * gy;
      }
    }
    const rms = Math.sqrt(sqSum / Math.max(1, count));
    const slopeScale = 0.52 / Math.max(rms, 1e-6);
    const data = new Uint8Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const nx = -gradX[i] * slopeScale;
      const ny = -gradY[i] * slopeScale;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = i * 4;
      data[o] = Math.round(clamp01(nx * inv * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round(clamp01(ny * inv * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(clamp01(inv * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
    const texture = createLinearDataTexture(data, size, size);
    texture.anisotropy = 8;
    return texture;
  });

export const generatePavedPathRoughness = (size = 512): THREE.DataTexture =>
  getTexture(`paved-path-roughness-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = samplePavedSlab((x + 0.5) / size, (y + 0.5) / size);
        // Worn stone flags ~0.77-0.88, sandy/mossy mortar seams ~0.96
        const rough = clamp01(
          (0.82 + (s.grain - 0.5) * 0.11 + (s.weather - 0.5) * 0.05) * s.slabMask +
            0.96 * s.jointMask
        );
        const v = Math.round(rough * 255);
        const i = (y * size + x) * 4;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    const texture = createLinearDataTexture(data, size, size);
    texture.anisotropy = 8;
    return texture;
  });
