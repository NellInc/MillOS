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
import { artOn } from '../runtime/artSwitches';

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
  [0.66, 0.61, 0.52], // warm buff Cotswold limestone
  [0.56, 0.55, 0.5], // weathered river-grey Yorkstone
  [0.71, 0.64, 0.53], // honey dressed sandstone
  [0.51, 0.51, 0.47], // damp slate-grey ashlar
  [0.63, 0.58, 0.49], // ochre-toned engineering stone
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

/**
 * finWater. The same stone, laid by a mason: courses of four heights, blocks of twelve
 * lengths, 2 cm of joint, and tints a cart load of one quarry would have. The joints
 * above are a hand wide with their bevels, over blocks all of one size in five colours,
 * which read as toy bricks. A block is `[u0, u1, v0, v1]` in the tile; `u1` may pass 1.
 */
const LAID_COURSES: readonly (readonly [height: number, first: number, ...widths: number[]])[] = [
  [0.42, 0.21, 0.86, 0.5, 0.64],
  [0.33, 0.68, 0.46, 0.92, 0.62],
  [0.4, 0.05, 0.74, 0.56, 0.7],
  [0.35, 0.49, 1.0, 0.42, 0.58],
];
export const CANAL_LAID_BLOCKS: readonly (readonly [number, number, number, number])[] = (() => {
  const blocks: [number, number, number, number][] = [];
  let v = 0;
  for (const [height, first, ...widths] of LAID_COURSES) {
    let u = first / 2;
    for (const width of widths) {
      blocks.push([u, u + width / 2, v, v + height / 1.5]);
      u += width / 2;
    }
    v += height / 1.5;
  }
  return blocks;
})();
const LAID_ON = artOn('finWater');
/** Part of the maps' own names, so the two layings never share a stored picture. */
const LAYING = LAID_ON ? 'v2' : 'v1';

const sampleLaidAshlar = (u: number, v: number): AshlarSample => {
  const wobble = tileFbm(u + 0.19, v + 0.63, 24, 2) - 0.5;
  let index = 0;
  let edgeDist = 0;
  for (let i = 0; i < CANAL_LAID_BLOCKS.length; i++) {
    const [u0, u1, v0, v1] = CANAL_LAID_BLOCKS[i];
    if (v < v0 || v >= v1) continue;
    const at = u < u0 ? u + 1 : u;
    if (at < u0 || at >= u1) continue;
    index = i;
    edgeDist = Math.min((at - u0) * 2, (u1 - at) * 2, (v - v0) * 1.5, (v1 - v) * 1.5);
  }
  edgeDist += wobble * 0.007;
  const t = clamp01((edgeDist - 0.0075) / 0.011);
  const blockMask = t * t * (3 - 2 * t);
  const grain = tileFbm(u + 0.13, v + 0.41, 20, 3);
  const fine = tileFbm(u + 0.59, v + 0.17, 56, 2);
  const weather = tileFbm(u + 0.37, v + 0.71, 6, 2);
  const moss = clamp01((tileFbm(u + 0.73, v + 0.29, 10, 2) - 0.48) * 1.9);
  const blockTone = (tileHash(index * 23 + 3, index * 11 + 19, 64) - 0.5) * 0.075;
  const height =
    blockMask * (0.62 + (grain - 0.5) * 0.3 + (fine - 0.5) * 0.14 + blockTone * 0.5) +
    (1 - blockMask) * (0.3 + (fine - 0.5) * 0.08);
  return {
    height,
    blockMask,
    jointMask: 1 - blockMask,
    paletteIndex: Math.floor(tileHash(index * 13 + 7, index * 17 + 23, 64) * 4.999),
    blockTone,
    grain,
    weather,
    moss,
  };
};

/** The five tints drawn together, two parts in three of the way to their mean. */
const LAID_PALETTE = ASHLAR_PALETTE.map(
  (c) =>
    c.map((v, k) => {
      const mean = ASHLAR_PALETTE.reduce((sum, p) => sum + p[k], 0) / ASHLAR_PALETTE.length;
      return v + (mean - v) * 0.62;
    }) as [number, number, number]
);

const sampleCanalAshlar = (u: number, v: number): AshlarSample => {
  // ART finWater: what follows goes when finWater is on for good, with ASHLAR's two counts.
  if (LAID_ON) return sampleLaidAshlar(u, v);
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
  getTexture(`canal-masonry-color-${LAYING}-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const s = sampleCanalAshlar(u, v);
        const base = (LAID_ON ? LAID_PALETTE : ASHLAR_PALETTE)[s.paletteIndex];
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
  getTexture(`canal-masonry-normal-${LAYING}-${size}`, () => {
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
  getTexture(`canal-masonry-roughness-${LAYING}-${size}`, () => {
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
