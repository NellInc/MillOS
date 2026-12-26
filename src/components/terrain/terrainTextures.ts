/**
 * Terrain-owned procedural surface textures.
 *
 * WHY THESE LIVE HERE AND NOT IN `src/textures/`
 * ----------------------------------------------
 * `src/textures/*` is the shared library consumed by machines, walls, village
 * and farm. Everything in this file is specific to the unified terrain shader:
 * the packing layout, the height-field centring and the tileability guarantees
 * below only make sense for `TerrainMaterial`. Keeping them local means the
 * terrain can change its packing without re-tuning twenty other materials.
 * The detailed grass and earth pairs are terrain-owned. Low retains the
 * shared grass and the small earth map; tarmac remains shared on every tier.
 *
 * PACKING (`*Surface` textures, RGBA, linear / NoColorSpace)
 *   R = tangent-space normal X, biased to 0..1
 *   G = tangent-space normal Y, biased to 0..1
 *   B = roughness
 *   A = surface height, re-centred so the channel mean is 0.5
 *
 * Ambient occlusion is NOT stored: the shader derives it from the height
 * channel, which is exactly what a separate channel would have contained. One
 * RGBA tap therefore yields normal + roughness + AO + blend height, which keeps
 * the terrain inside a comfortable fragment sampler budget. The height channel
 * is mean-centred on 0.5 for two reasons: the shader's AO remap must be
 * non-linear or the average texel would be occluded, and the height blend
 * compares the four channels against each other, which is only meaningful when
 * they share a datum. See TerrainMaterial.tsx.
 *
 * Note the shader samples these by hand, so the "roughness must be written to
 * green / metalness to blue" rule for three's built-in `roughnessMap` and
 * `metalnessMap` slots does not apply here - nothing in this file is ever
 * assigned to one of those slots.
 *
 * TILEABILITY IS MANDATORY HERE
 * The shared generators use `fbmNoise`/`voronoi`, which are not periodic, so a
 * tile boundary carries a small albedo discontinuity. That is tolerable in an
 * albedo map and fatal in a height/normal map: a seam becomes a hard lighting
 * line repeated every 6.5 world units. Every generator below therefore uses the
 * periodic `tileFbm` / `tileVoronoi` helpers and wraps its central differences.
 */

import * as THREE from 'three';
import {
  getTexture,
  createColorDataTexture,
  createLinearDataTexture,
} from '../../utils/textureGenerator';
import { artOn } from '../../runtime/artSwitches';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const wrapInt = (value: number, period: number): number => {
  const m = value % period;
  return m < 0 ? m + period : m;
};

/**
 * Integer hash.
 *
 * Deliberately NOT the shared `hash()` from textureGenerator: that one is
 * `fract(sin(...) * 43758)`, and these generators need ~30 lattice samples per
 * texel across four textures. Measured on this machine, the trigonometric hash
 * cost 1.6s of main-thread time at first terrain mount - a visible hitch during
 * scene load. This integer mix is deterministic, uniform, and ~5x faster.
 */
const intHash = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** Periodic hash: identical at `x` and `x + period`, so lattices tile exactly. */
const tileHash = (x: number, y: number, period: number): number =>
  intHash(wrapInt(x, period), wrapInt(y, period));

/** Value noise on a periodic lattice of `period` cells across the texture. */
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

  const nx0 = n00 * (1 - sx) + n10 * sx;
  const nx1 = n01 * (1 - sx) + n11 * sx;
  return nx0 * (1 - sy) + nx1 * sy;
};

/**
 * Tiling fBm. `cells` is the octave-0 lattice size in cells across the whole
 * texture and must be an integer; each octave doubles it, so every octave stays
 * periodic over the texture and the result wraps exactly.
 */
const tileFbm = (u: number, v: number, cells: number, octaves: number): number => {
  let value = 0;
  let amplitude = 0.5;
  let freq = 1;
  let maxValue = 0;
  for (let i = 0; i < octaves; i++) {
    const period = cells * freq;
    value += tileValueNoise(u * period, v * period, period) * amplitude;
    maxValue += amplitude;
    amplitude *= 0.5;
    freq *= 2;
  }
  return value / maxValue;
};

/**
 * Tiling Worley/voronoi over `cells` cells across the texture.
 *
 * `edge` is the classic F2 - F1. It is NOT a distance to the cell boundary: it
 * collapses toward zero over a wide region wherever two feature points sit
 * close together, so a threshold on it draws a fat dark smudge there instead
 * of a line. `border` is the true distance to the bisector of the two nearest
 * points, (F2^2 - F1^2) / (2 |p2 - p1|), and is what a line should threshold.
 */
