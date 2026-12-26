/**
 * Tileable weathered British asphalt / crushed-basalt tarmac aggregate
 * tangent-space normal map for carriageways, bridge decks, car parks, and
 * hardstanding aprons.
 *
 * Strictly isotropic and periodic across UV wrap boundaries so long roads and
 * open lots gain subtle crushed-stone mineral catch under low-angle sun and
 * dusk streetlamps without introducing directional streaks or tiling seams.
 */
import * as THREE from 'three';
import { getTexture, createLinearDataTexture } from '../utils/textureGenerator';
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

// Periodic Voronoi mineral chip height for crushed-basalt aggregate
const chipAggregate = (u: number, v: number, cells: number): number => {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let best = 4.0;
  let bestVal = 0.5;
  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      const cx = ix + ox;
      const cy = iy + oy;
      const jx = tileHash(cx * 3 + 5, cy * 7 + 11, cells * 3);
      const jy = tileHash(cx * 11 + 17, cy * 5 + 23, cells * 11);
      const dx = cx + 0.15 + jx * 0.7 - gx;
      const dy = cy + 0.15 + jy * 0.7 - gy;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) {
        best = d2;
        bestVal = tileHash(cx * 13 + 3, cy * 17 + 19, cells * 13);
      }
    }
  }
  const dist = Math.sqrt(best);
  const crown = clamp01(1 - dist * 1.45);
  return crown * crown * (0.55 + bestVal * 0.45);
};

/**
 * How many times the relief repeats for each repeat of a paving's colour (endGround).
 * The colour tiles are about 3.3 m; chippings of a real size need one of about 1.1 m.
 */
export const TARMAC_NORMAL_PER_TILE = artOn('endGround') ? 3 : 1;

/** Root mean square slope of the chippings, before a surface's own `normalScale`. */
export const CHIPPING_SLOPE = 0.27;

/**
 * Rolled chippings for a tile of about a metre (endGround): stones 9 to 16 mm across, each
 * a nearly flat face with its own small tilt, pressed level by the roller, and no swell
 * between them. The old map drew 56 domes across 3.3 m, six centimetres each, which low
 * sun turned into hammered leather. These are gone two or three steps from the eye, by the
 * mips alone, and then the ground is flat, as a rolled road is.
 */
const generateChippingNormal = (size: number): THREE.DataTexture =>
  getTexture(`tarmac-chipping-normal-v1-${size}`, () => {
    const cells = Math.round(size / 5.8);
    const slopes = new Float32Array(size * size * 2);
    const px = size / cells;
    let square = 0;
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const gx = (x + 0.5) / px;
        const gy = (y + 0.5) / px;
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        let near = 9;
        let next = 9;
        let [toX, toY, nextX, nextY, stoneX, stoneY] = [0, 0, 0, 0, 0, 0];
        for (let j = iy - 1; j <= iy + 1; j += 1)
          for (let i = ix - 1; i <= ix + 1; i += 1) {
            const [ci, cj] = [wrapInt(i, cells), wrapInt(j, cells)];
            const dx = i + 0.05 + 0.9 * intHash(ci + 41, cj + 503) - gx;
            const dy = j + 0.05 + 0.9 * intHash(ci + 709, cj + 23) - gy;
            const d = dx * dx + dy * dy;
            if (d < near) {
              [next, nextX, nextY] = [near, toX, toY];
              [near, toX, toY] = [d, dx, dy];
              [stoneX, stoneY] = [ci, cj];
            } else if (d < next) [next, nextX, nextY] = [d, dx, dy];
          }
        // The nearest edge between two stones, and how far this point is inside it.
        const span = Math.hypot(nextX - toX, nextY - toY) || 1;
        const inside = (next - near) / (2 * span);
        const fall = clamp01(1 - inside / 0.17);
        const o = (y * size + x) * 2;
        // The face's own tilt, and the arris down into the binder at its edge.
        slopes[o] =
          (intHash(stoneX + 311, stoneY + 7) - 0.5) * 1.1 - ((nextX - toX) / span) * fall * 1.2;
        slopes[o + 1] =
          (intHash(stoneX + 5, stoneY + 977) - 0.5) * 1.1 - ((nextY - toY) / span) * fall * 1.2;
        square += slopes[o] ** 2 + slopes[o + 1] ** 2;
      }
    const scale = CHIPPING_SLOPE / Math.sqrt(square / (size * size));
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i += 1) {
      const nx = -slopes[i * 2] * scale;
      const ny = -slopes[i * 2 + 1] * scale;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      data[i * 4] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      data[i * 4 + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      data[i * 4 + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i * 4 + 3] = 255;
    }
    const texture = createLinearDataTexture(data, size, size);
    texture.anisotropy = 8;
    return texture;
  });

export const generateTarmacNormal = (size = 512): THREE.DataTexture =>
  artOn('endGround') ? generateChippingNormal(size) : generateDomedNormal(size);

// ART endGround: goes when endGround is on for good, with the helpers only it uses.
const generateDomedNormal = (size: number): THREE.DataTexture =>
  getTexture(`tarmac-aggregate-normal-v1-${size}`, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const macro = tileFbm(u + 0.11, v + 0.37, 8, 3);
        const fine = tileFbm(u + 0.53, v + 0.19, 48, 2);
        const chips = chipAggregate(u, v, 56);
        const microChips = chipAggregate(u + 0.41, v + 0.27, 96);
        // Subtle rolled-asphalt crown + crisp basalt aggregate chips
        heights[y * size + x] = macro * 0.22 + fine * 0.24 + chips * 0.34 + microChips * 0.2;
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
    const slopeScale = 0.48 / Math.max(rms, 1e-6);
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
