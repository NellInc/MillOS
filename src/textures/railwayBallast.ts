/**
 * Tileable British angular crushed-granite railway ballast and weathered
 * creosoted-oak sleeper PBR textures for `RailwayTrack.tsx`.
 *
 * Replaces rounded cobblestone normals on the permanent way with sharp Voronoi
 * crushed-granite stone facets (slate grey, buff granite, dark basalt, pale
 * feldspar, and subtle iron-oxide crevice dust) plus weathered split-timber
 * grain on the instanced creosoted sleepers (zero extra draw calls).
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

// Angular crushed granite railway ballast palette (sRGB 0..1)
const GRANITE_PALETTE: readonly [number, number, number][] = [
  [0.49, 0.5, 0.51], // cool crushed slate-granite
  [0.57, 0.55, 0.52], // weathered buff granite
  [0.37, 0.39, 0.41], // dark basalt stone
  [0.64, 0.62, 0.59], // pale quartz-flecked granite
  [0.52, 0.48, 0.43], // brake-dust warm grey-brown stone
];

interface BallastSample {
  height: number;
  stoneMask: number;
  paletteIndex: number;
  tone: number;
  rust: number;
  grain: number;
}

const sampleBallastLayer = (
  u: number,
  v: number,
  cells: number,
  seedOffset: number
): { edgeGap: number; id: number; facetTilt: number } => {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let d1 = 9;
  let d2 = 9;
  let bestId = 0;
  let bestDx = 0;
  let bestDy = 0;
  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      const cx = ix + ox;
      const cy = iy + oy;
      const wx = wrapInt(cx, cells);
      const wy = wrapInt(cy, cells);
      const jx = intHash(wx * 13 + seedOffset, wy * 29 + 7);
      const jy = intHash(wx * 31 + 11, wy * 17 + seedOffset);
      const dx = cx + 0.14 + jx * 0.72 - gx;
      const dy = cy + 0.14 + jy * 0.72 - gy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestId = intHash(wx * 41 + seedOffset, wy * 53 + 19);
        bestDx = dx;
        bestDy = dy;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  const edgeGap = d2 - d1;
  // Angular fractured stone facet plane tilt per cell
  const angle = bestId * Math.PI * 2;
  const facetTilt = clamp01(0.5 + (bestDx * Math.cos(angle) + bestDy * Math.sin(angle)) * 0.65);
  return { edgeGap, id: bestId, facetTilt };
};

const sampleRailwayBallast = (u: number, v: number): BallastSample => {
  // Primary 40-60 mm angular crushed granite stones (~24 cells per 2.4 m tile)
  const coarse = sampleBallastLayer(u, v, 24, 17);
  // Secondary interlocking finer chippings in gaps
  const medium = sampleBallastLayer(u + 0.37, v + 0.61, 44, 73);
  const grain = tileFbm(u + 0.23, v + 0.47, 32, 3);
  const weather = tileFbm(u + 0.71, v + 0.19, 6, 2);

  const coarseMask = clamp01((coarse.edgeGap - 0.04) / 0.14);
  const medMask = clamp01((medium.edgeGap - 0.04) / 0.14);
  const stoneMask = Math.max(coarseMask, medMask * 0.72);

  const coarseH = coarseMask * (0.56 + coarse.facetTilt * 0.32 + (coarse.id - 0.5) * 0.16);
  const medH = medMask * (0.44 + medium.facetTilt * 0.24 + (medium.id - 0.5) * 0.12);
  const height = Math.max(coarseH, medH) + (grain - 0.5) * 0.1;

  const useCoarse = coarseH >= medH;
  const chosenId = useCoarse ? coarse.id : medium.id;
  const paletteIndex = Math.min(
    GRANITE_PALETTE.length - 1,
    Math.floor(chosenId * GRANITE_PALETTE.length)
  );
  const tone = (((chosenId * 17) % 1) - 0.5) * 0.12;
  const rust = clamp01((weather - 0.45) * 1.3);

  return { height, stoneMask, paletteIndex, tone, rust, grain };
};

export const generateRailwayBallastColor = (size = 512): THREE.DataTexture =>
  getTexture(`railway-ballast-color-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleRailwayBallast((x + 0.5) / size, (y + 0.5) / size);
        const base = GRANITE_PALETTE[s.paletteIndex];
        const grainShift = (s.grain - 0.5) * 0.09 + s.tone;
        // Subtle brake/rail iron-oxide warmth on top of cool crushed granite
        const sr = base[0] + grainShift + s.rust * 0.045;
        const sg = base[1] + grainShift * 0.98 + s.rust * 0.015;
        const sb = base[2] + grainShift * 0.95 - s.rust * 0.025;
        // Deep shaded angular voids between stones
        const voidR = 0.23 + s.rust * 0.04;
        const voidG = 0.22 + s.rust * 0.01;
        const voidB = 0.21;
        const r = sr * s.stoneMask + voidR * (1 - s.stoneMask);
        const g = sg * s.stoneMask + voidG * (1 - s.stoneMask);
        const b = sb * s.stoneMask + voidB * (1 - s.stoneMask);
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

export const generateRailwayBallastNormal = (size = 512): THREE.DataTexture =>
  getTexture(`railway-ballast-normal-v1-${size}`, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = sampleRailwayBallast((x + 0.5) / size, (y + 0.5) / size).height;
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
    const slopeScale = 0.58 / Math.max(rms, 1e-6);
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

export const generateRailwayBallastRoughness = (size = 512): THREE.DataTexture =>
  getTexture(`railway-ballast-roughness-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleRailwayBallast((x + 0.5) / size, (y + 0.5) / size);
        // Fractured granite faces 0.85-0.93, dusty voids 0.97
        const rough = clamp01(
          (0.89 + (s.grain - 0.5) * 0.08) * s.stoneMask + 0.97 * (1 - s.stoneMask)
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

// Creosoted oak railway sleeper grain (longitudinal fibers along U, cracks along V)
const sampleSleeperWood = (
  u: number,
  v: number
): { height: number; grain: number; split: number } => {
  const stretch = tileFbm(u * 0.25 + 0.11, v * 3.0 + 0.37, 8, 3);
  const fineFibers = tileFbm(u * 0.5 + 0.43, v * 6.0 + 0.19, 16, 2);
  const splitLine = Math.abs(tileFbm(u * 0.25 + 0.67, v * 2.0 + 0.53, 8, 2) - 0.5);
  const split = clamp01(1 - splitLine * 16);
  const grain = clamp01(stretch * 0.65 + fineFibers * 0.35);
  const height = clamp01(0.62 + (grain - 0.5) * 0.28 - split * 0.42);
  return { height, grain, split };
};

export const generateSleeperWoodColor = (size = 256): THREE.DataTexture =>
  getTexture(`railway-sleeper-color-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleSleeperWood((x + 0.5) / size, (y + 0.5) / size);
        // Weathered creosoted oak (#4a3a2c base with silvery-grey sun-bleached fiber highlights)
        const bleach = clamp01((s.grain - 0.52) * 1.8);
        const r = (0.27 + (s.grain - 0.5) * 0.08 + bleach * 0.06) * (1 - s.split * 0.35);
        const g = (0.21 + (s.grain - 0.5) * 0.07 + bleach * 0.06) * (1 - s.split * 0.35);
        const b = (0.16 + (s.grain - 0.5) * 0.05 + bleach * 0.055) * (1 - s.split * 0.35);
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

export const generateSleeperWoodNormal = (size = 256): THREE.DataTexture =>
  getTexture(`railway-sleeper-normal-v1-${size}`, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = sampleSleeperWood((x + 0.5) / size, (y + 0.5) / size).height;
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
    const slopeScale = 0.46 / Math.max(rms, 1e-6);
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

export const generateSleeperWoodRoughness = (size = 256): THREE.DataTexture =>
  getTexture(`railway-sleeper-roughness-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleSleeperWood((x + 0.5) / size, (y + 0.5) / size);
        const rough = clamp01(0.88 + (s.grain - 0.5) * 0.08 + s.split * 0.07);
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