const tileVoronoi = (
  u: number,
  v: number,
  cells: number
): { dist: number; edge: number; border: number; id: number } => {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  let minDist = 8;
  let secondDist = 8;
  let ax = 0;
  let ay = 0;
  let bx = 0;
  let by = 0;
  let nearestX = 0;
  let nearestY = 0;

  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const cx = tileHash(ix + ox, iy + oy, cells);
      const cy = tileHash(ix + ox + 101, iy + oy + 57, cells);
      const dx = ox + cx - fx;
      const dy = oy + cy - fy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < minDist) {
        secondDist = minDist;
        bx = ax;
        by = ay;
        minDist = d;
        ax = dx;
        ay = dy;
        nearestX = ix + ox;
        nearestY = iy + oy;
      } else if (d < secondDist) {
        secondDist = d;
        bx = dx;
        by = dy;
      }
    }
  }

  const separation = Math.max(1e-4, Math.hypot(bx - ax, by - ay));
  const border = (secondDist * secondDist - minDist * minDist) / (2 * separation);
  // `id` is a stable 0..1 value per cell, for giving each cell its own tone.
  return {
    dist: minDist,
    edge: secondDist - minDist,
    border,
    id: tileHash(nearestX + 17, nearestY + 91, cells),
  };
};

const smoothRamp = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/**
 * What turns the high-definition verge from packed grit into earth: lumps,
 * moss and litter, shared by the albedo and the relief so they register.
 * Feature sizes on the 4.5 m tile at 512 px: clods 32 cm (37 px) with 12 cm
 * crumbs (14 px) between them, moss in 17 cm beds (20 px) gathered where the
 * ground holds damp, leaf litter 11 cm (12 px).
 *
 * Two things keep it soil and not paving. The lattices are bent by a slow
 * warp, so no clod edge runs straight; and a lump is shaded by a wide soft
 * fall from crown to hollow, never by a line drawn round it.
 * Everything is small and scattered on purpose: the tile repeats every 4.5 m,
 * and one large patch of anything would be seen as a row of patches.
 */
/**
 * endFarm: worn ground is trodden flat, with stones here and there and loose clods in a few
 * places. Even lumps edge to edge, each with its own shadow, read as roof tiles.
 */
const TRODDEN = artOn('endFarm');
const stoneAt = (pebble: { dist: number; id: number }) => {
  const stone = clamp01(1 - pebble.dist * 2.1);
  if (!TRODDEN) return stone;
  // One in twelve is a stone, no two of a size, and low domes: more of them, or steeper ones,
  // looked like holes punched in rows.
  if (pebble.id < 0.92) return 0;
  const from = pebble.dist * (2.1 + (pebble.id - 0.92) * 24);
  return clamp01(1 - from * from);
};
const sampleEarthCover = (u: number, v: number) => {
  const wu = u + (tileFbm(u + 0.2, v + 0.6, 10, 2) - 0.5) * 0.035;
  const wv = v + (tileFbm(u + 0.9, v + 0.4, 10, 2) - 0.5) * 0.035;
  const clod = tileVoronoi(wu + 0.31, wv + 0.57, 14);
  const crumb = tileVoronoi(wu + 0.67, wv + 0.13, 37);
  const loose = TRODDEN ? smoothRamp(0.55, 0.7, tileFbm(u + 0.55, v + 0.35, 6, 2)) : 1;
  const damp = tileFbm(u + 0.41, v + 0.09, 7, 2);
  const tuft = tileFbm(u + 0.7, v + 0.2, 96, 2);
  const moss =
    smoothRamp(0.53, 0.63, damp) *
    smoothRamp(0.47, 0.6, tileFbm(u + 0.12, v + 0.77, 26, 2)) *
    (0.7 + 0.3 * tuft);
  return {
    /** 1 on the crown of a lump, 0 in the hollow between lumps. */
    lump:
      0.82 * (1 - loose) +
      loose * (smoothRamp(0, 0.3, clod.border) * 0.65 + smoothRamp(0, 0.28, crumb.border) * 0.35),
    /** Each lump's own 0..1 tone. */
    tone: 0.5 + (clod.id * 0.6 + crumb.id * 0.4 - 0.5) * loose,
    moss,
    tuft,
    litter: smoothRamp(0.7, 0.78, tileFbm(u + 0.83, v + 0.29, 42, 2)) * (1 - moss),
  };
};

interface SurfaceSample {
  /** Relief height, any range - the builder re-centres and normalises it. */
  height: number;
  /** Perceptual roughness, 0..1. */
  roughness: number;
}

/**
 * Build a packed surface texture from a height/roughness field.
 *
 * The gradient is RMS-normalised to `targetSlope` rather than scaled by a hand
 * tuned bump constant, so the apparent relief is independent of `size` and of
 * the height field's absolute amplitude. That removes the usual "regenerate,
 * eyeball, retune" loop, which matters because this cannot be checked in a
 * browser from here.
 */
