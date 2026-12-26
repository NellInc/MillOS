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
  [0.76, 0.7, 0.58], // bright Cotswold cream limestone
  [0.64, 0.58, 0.47], // weathered buff gravel
  [0.44, 0.44, 0.41], // cool dark grey flint chip
  [0.7, 0.6, 0.46], // warm honey sandstone chip
  [0.53, 0.5, 0.43], // mid-tone aggregate
  [0.78, 0.73, 0.63], // sun-bleached chalky limestone fleck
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

/**
 * A rolled path (endWater): pale limestone fines pressed flat, with chippings of 1 to 2 cm
 * showing in them, thick in one place and trodden under in the next. The pebbles above are
 * 7 cm across and stand as steep as bark: at a low sun every hollow went black.
 */
const FINES: readonly [number, number, number] = [0.5, 0.462, 0.392];
const CHIPS: readonly [number, number, number][] = [
  [0.66, 0.62, 0.54],
  [0.55, 0.49, 0.4],
  [0.38, 0.37, 0.345],
  [0.6, 0.53, 0.43],
  [0.45, 0.415, 0.35],
  [0.73, 0.69, 0.6],
  [0.48, 0.4, 0.3],
];
/** Slope of the relief, root mean square. */
const ROLLED_SLOPE = 0.17;

interface RolledSample {
  height: number;
  /** How far a chipping stands out of the fines here, 0 to 1, and which it is. */
  chip: number;
  id: number;
  /** 0 where feet have pressed it smooth, 1 where it lies loose. */
  loose: number;
  dust: number;
}
const sampleRolled = (u: number, v: number): RolledSample => {
  const loose = clamp01((tileFbm(u + 0.13, v + 0.41, 5, 3) - 0.34) * 2.6);
  const big = tilePebble(u, v, 92);
  const small = tilePebble(u + 0.37, v + 0.61, 150);
  // More of the stones lie under the fines where the path is trodden.
  const shown = big.id < 0.34 + 0.5 * loose ? big.crown : 0;
  const crumb = small.id < 0.45 + 0.4 * loose ? small.crown * 0.6 : 0;
  const top = shown >= crumb;
  return {
    height: Math.max(shown, crumb) * (0.62 + 0.38 * loose) + tileFbm(u, v, 110, 2) * 0.22,
    chip: clamp01(Math.max(shown, crumb) * 1.7),
    id: top ? (big.id * 97.3) % 1 : (small.id * 61.7) % 1,
    loose,
    dust: tileFbm(u + 0.71, v + 0.19, 20, 3),
  };
};

const rolledColour = (size: number): THREE.DataTexture =>
  getTexture(`gravel-path-color-v3-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const s = sampleRolled((x + 0.5) / size, (y + 0.5) / size);
        const stone = CHIPS[Math.min(CHIPS.length - 1, Math.floor(s.id * CHIPS.length))];
        const tone = (0.97 + 0.06 * s.loose) * (0.95 + 0.1 * s.dust);
        const i = (y * size + x) * 4;
        for (let c = 0; c < 3; c += 1) {
          const fines = FINES[c] * (0.93 + 0.14 * s.height);
          data[i + c] = Math.round(clamp01((fines + (stone[c] - fines) * s.chip) * tone) * 255);
        }
        data[i + 3] = 255;
      }
    const texture = markSurfaceSubstrate(createColorDataTexture(data, size, size), 'paving');
    texture.anisotropy = 8;
    return texture;
  });

const rolledRoughness = (size: number): THREE.DataTexture =>
  getTexture(`gravel-path-roughness-v2-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const s = sampleRolled((x + 0.5) / size, (y + 0.5) / size);
        const i = (y * size + x) * 4;
        data.fill(Math.round((0.96 - 0.07 * s.chip) * 255), i, i + 3);
        data[i + 3] = 255;
      }
    const texture = createLinearDataTexture(data, size, size);
    texture.anisotropy = 8;
    return texture;
  });

// ART endWater: each `artOn` below goes, with the big pebbles, when endWater is on for good.
export const generateGravelPathColor = (size = 512): THREE.DataTexture =>
  artOn('endWater')
    ? rolledColour(size)
    : getTexture(`gravel-path-color-v2-${size}`, () => {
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
  getTexture(`gravel-path-normal-${artOn('endWater') ? 'v2' : 'v1'}-${size}`, () => {
    const count = size * size;
    const rolled = artOn('endWater');
    const heightAt = rolled ? sampleRolled : sampleGravel;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = heightAt((x + 0.5) / size, (y + 0.5) / size).height;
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
    const slopeScale = (rolled ? ROLLED_SLOPE : 0.48) / Math.max(rms, 1e-6);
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
  artOn('endWater')
    ? rolledRoughness(size)
    : getTexture(`gravel-path-roughness-v1-${size}`, () => {
        const data = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y += 1) {
          for (let x = 0; x < size; x += 1) {
            const s = sampleGravel((x + 0.5) / size, (y + 0.5) / size);
            // Sun-worn flint & limestone pebbles are slightly smoother (0.81) than sandy pockets (0.97)
            const rough = clamp01(
              0.96 - s.coarseCrown * 0.17 - s.fineCrown * 0.06 + (s.drift - 0.5) * 0.04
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
