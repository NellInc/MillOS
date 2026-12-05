/**
 * Tileable British Cotswold crushed-limestone gravel footpath maps.
 *
 * One periodic pebble-and-grit field drives colour, tangent-space normals, and
 * matte mineral roughness so every stone crown registers across all three maps
 * without UV seam lines on straight (`GravelPath`) or curved (`CurvedPath`)
 * parkland loops.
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

const tilePebble = (u: number, v: number, cells: number): { crown: number; id: number } => {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minDist = 8;
  let nearestX = ix;
  let nearestY = iy;
  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      const cx = ix + ox + 0.14 + tileHash(ix + ox + 17, iy + oy + 53, cells) * 0.72;
      const cy = iy + oy + 0.14 + tileHash(ix + ox + 89, iy + oy + 29, cells) * 0.72;
      const d = Math.hypot(cx - x, cy - y);
      if (d < minDist) {
        minDist = d;
        nearestX = ix + ox;
        nearestY = iy + oy;
      }
    }
  }
  const crown = clamp01(1 - minDist * 1.95);
  return {
    crown: crown * crown * (3 - 2 * crown),
    id: tileHash(nearestX + 31, nearestY + 71, cells),
  };
};

// Warm British Cotswold crushed-limestone & flint pebble palette (sRGB 0..1)
// Broad mineral value spread survives trilinear mipmapping on eye-level loops.
const PEBBLE_PALETTE: readonly [number, number, number][] = [
  [0.73, 0.68, 0.57], // bright Cotswold cream limestone
  [0.62, 0.57, 0.47], // weathered buff gravel
  [0.44, 0.44, 0.41], // cool dark grey flint chip
  [0.67, 0.58, 0.45], // warm honey sandstone chip
  [0.52, 0.49, 0.43], // mid-tone aggregate
  [0.76, 0.72, 0.63], // sun-bleached chalky limestone fleck
];

interface GravelSample {
  height: number;
  coarseCrown: number;
  fineCrown: number;
  paletteIndex: number;
  drift: number;
  binder: number;
}

const sampleGravel = (u: number, v: number): GravelSample => {
  const macroPatch = tilePebble(u + 0.07, v + 0.23, 14);
  const coarse = tilePebble(u, v, 28);
  const fine = tilePebble(u + 0.37, v + 0.61, 64);
  const drift = tileFbm(u + 0.13, v + 0.41, 6, 3);
  const binder = tileFbm(u + 0.71, v + 0.19, 24, 2);
  const height =
    macroPatch.crown * 0.22 + coarse.crown * 0.44 + fine.crown * 0.2 + binder * 0.08 + drift * 0.06;
  const paletteIndex = Math.min(
    PEBBLE_PALETTE.length - 1,
    Math.floor((coarse.id * 0.62 + macroPatch.id * 0.24 + fine.id * 0.14) * PEBBLE_PALETTE.length)
  );
  return {
    height,
    coarseCrown: clamp01(coarse.crown * 0.85 + macroPatch.crown * 0.35),
    fineCrown: fine.crown,
    paletteIndex,
    drift,
    binder,
  };
};

export const generateGravelPathColor = (size = 512): THREE.DataTexture =>
  getTexture(`gravel-path-color-v2-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const s = sampleGravel(u, v);
        const stone = PEBBLE_PALETTE[s.paletteIndex];
        const stoneWeight = clamp01(s.coarseCrown * 0.78 + s.fineCrown * 0.42);
        // Compacted sandy-limestone binder sits distinctly darker in pebble crevices
        const binderR = 0.38 + (s.binder - 0.5) * 0.09;
        const binderG = 0.35 + (s.binder - 0.5) * 0.08;
        const binderB = 0.3 + (s.binder - 0.5) * 0.07;
        const driftMul = 0.88 + s.drift * 0.24;
        const cavity = 0.8 + clamp01(s.height) * 0.28;
        const r = (binderR * (1 - stoneWeight) + stone[0] * stoneWeight) * driftMul * cavity;
        const g = (binderG * (1 - stoneWeight) + stone[1] * stoneWeight) * driftMul * cavity;
        const b = (binderB * (1 - stoneWeight) + stone[2] * stoneWeight) * driftMul * cavity;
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

export const generateGravelPathNormal = (size = 512): THREE.DataTexture =>
  getTexture(`gravel-path-normal-v1-${size}`, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = sampleGravel((x + 0.5) / size, (y + 0.5) / size).height;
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
    const slopeScale = 0.38 / Math.max(rms, 1e-6);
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

export const generateGravelPathRoughness = (size = 512): THREE.DataTexture =>
  getTexture(`gravel-path-roughness-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleGravel((x + 0.5) / size, (y + 0.5) / size);
        // Sun-worn flint & limestone pebbles are slightly smoother (0.81) than sandy pockets (0.97)
        const rough = clamp01(
          0.96 - s.coarseCrown * 0.13 - s.fineCrown * 0.04 + (s.drift - 0.5) * 0.04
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