function buildSurfaceTexture(
  cacheKey: string,
  size: number,
  targetSlope: number,
  sample: (u: number, v: number) => SurfaceSample
): THREE.DataTexture {
  return getTexture(cacheKey, () => {
    const count = size * size;
    const heights = new Float32Array(count);
    const roughness = new Float32Array(count);

    let heightSum = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const s = sample((x + 0.5) / size, (y + 0.5) / size);
        const i = y * size + x;
        heights[i] = s.height;
        roughness[i] = s.roughness;
        heightSum += s.height;
      }
    }

    // Wrapped central differences. Wrapping is what keeps the normal map seam
    // free at the tile boundary; a clamped edge would leave a lit hairline.
    const gradX = new Float32Array(count);
    const gradY = new Float32Array(count);
    let sqSum = 0;
    for (let y = 0; y < size; y++) {
      const rowUp = ((y - 1 + size) % size) * size;
      const rowDown = ((y + 1) % size) * size;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const left = (x - 1 + size) % size;
        const right = (x + 1) % size;
        const gx = (heights[row + right] - heights[row + left]) * 0.5;
        const gy = (heights[rowDown + x] - heights[rowUp + x]) * 0.5;
        gradX[row + x] = gx;
        gradY[row + x] = gy;
        sqSum += gx * gx + gy * gy;
      }
    }

    const rms = Math.sqrt(sqSum / Math.max(1, count));
    const slopeScale = targetSlope / Math.max(rms, 1e-6);
    // Re-centre the height channel on 0.5 so the shader can use it directly as
    // a signed second-scale detail term with no per-texture calibration.
    const heightShift = 0.5 - heightSum / Math.max(1, count);

    const data = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      // OpenGL-convention tangent normal of a height field h(x, y):
      // n = normalize(-dh/dx, -dh/dy, 1). The terrain's tiling UV is world XZ,
      // so +U is world +X and +V is world +Z; the shader rebuilds the frame
      // from that assumption.
      const nx = -gradX[i] * slopeScale;
      const ny = -gradY[i] * slopeScale;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = i * 4;
      data[o] = Math.round(clamp01(nx * inv * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round(clamp01(ny * inv * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(clamp01(roughness[i]) * 255);
      data[o + 3] = Math.round(clamp01(heights[i] + heightShift) * 255);
    }

    return createLinearDataTexture(data, size, size);
  });
}

/** A leaf in a periodic, jittered cell. Both albedo and relief sample this field.
 * At 64 cells over 6.5 m, leaves are ~8 cm long, not metre-sized noise clumps.
 * Bounded support keeps the cell edge continuous; hashed directions avoid comb rows.
 */
const grassLeaf = (u: number, v: number) => {
  const cells = 64;
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const seed = tileHash(ix, iy, cells);
  const dx = tileHash(ix + 19, iy + 7, cells) * 2 - 1;
  const dy = tileHash(ix + 37, iy + 43, cells) * 2 - 1;
  const inverse = 1 / Math.max(0.001, Math.hypot(dx, dy));
  const px = x - ix - 0.5 - (seed - 0.5) * 0.12;
  const py = y - iy - 0.5 - (tileHash(ix + 5, iy, cells) - 0.5) * 0.12;
  const along = (px * dx + py * dy) * inverse;
  const across = (py * dx - px * dy) * inverse;
  const length = 0.31 + seed * 0.09;
  const taper = Math.max(0, 1 - (along / length) ** 2);
  const width = (0.07 + seed * 0.025) * taper;
  const leaf = width > 0 ? clamp01((width - Math.abs(across)) * 35) : 0;
  const ridge = leaf * (1 - Math.min(1, Math.abs(across) / Math.max(width, 0.001)));
  return { leaf, ridge, dry: seed > 0.86 ? 1 : 0 };
};

/**
 * A layer of blades placed anywhere in their cell (full jitter, 3x3 search),
 * so unlike `grassLeaf` they keep no lattice. `light` and `dark` are coverage
 * of the sunlit and the shaded blades; about half of each.
 */
const grassBladeLayer = (u: number, v: number, cells: number, salt: number) => {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let light = 0;
  let dark = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const seed = tileHash(cx + salt, cy, cells);
      const px = x - (cx + 0.08 + tileHash(cx, cy + salt, cells) * 0.84);
      const py = y - (cy + 0.08 + tileHash(cx + 2 * salt, cy + 5, cells) * 0.84);
      const angle = tileHash(cx + 11, cy + 3 * salt, cells) * Math.PI;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const along = px * dx + py * dy;
      const across = py * dx - px * dy;
      const length = 0.55 + seed * 0.3;
      const taper = Math.max(0, 1 - (along / length) ** 2);
      const width = (0.085 + seed * 0.04) * taper;
      if (width <= 0) continue;
      const blade = clamp01((width - Math.abs(across)) * 18);
      if (seed > 0.5) light = Math.max(light, blade);
      else dark = Math.max(dark, blade);
    }
  }
  return { light, dark };
};

