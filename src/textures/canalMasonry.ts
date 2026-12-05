/**
 * Tileable British weathered Cotswold / Yorkstone coursed canal ashlar masonry
 * maps for the 220 m Canal retaining walls and river-overflow outlet masonry.
 *
 * Designed for `createCanalWallGeometry` (`u = along-length / 220`, `v = height / 1.5`,
 * tiled `(110, 1)` -> `2 m x 1.5 m` per tile) and metre-scaled `OutletStone`
 * walls: 4 staggered running-bond ashlar stone courses vertically (~37.5 cm each)
 * by 3 dressed blocks horizontally (~67 cm wide), with subtle damp-lichen
 * weathering in recessed mortar joints, bevelled tangent-space normal relief,
 * and matte dielectric stone roughness.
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

// Weathered British canal ashlar stone palette (sRGB 0..1)
const ASHLAR_PALETTE: readonly [number, number, number][] = [
  [0.64, 0.61, 0.54], // warm buff Cotswold limestone
  [0.57, 0.56, 0.51], // weathered river-grey Yorkstone
  [0.68, 0.63, 0.55], // honey dressed sandstone
  [0.53, 0.53, 0.49], // damp slate-grey ashlar
  [0.61, 0.58, 0.51], // ochre-toned engineering stone
];

interface AshlarSample {
  height: number;
  blockMask: number;
  jointMask: number;
  paletteIndex: number;
  blockTone: number;
  grain: number;
  weather: number;
  moss: number;
}

// 4 horizontal courses x 3 staggered blocks per 2 m x 1.5 m tile
const COURSES = 4;
const BLOCKS = 3;

const sampleCanalAshlar = (u: number, v: number): AshlarSample => {
  const rowFloat = v * COURSES;
  const row = Math.floor(rowFloat);
  const fv = rowFloat - row;
  const wrappedRow = wrapInt(row, COURSES);
  const stagger = (wrappedRow % 2) * 0.5;
  const colFloat = u * BLOCKS + stagger;
  const col = Math.floor(colFloat);
  const fu = colFloat - col;
  const wrappedCol = wrapInt(col, BLOCKS);

  // Subtle hand-dressed block edge irregularity
  const wobble = (tileFbm(u + 0.19, v + 0.63, 12, 2) - 0.5) * 0.015;
  // Scale horizontal vs vertical joint distance so mortar thickness is isotropic (~2.4 cm)
  const distU = (Math.min(fu, 1 - fu) + wobble * 0.75) * (2.0 / BLOCKS);
  const distV = (Math.min(fv, 1 - fv) - wobble) * (1.5 / COURSES);
  const edgeDist = Math.min(distU, distV);

  const jointHalf = 0.014;
  const bevelWidth = 0.026;
  const t = clamp01((edgeDist - jointHalf) / bevelWidth);
  const blockMask = t * t * (3 - 2 * t);
  const jointMask = 1 - blockMask;

  const grain = tileFbm(u + 0.13, v + 0.41, 20, 3);
  const fine = tileFbm(u + 0.59, v + 0.17, 56, 2);
  const weather = tileFbm(u + 0.37, v + 0.71, 6, 2);
  const mossNoise = tileFbm(u + 0.73, v + 0.29, 10, 2);
  const moss = clamp01((mossNoise - 0.48) * 1.9);

  const seed = tileHash(wrappedCol * 13 + 7, wrappedRow * 17 + 23, 64);
  const paletteIndex = Math.min(
    ASHLAR_PALETTE.length - 1,
    Math.floor(seed * ASHLAR_PALETTE.length)
  );
  const blockTone = (tileHash(wrappedCol * 23 + 3, wrappedRow * 11 + 19, 64) - 0.5) * 0.09;

  // Chiseled proud ashlar block face with recessed mortar bed
  const height =
    blockMask * (0.68 + (grain - 0.5) * 0.18 + (fine - 0.5) * 0.09 + blockTone * 0.32) +
    jointMask * (0.14 + (fine - 0.5) * 0.05);

  return {
    height,
    blockMask,
    jointMask,
    paletteIndex,
    blockTone,
    grain,
    weather,
    moss,
  };
};

export const generateCanalMasonryColor = (size = 512): THREE.DataTexture =>
  getTexture(`canal-masonry-color-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const s = sampleCanalAshlar(u, v);
        const base = ASHLAR_PALETTE[s.paletteIndex];
        const grainShift = (s.grain - 0.5) * 0.1 + s.blockTone;
        const weatherMul = 0.91 + s.weather * 0.16;
        // Subtle olive-damp lichen patina along weather streaks without muddying bright stone
        const stoneR = (base[0] + grainShift) * weatherMul - s.moss * 0.03;
        const stoneG = (base[1] + grainShift * 0.97) * weatherMul - s.moss * 0.01;
        const stoneB = (base[2] + grainShift * 0.92) * weatherMul - s.moss * 0.04;

        // Recessed damp mortar joint with subtle canal-side moss darkening
        const jointR = 0.33 - s.moss * 0.05;
        const jointG = 0.34 + s.moss * 0.01;
        const jointB = 0.29 - s.moss * 0.05;

        const r = stoneR * s.blockMask + jointR * s.jointMask;
        const g = stoneG * s.blockMask + jointG * s.jointMask;
        const b = stoneB * s.blockMask + jointB * s.jointMask;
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

export const generateCanalMasonryNormal = (size = 512): THREE.DataTexture =>
  getTexture(`canal-masonry-normal-v1-${size}`, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = sampleCanalAshlar((x + 0.5) / size, (y + 0.5) / size).height;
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
    const slopeScale = 0.44 / Math.max(rms, 1e-6);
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

export const generateCanalMasonryRoughness = (size = 512): THREE.DataTexture =>
  getTexture(`canal-masonry-roughness-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleCanalAshlar((x + 0.5) / size, (y + 0.5) / size);
        // Dressed ashlar blocks 0.80-0.89 (slightly smoother where damp), mossy mortar 0.95
        const rough = clamp01(
          (0.85 + (s.grain - 0.5) * 0.08 - s.moss * 0.04) * s.blockMask + 0.95 * s.jointMask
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