/** Terrain-only albedo: lance-shaped leaves over a meadow understorey.
 *
 * v1 carried one pale leaf per 16 px cell, centred to within 6% of the cell,
 * over two smooth noise fields: a regular grid of straw dashes on a soft green
 * wash. Magnified at the 2-10 m of the close cameras (6.5 m tile, 157 texels
 * per metre) that read as smeared grass (maps-after-2: caravan, cars, huts,
 * picnic-shelter, square). v2 keeps that leaf (the relief map is built on the
 * same field) and adds two jittered blade layers, at 40 and 27 cells (25 and
 * 38 px), half sunlit and half shaded, and blade-scale mottling at 64 and 128
 * cells (16 and 8 px, above the 4-6 px floor), and fades half of the v1
 * leaves back to 30% so their grid stops reading. The light and dark terms are
 * balanced so the mean colour stays within a level of v1.
 * Working if the worker seeds this exact key and neighbouring lawns stay unchanged.
 */
const generateLongTurf = (size: number): THREE.DataTexture =>
  // v3 (2026-12-09): base moved from (0.275, 0.435, 0.215), a green
  // whose red sat 37% under its green, to the handbook's olive. Its mean lands
  // on GRASS_PALETTE.meadow (#566939); lush, dry and mown are the ground
  // character map's tints over it, not separate textures.
  getTexture(`terrain-grass-albedo-v3-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        const tuft = tileFbm(u, v, 10, 3);
        const fine = tileFbm(u + 0.31, v + 0.17, 32, 2) - 0.5;
        const mottle =
          (tileFbm(u + 0.57, v + 0.11, 64, 1) - 0.5) * 0.05 +
          (tileFbm(u + 0.13, v + 0.83, 128, 1) - 0.5) * 0.035;
        const { leaf: cellLeaf, ridge: cellRidge, dry } = grassLeaf(u, v);
        // Half of the lattice leaves fade back into the sward, so their 16 px
        // grid stops reading as a pattern. The relief keeps every leaf.
        const keep = tileHash(Math.floor(u * 64) + 3, Math.floor(v * 64) + 29, 64) < 0.5 ? 0.3 : 1;
        const leaf = cellLeaf * keep;
        const ridge = cellRidge * keep;
        const near = grassBladeLayer(u, v, 40, 7);
        const far = grassBladeLayer(u, v, 27, 13);
        const sunlit = Math.max(near.light, far.light * 0.8);
        const shaded = Math.max(near.dark, far.dark * 0.8) * (1 - sunlit);
        const i = (y * size + x) * 4;
        const light = (tuft - 0.5) * 0.14 + fine * 0.05 + mottle;
        const blade = sunlit * 0.05 - shaded * 0.055;
        data[i] = Math.round(
          clamp01(0.322 + light + blade * 0.8 + leaf * (0.065 + dry * 0.075) + ridge * 0.035) * 255
        );
        data[i + 1] = Math.round(
          clamp01(0.398 + light + blade + leaf * (0.065 + dry * 0.025) + ridge * 0.025) * 255
        );
        data[i + 2] = Math.round(
          clamp01(0.212 + light * 0.8 + blade * 0.55 + leaf * (0.025 + dry * 0.025)) * 255
        );
        data[i + 3] = 255;
      }
    }
    return createColorDataTexture(data, size, size);
  });

/**
 * Close turf (finFields): a nap of blades 4 to 10 cm long, clover in patches, a few
 * daisies and worm casts. The layers above drew blades of 18 to 41 cm, which at the feet
 * read as a smeared photograph. Its mean is the old picture's, so every lawn keeps its tone.
 */
const generateFineTurf = (size: number): THREE.DataTexture =>
  getTexture(`terrain-turf-albedo-v1-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    /** Distance in cells to this cell's one thing, and its own chance. */
    const spot = (u: number, v: number, cells: number, salt: number) => {
      const x = u * cells,
        y = v * cells;
      const ix = Math.floor(x),
        iy = Math.floor(y);
      return {
        dx: x - ix - 0.25 - 0.5 * tileHash(ix + salt, iy, cells),
        dy: y - iy - 0.25 - 0.5 * tileHash(ix, iy + salt, cells),
        chance: tileHash(ix + 3 * salt, iy + 7, cells),
        size: tileHash(ix + 7, iy + 3 * salt, cells),
      };
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size,
          v = (y + 0.5) / size;
        const tuft = tileFbm(u, v, 10, 3) - 0.5,
          fine = tileFbm(u + 0.31, v + 0.17, 40, 3) - 0.5,
          grain = tileHash(x, y, size) - 0.5;
        const near = grassBladeLayer(u, v, 80, 7),
          far = grassBladeLayer(u, v, 118, 13),
          deep = grassBladeLayer(u, v, 146, 29);
        const sunlit = Math.max(near.light, far.light * 0.85, deep.light * 0.5),
          shaded = Math.max(near.dark, far.dark, deep.dark * 0.8) * (1 - sunlit);
        const light = tuft * 0.13 + fine * 0.1 + grain * 0.035;
        const blade = sunlit * 0.095 - shaded * 0.085;
        // Old blades lie bleached among the new, thickest where the sward is thin.
        const hay = sunlit * clamp01(-6 * (tileFbm(u + 0.4, v + 0.7, 14, 2) - 0.42));
        let r = 0.3215 + light + blade * 0.82 + hay * 0.07,
          g = 0.3965 + light + blade + hay * 0.03,
          b = 0.21 + light * 0.75 + blade * 0.5 + hay * 0.02;
        // Clover: rounder, cooler leaves with a pale band, in patches of its own.
        const patch = clamp01((tileFbm(u + 0.83, v + 0.29, 6, 3) - 0.53) * 9);
        if (patch > 0) {
          const leaf = spot(u, v, 150, 11);
          const from = Math.hypot(leaf.dx, leaf.dy) / (0.3 + 0.16 * leaf.size);
          const on = patch * clamp01((1.1 - from) * 4) * (leaf.chance < 0.7 ? 0.9 : 0);
          const band = clamp01(1 - Math.abs(from - 0.6) * 5) * 0.035;
          r += (0.292 + band + (leaf.size - 0.5) * 0.06 - r) * on;
          g += (0.405 + band + (leaf.size - 0.5) * 0.07 - g) * on;
          b += (0.206 + band + (leaf.size - 0.5) * 0.04 - b) * on;
        }
        const daisy = spot(u, v, 34, 19);
        if (daisy.chance < 0.03 + 0.05 * patch) {
          const from = (Math.hypot(daisy.dx, daisy.dy) / 34) * 650;
          const petal = clamp01(1.25 + 0.4 * daisy.size - from);
          r += (0.8 - r) * petal;
          g += (0.79 - g) * petal;
          b += (0.72 - b) * petal;
          const eye = clamp01(0.55 - from) * 1.6;
          r += (0.74 - r) * eye;
          g += (0.6 - g) * eye;
          b += (0.16 - b) * eye;
        }
        const cast = spot(u, v, 22, 31);
        if (cast.chance < 0.16) {
          const from = (Math.hypot(cast.dx, cast.dy) / 22) * 650 + fine * 5 + grain * 1.5;
          const on = clamp01(1.9 - from) * 0.8;
          r += (0.33 - r) * on;
          g += (0.31 - g) * on;
          b += (0.2 - b) * on;
        }
        const i = (y * size + x) * 4;
        data[i] = Math.round(clamp01(r) * 255);
        data[i + 1] = Math.round(clamp01(g) * 255);
        data[i + 2] = Math.round(clamp01(b) * 255);
        data[i + 3] = 255;
      }
    }
    return createColorDataTexture(data, size, size);
  });

export const generateTerrainGrass = (size = 1024): THREE.DataTexture =>
  // ART finFields: the long-bladed picture goes when finFields is on for good.
  artOn('finFields') ? generateFineTurf(size) : generateLongTurf(size);

/**
 * Grass relief: tussocks and irregular blade clusters.
 *
 * Runtime maps use 512px: tussocks ~51px, clumps ~16px, leaf cells 8px.
 * The 1024px albedo resolves finer silhouettes while the matching relief
 * stays filtered and restrained.
 */
export const generateGrassSurface = (size: number = 256): THREE.DataTexture =>
  // A 0.55 RMS slope made the 20-65 cm tuft field read as broken ground.
  // A same-page normal-only control isolated that coarse lighting pattern.
  // 0.12 keeps centimetre-scale leaf relief without terrain-sized ridges.
  // Working if the decoded slope stays near 0.12 at each tested resolution.
  buildSurfaceTexture(`terrain-grass-surface-v5-${size}`, size, 0.12, (u, v) => {
    const tussock = tileFbm(u, v, 10, 3);
    const clump = tileFbm(u + 0.31, v + 0.17, 32, 2);
    // A two-dimensional tuft field preserves tileability without long comb rows.
    const tips = tileFbm(u + 0.23, v + 0.61, 22, 2);
    const thin = tileFbm(u + 0.71, v + 0.53, 6, 2);

    let height = 0.5 * tussock + 0.3 * clump + 0.2 * tips * (0.35 + 0.65 * tussock);
    const { leaf, ridge } = grassLeaf(u, v);
    height += leaf * 0.065 + ridge * 0.045;
    // Worn/thin patches sit lower and pick up more soil.
    height -= Math.max(0, 0.42 - thin) * 0.5;

    // Blade tips catch light; cavities between tussocks stay matte.
    const roughness = 0.86 + (1 - clamp01(height)) * 0.09 + (tileFbm(u, v, 4, 2) - 0.5) * 0.03;

    return { height, roughness: clamp01(roughness) };
  });

/**
 * Asphalt relief: rounded aggregate proud of the binder, plus shrinkage cracks
 * and joint lines. Roughness carries a wide 0.66-0.95 spread because that
 * spread - not the albedo - is what makes asphalt read as asphalt.
 *
 * Feature periods at the default 256px: aggregate ~6.4px, binder grit ~4px,
 * crack cells ~36px.
 */
// ART finPaving: goes when finPaving is on for good, with `cracked` below.
export const generateTarmacSurface = (size: number = 256): THREE.DataTexture =>
  artOn('finPaving') ? generateSoundTarmacSurface(size) : generateCrackedTarmacSurface(size);

/**
 * The same ground with no crack in it. A crack in a tile is a net of cells over
 * every bay of the yard, repeated each 3.3 m, which low sun embossed and rain lit
 * as white flecks; the long cracks lie once each, in `groundFineLayout.ts`. The
 * stones stand a third as proud: they are 8 cm across in this tile.
 */
const generateSoundTarmacSurface = (size: number): THREE.DataTexture =>
  buildSurfaceTexture(`terrain-tarmac-surface-v4-${size}`, size, 0.13, (u, v) => {
    const stone = clamp01(1 - tileVoronoi(u, v, 40).dist * 1.9);
    const binder = tileFbm(u, v, 64, 2);
    const polish = tileFbm(u + 0.44, v + 0.29, 5, 2);
    const height = 0.42 + stone * 0.14 + (binder - 0.5) * 0.18;
    const roughness = 0.9 + stone * 0.05 - Math.max(0, polish - 0.5) * 0.48;
    return { height, roughness: Math.max(0.66, Math.min(0.95, roughness)) };
  });

const generateCrackedTarmacSurface = (size: number): THREE.DataTexture =>
  buildSurfaceTexture(`terrain-tarmac-surface-v3-${size}`, size, 0.3, (u, v) => {
    const aggregate = tileVoronoi(u, v, 40);
    const stone = clamp01(1 - aggregate.dist * 1.9);
    const binder = tileFbm(u, v, 64, 2);
    const crack = tileVoronoi(u + 0.13, v + 0.61, 7);
    // Threshold the true border distance, not F2 - F1: the latter drew a fat
    // dark smudge wherever two feature points nearly coincided, one or two per
    // 3.3 m tile, and through the normal map and cavity AO those repeated as
    // the scalloped lattice the art review saw in `yard`. 0.035 cells is
    // ~1.3 px each side at 256: a crack line, not a gutter.
    const crackDepth = crack.border < 0.035 ? (0.035 - crack.border) / 0.035 : 0;
    const polish = tileFbm(u + 0.44, v + 0.29, 5, 2);

    let height = 0.42 + stone * 0.42 + (binder - 0.5) * 0.16;
    height -= crackDepth * 0.45;

    let roughness = 0.9 + stone * 0.05;
    // Tyre-polished bands. Kept above 0.66 - a lower minimum on a plane this
    // large turns the single shadow-casting sun into a travelling hotspot.
    roughness -= Math.max(0, polish - 0.5) * 0.48;
    roughness -= crackDepth * 0.04;

    return { height, roughness: Math.max(0.66, Math.min(0.95, roughness)) };
  });

/**
 * Dirt / gravel verge relief: packed earth with embedded pebbles and rutting.
 * Feature periods at the default 256px: pebbles ~5.6px, ruts ~32px.
 */
export const generateDirtSurface = (size: number = 256): THREE.DataTexture =>
  buildSurfaceTexture(
    `terrain-dirt-surface-${size > 256 ? 'v4' : 'v3'}-${size}${TRODDEN ? '-trodden2' : ''}`,
    size,
    // Flat ground has little relief to share out: at the full slope its few stones stood like thorns.
    TRODDEN ? 0.2 : 0.45,
    (u, v) => {
      const pebble = tileVoronoi(u, v, 46);
      const stone = stoneAt(pebble) * (TRODDEN ? 0.35 : 1);
      const earth = tileFbm(u, v, 8, 3);
      const rut = tileFbm(u + 0.23, v + 0.87, 5, 2);
      const grit = tileFbm(u + 0.66, v + 0.12, 40, 2);

      let height = 0.4 + stone * 0.38 + (earth - 0.5) * 0.3 + (grit - 0.5) * 0.1;
      height -= Math.max(0, rut - 0.58) * 0.6;
      // Fine quartz/soil grains resolve at 512px without enlarging the stones.
      height += (tileFbm(u + 0.17, v + 0.43, 128, 1) - 0.5) * 0.07;

      // Damp ruts are smoother; dry gritty earth is very rough.
      let roughness = 0.94 - Math.max(0, rut - 0.58) * 0.22 + (grit - 0.5) * 0.04;

      if (size > 256) {
        // Lumps stand proud of the hollows between them, moss cushions sit on
        // top, and a fallen leaf is a thin flat thing lying on both.
        const cover = sampleEarthCover(u, v);
        height += cover.lump * 0.3 + (cover.tone - 0.5) * 0.1;
        height += cover.moss * (0.1 + cover.tuft * 0.1) + cover.litter * 0.04;
        roughness = roughness * (1 - cover.moss) + 0.97 * cover.moss;
      }

      return { height, roughness: Math.max(0.78, Math.min(0.99, roughness)) };
    }
  );

const gravelName = (size: number) =>
  `terrain-dirt-gravel-${size > 256 ? 'v5' : 'v3'}-${size}${TRODDEN ? '-trodden2' : ''}`;
/**
 * Dirt / gravel verge albedo. Quiet umber earth with embedded aggregate and
 * damp patches. District controls identified the old pale grain as albedo,
 * rather than normal relief. Keep the existing feature field and data maps;
 * reduce its contrast instead of turning every stone into a bright fleck.
 * Working if road/verge close views retain mineral variation without a pale
 * gravel carpet, with unchanged splat bounds, relief and sampler budget.
 * Authored in sRGB and tagged as such, `createColorDataTexture`
 * makes the GPU decode it, so this must NOT be pre-linearised.
 */
export const generateDirtGravel = (size: number = 256): THREE.DataTexture =>
  getTexture(gravelName(size), () => {
    const data = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;

        const earth = tileFbm(u, v, 8, 3);
        const grit = tileFbm(u + 0.66, v + 0.12, 40, 2);
        const damp = tileFbm(u + 0.23, v + 0.87, 5, 2);
        const pebble = tileVoronoi(u, v, 46);
        const stone = stoneAt(pebble);

        const mineral = size > 256 ? tileFbm(u + 0.17, v + 0.43, 128, 1) - 0.5 : 0;

        // Packed umber earth, sRGB. Raise the weak channels to avoid orange
        // saturation, without multiplying a correcting tint in the shader.
        let r = 0.34 + (earth - 0.5) * 0.09 + (grit - 0.5) * 0.035;
        let g = 0.3 + (earth - 0.5) * 0.085 + (grit - 0.5) * 0.03;
        let b = 0.255 + (earth - 0.5) * 0.07 + (grit - 0.5) * 0.025;

        // Pebbles: desaturated grey aggregate sitting in the earth.
        if (stone > 0.15) {
          const stoneTone = 0.42 + tileHash(Math.floor(u * 46), Math.floor(v * 46), 46) * 0.16;
          const blend = (stone - 0.15) * 0.3;
          r = r * (1 - blend) + stoneTone * blend;
          g = g * (1 - blend) + stoneTone * 0.97 * blend;
          b = b * (1 - blend) + stoneTone * 0.92 * blend;
        }

        // Subtle mineral facets, registered to the packed relief field.
        r += mineral * 0.045;
        g += mineral * 0.045;
        b += mineral * 0.04;

        // Damp ruts read darker and slightly cooler.
        const wet = Math.max(0, damp - 0.58) * 1.6;
        r *= 1 - wet * 0.3;
        g *= 1 - wet * 0.27;
        b *= 1 - wet * 0.18;

        if (size > 256) {
          // The high-definition tile is earth, not packed grit: a warmer loam
          // in soft lumps, lit on their crowns and dark in the hollows, with
          // moss where it holds damp and a little leaf litter. The crowns stay
          // under the old pebble tone, so no gravel carpet comes back.
          const cover = sampleEarthCover(u, v);
          const tone = 1 + (cover.tone - 0.5) * 0.14 + (cover.lump - 0.6) * 0.3;
          r *= 0.9 * tone;
          g *= 0.85 * tone;
          b *= 0.79 * tone;
          if (cover.litter > 0) {
            const k = cover.litter * 0.7;
            r += (0.4 - r) * k;
            g += (0.3 - g) * k;
            b += (0.17 - b) * k;
          }
          if (cover.moss > 0) {
            const k = cover.moss * 0.9;
            // Moss near the soil's own brightness: it changes the hue of the
            // ground, and does not stand out as a row of bright patches.
            r += (0.15 + cover.tuft * 0.13 - r) * k;
            g += (0.21 + cover.tuft * 0.14 - g) * k;
            b += (0.08 + cover.tuft * 0.06 - b) * k;
          }
        }

        data[i] = Math.round(clamp01(r) * 255);
        data[i + 1] = Math.round(clamp01(g) * 255);
        data[i + 2] = Math.round(clamp01(b) * 255);
        data[i + 3] = 255;
      }
    }

    return createColorDataTexture(data, size, size);
  });

/**
 * Spread the grass tile-break channel (macro alpha) is standardised to.
 *
 * This is NOT a free parameter. The shader applies that channel as
 * `albedo *= 1 + (macro.a - 0.5) * 0.55 * grassWeight`, and the 0.55 was
 * calibrated against the grass SURFACE height channel, which this channel
 * replaced in order to delete a whole texture tap. `generateGrassSurface(256)`
 * measures a height-channel spread of 0.1137, so matching it here is what keeps
 * the grass breakup at exactly the amplitude it was tuned at. Standardising to
 * the 0.22 the three control channels use would have made grass modulation 1.9x
 * stronger - a visible regression on tiers that were not meant to change.
 */
const MACRO_BREAK_STDDEV = 0.1137;

/** Spread of the three low-frequency control channels (dry / soil / hue). */
const MACRO_CONTROL_STDDEV = 0.22;

/**
 * Macro variation control map. Sampled at very large world scales (175 and 38
 * units), so a small map is ample and the taps stay resident in cache.
 *
 * R = dryness / lushness, G = soiling, B = hue drift, A = grass tile break.
 * Linear data, never sRGB: these are control values, not colour.
 *
 * WHY 256 AND NOT 128
 * R/G/B are sampled at 3-5 lattice cells across the map and would be happy at
 * 128. Alpha is not: it carries the grass tile-break that used to cost a second
 * texture tap, and it has to resolve features of roughly the grass tile's own
 * size. At the 175-unit far scale a 21-cell lattice is an 8.3-world-unit
 * feature, which is 12 px at 256 and only 6 px at 128 - at the aliasing floor
 * this file warns about everywhere else. The map is 256 KB; the tap it removes
 * is paid on every grass fragment of the largest surface in the frame.
 */
export const generateTerrainMacro = (size: number = 256): THREE.DataTexture =>
  getTexture(`terrain-macro-v5-${size}`, () => {
    const count = size * size;
    const channels: Float32Array[] = [
      new Float32Array(count),
      new Float32Array(count),
      new Float32Array(count),
      new Float32Array(count),
    ];

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const u = (x + 0.5) / size;
        const v = (y + 0.5) / size;
        channels[0][i] = tileFbm(u, v, 3, 3); // dryness / lushness
        channels[1][i] = tileFbm(u + 0.41, v + 0.19, 5, 3); // soiling
        channels[2][i] = tileFbm(u + 0.77, v + 0.63, 4, 2); // hue drift
        // Grass tile break. Deliberately a much finer lattice than the three
        // control channels: at the 175-unit far scale these two octaves land on
        // 8.3 and 4.2 world units, i.e. straddling the 6.5-unit grass albedo
        // tile, which is what stops the eye locking onto that tile. The whole
        // pattern only repeats every 175 units - 27 grass tiles, against the
        // 7.3 the old second-scale surface tap managed.
        channels[3][i] = tileFbm(u + 0.29, v + 0.83, 21, 2);
      }
    }

    const data = new Uint8Array(count * 4);
    // Standardise each channel to mean 0.5 / a known spread. fBm is only
    // *approximately* zero-mean, and at these deliberately tiny lattices (3-5
    // cells across the whole map) the sample mean drifts far enough that the
    // shader's `mix(dark, bright, channel)` would tint the entire 1.44M square
    // unit ground. Measuring beats assuming.
    // Defeating the 6.5-unit grass tile is this map's whole job, and the
    // shader's mix range only delivers what the data's spread asks for: at a
    // 0.16 spread `dry` mostly lives in 0.34-0.66 and the +/-22% range would
    // realise as barely +/-7%. The per-texel clamp still bounds the result, so
    // a wider spread costs nothing but a fraction of a percent of clipped tail.
    const targets = [
      MACRO_CONTROL_STDDEV,
      MACRO_CONTROL_STDDEV,
      MACRO_CONTROL_STDDEV,
      MACRO_BREAK_STDDEV,
    ];
    for (let c = 0; c < 4; c++) {
      const values = channels[c];
      let sum = 0;
      for (let i = 0; i < count; i++) sum += values[i];
      const mean = sum / count;
      let variance = 0;
      for (let i = 0; i < count; i++) {
        const d = values[i] - mean;
        variance += d * d;
      }
      const stdDev = Math.sqrt(variance / count);
      const gain = targets[c] / Math.max(stdDev, 1e-6);
      for (let i = 0; i < count; i++) {
        data[i * 4 + c] = Math.round(clamp01(0.5 + (values[i] - mean) * gain) * 255);
      }
    }

    return createLinearDataTexture(data, size, size);
  });

/**
 * The maps `TerrainGround` samples, at the sizes it samples them.
 * Low keeps its original albedo pair; Medium+ resolves the terrain-owned leaves
 * and mineral grains without extra shader taps. The startup
 * bake recipes call these same getters, so the worker lands on exactly
 * the keys the terrain asks for at mount, with no duplicate main-thread bake.
 */
export const getTerrainDirtTexture = (detail = false): THREE.DataTexture =>
  generateDirtGravel(detail ? 512 : 256);

export const getTerrainGrassTexture = (): THREE.DataTexture => generateTerrainGrass(1024);

export const getTerrainSurfaceMaps = () => ({
  grass: generateGrassSurface(512),
  tarmac: generateTarmacSurface(256),
  dirt: generateDirtSurface(512),
  // 256, not 128: the alpha channel now carries the grass tile break
  // that used to cost its own texture tap, and that channel needs the
  // resolution. See generateTerrainMacro.
  macro: generateTerrainMacro(256),
});
