/**
 * Foliage Texture Generators
 *
 * Alpha-cut leaf / needle / grass-blade atlases for card-based vegetation.
 * These are the first cut-out textures in the project: every canopy before
 * this was a solid polyhedron, which is the single loudest "prototype" signal
 * in an exterior frame.
 *
 * Three things here are load-bearing and easy to get silently wrong:
 *
 * 1. COLOUR BLEED. Transparent texels must still carry the colour of the
 *    nearest opaque texel. If they are left at 0 the GPU's mip reduction
 *    averages black into every leaf edge and the canopy grows a dark fringe
 *    as the camera pulls back.
 * 2. ALPHA COVERAGE. A sub-threshold halo supports thin edges at range, but
 *    raw reduction can also fill the gaps between leaves. Explicit mip levels
 *    preserve each cell's tested coverage while retaining the exact base
 *    silhouette. The tiny tail remains raw and needs a later visual check.
 * 3. COLOUR SPACE. Albedo goes through `createColorDataTexture` (sRGB);
 *    normal / roughness through `createLinearDataTexture`.
 */

import * as THREE from 'three';
import {
  getTexture,
  hash,
  fbmNoiseSigned,
  createColorDataTexture,
  createLinearDataTexture,
} from '../utils/textureGenerator';

export type FoliageKind = 'broadleaf' | 'needle';

/**
 * Leaf atlas size per kind, shared by `InstancedFoliage` and the startup bake
 * recipe that builds the same atlases off the main thread. A 384 px broadleaf
 * atlas keeps 192 px per authored cell, well above the feature and mip floor,
 * while avoiding 44% of the synchronous texel work and memory of the former
 * 512 px map during first-world hydration.
 */
export const FOLIAGE_ATLAS_SIZE: Readonly<Record<FoliageKind, number>> = {
  broadleaf: 384,
  needle: 256,
};

/** One cutoff for visible leaves and their wind-synchronised shadows. */
export const FOLIAGE_ALPHA_TEST = 0.4;
const LEAF_ALPHA_BYTE = Math.ceil(FOLIAGE_ALPHA_TEST * 255);
const LEAF_LINEAR = Float64Array.from({ length: 256 }, (_, byte) => {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});
const leafSrgbByte = (value: number) =>
  Math.round(255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055));

/** Filter colour in linear light and normalize coarse cutout coverage per cell.
 * Base texels, normal maps and zero alpha stay exact. Each reduction reads the
 * RAW pyramid, never a previously corrected alpha level. Working if stored
 * coarse coverage is closer to each original cell, without changing near leaves.
 * Tiny tails retain raw averages; their rendered transitions need visual review.
 */
export function createLeafMipmaps(data: Uint8Array, size: number) {
  if (!Number.isInteger(size) || size < 1 || data.length !== size * size * 4)
    throw new Error('Leaf mipmaps require a complete square RGBA buffer');
  const mips = [{ data, width: size, height: size }];
  const coverage = Array.from({ length: 4 }, (_, cell) => {
    let visible = 0,
      count = 0;
    const half = Math.floor(size / 2);
    for (let y = (cell >> 1) * half; y < ((cell >> 1) + 1) * half; y++)
      for (let x = (cell % 2) * half; x < ((cell % 2) + 1) * half; x++) {
        if (data[(y * size + x) * 4 + 3] >= LEAF_ALPHA_BYTE) visible++;
        count++;
      }
    return count ? visible / count : 0;
  });
  let raw = data,
    width = size;
  while (width > 1) {
    const nextWidth = Math.floor(width / 2);
    const next = new Uint8Array(nextWidth * nextWidth * 4);
    for (let y = 0; y < nextWidth; y++)
      for (let x = 0; x < nextWidth; x++) {
        const x0 = Math.floor((x * width) / nextWidth),
          x1 = Math.floor(((x + 1) * width) / nextWidth);
        const y0 = Math.floor((y * width) / nextWidth),
          y1 = Math.floor(((y + 1) * width) / nextWidth);
        let r = 0,
          g = 0,
          b = 0,
          alpha = 0;
        for (let yy = y0; yy < y1; yy++)
          for (let xx = x0; xx < x1; xx++) {
            const i = (yy * width + xx) * 4;
            r += LEAF_LINEAR[raw[i]];
            g += LEAF_LINEAR[raw[i + 1]];
            b += LEAF_LINEAR[raw[i + 2]];
            alpha += raw[i + 3];
          }
        const count = (x1 - x0) * (y1 - y0),
          i = (y * nextWidth + x) * 4;
        next[i] = leafSrgbByte(r / count);
        next[i + 1] = leafSrgbByte(g / count);
        next[i + 2] = leafSrgbByte(b / count);
        next[i + 3] = Math.round(alpha / count);
      }
    const correct = nextWidth >= 8 && nextWidth % 2 === 0;
    const output = correct ? next.slice() : next;
    if (correct) {
      const half = nextWidth / 2;
      for (let cell = 0; cell < 4; cell++) {
        const histogram = new Uint32Array(256),
          tail = new Uint32Array(257);
        const x0 = (cell % 2) * half,
          y0 = (cell >> 1) * half;
        for (let y = y0; y < y0 + half; y++)
          for (let x = x0; x < x0 + half; x++) histogram[next[(y * nextWidth + x) * 4 + 3]]++;
        for (let a = 255; a >= 0; a--) tail[a] = tail[a + 1] + histogram[a];
        const target = coverage[cell] * half * half;
        let factor = 1,
          error = Math.abs(tail[LEAF_ALPHA_BYTE] - target);
        const consider = (candidate: number) => {
          if (candidate < 0.6 || candidate > 1.6) return;
          const cutoff = Math.ceil((LEAF_ALPHA_BYTE - 0.5) / candidate);
          const candidateError = Math.abs(tail[cutoff] - target);
          if (
            candidateError < error ||
            (candidateError === error && Math.abs(candidate - 1) < Math.abs(factor - 1))
          ) {
            factor = candidate;
            error = candidateError;
          }
        };
        consider(0.6);
        consider(1.6);
        for (let a = 1; a < 256; a++)
          if (histogram[a]) {
            const crossing = (LEAF_ALPHA_BYTE - 0.5) / a;
            consider(crossing + 1e-8);
            consider(crossing - 1e-8);
          }
        for (let y = y0; y < y0 + half; y++)
          for (let x = x0; x < x0 + half; x++) {
            const i = (y * nextWidth + x) * 4 + 3;
            output[i] = Math.min(255, Math.round(next[i] * factor));
          }
      }
    }
    mips.push({ data: output, width: nextWidth, height: nextWidth });
    raw = next;
    width = nextWidth;
  }
  return mips;
}

// A modest density lift keeps crowns coherent while retaining leaf-scale holes.
// Working if albedo/normal alignment and mip coverage hold at the existing size.
const LEAF_POPULATION: Record<FoliageKind, number> = { broadleaf: 520, needle: 120 };

/** One rasterised leaf blob, shared by the albedo and the height pass so the
 *  normal map lines up with the cut-out exactly. */
interface Leaflet {
  /** Centre in cell-normalised space [0,1]. */
  cx: number;
  cy: number;
  /** Semi-axes in cell-normalised space. */
  rx: number;
  ry: number;
  cos: number;
  sin: number;
  r: number;
  g: number;
  b: number;
  /** Relief amplitude for the height pass. */
  amp: number;
}

const PALETTES: Record<FoliageKind, { dark: number[]; light: number[]; autumn: number[] }> = {
  // Leaf green, not olive-grey. The D-124 olive (#485b2b-#6d7d3b, g/r 1.2
  // in sRGB) measured g/r 1.07-1.17 on lit crowns at noon once sky fill and
  // sheen were added: grey, "frosted". A lit leaf is about sRGB (63, 89, 48),
  // g/r 1.4; these sit there with blue low, so lighting cannot push them grey.
  broadleaf: {
    dark: [0.247, 0.361, 0.125], // #3f5c20
    light: [0.384, 0.502, 0.18], // #62802e
    autumn: [0.48, 0.47, 0.17],
  },
  needle: {
    // Darker than broadleaf and a little bluer, never grey: the #2f4230
    // pair carried blue equal to red (b/r 1.0) and read pale grey-green.
    dark: [0.157, 0.259, 0.118], // #28421e
    light: [0.235, 0.361, 0.157], // #3c5c28
    autumn: [0.35, 0.4, 0.22],
  },
};

/** Deterministic 0..1 stream. `hash` is the project's shared sin-based hash. */
const rnd = (seed: number, i: number): number => hash(seed * 1.618 + i * 0.7321, seed * 0.3141 + i);

/**
 * Build the leaflets for one atlas cell. Called by both the albedo and the
 * normal generator with the same seed, so the relief matches the cut-out.
 */
const buildLeaflets = (kind: FoliageKind, cell: number, count: number): Leaflet[] => {
  const palette = PALETTES[kind];
  const out: Leaflet[] = [];
  const seed = 13.7 + cell * 41.3;

  for (let i = 0; i < count; i++) {
    // Distribute over a disc, biased outward so the silhouette stays ragged.
    const ang = rnd(seed, i * 7) * Math.PI * 2;
    const rad = Math.pow(rnd(seed, i * 7 + 1), 0.62) * 0.44;
    const cx = 0.5 + Math.cos(ang) * rad;
    const cy = 0.5 + Math.sin(ang) * rad;

    let rx: number;
    let ry: number;
    let rot: number;
    if (kind === 'needle') {
      // Long thin needles fanning away from the cluster centre.
      rx = 0.085 + rnd(seed, i * 7 + 2) * 0.075;
      ry = 0.008 + rnd(seed, i * 7 + 3) * 0.007;
      rot = ang + (rnd(seed, i * 7 + 4) - 0.5) * 0.7;
    } else {
      // At 192 px per atlas cell these leaflets span 7-13 px, retaining a
      // readable blade while avoiding metre-wide leaves on the park crowns.
      rx = 0.018 + rnd(seed, i * 7 + 2) * 0.017;
      ry = rx * (0.42 + rnd(seed, i * 7 + 3) * 0.34);
      rot = rnd(seed, i * 7 + 4) * Math.PI;
    }

    // Colour: dark->light ramp, with a few yellowed leaves. One in eight at a
    // bright straw read as a posterised yellow speckle over every crown; one in
    // twenty-five, at a muted olive-gold, reads as a summer crown's odd old leaf.
    const t = rnd(seed, i * 7 + 5);
    const autumn = rnd(seed, i * 7 + 6) > 0.96;
    const target = autumn ? palette.autumn : palette.light;
    let r = palette.dark[0] + (target[0] - palette.dark[0]) * t;
    let g = palette.dark[1] + (target[1] - palette.dark[1]) * t;
    let b = palette.dark[2] + (target[2] - palette.dark[2]) * t;

    // Fake self-occlusion: leaflets near the cluster centre sit under the
    // canopy shell and read darker. This is what stops a card cage from
    // looking like flat wallpaper once it is lit.
    const occl = 1 - 0.38 * (1 - Math.min(1, rad / 0.44));
    r *= occl;
    g *= occl;
    b *= occl;

    out.push({
      cx,
      cy,
      rx,
      ry,
      cos: Math.cos(rot),
      sin: Math.sin(rot),
      r,
      g,
      b,
      // Smaller leaves carry proportionally shallower veins. Otherwise the
      // unchanged height would triple their gradient when their width shrinks.
      amp: (0.55 + rnd(seed, i * 7 + 4) * 0.45) * (kind === 'broadleaf' ? (rx / 0.08) * 0.125 : 1),
    });
  }
  return out;
};

/**
 * Tileable fbm lookup table.
 *
 * These generators run SYNCHRONOUSLY at module import, so their cost lands
 * straight on time-to-first-frame. Evaluating `fbmNoiseSigned` per texel means
 * eight `Math.sin` calls each; over a 512x512 atlas that alone was measured at
 * ~90 ms. A 64x64 tile is 4096 evaluations total and, repeated once across a
 * 256 px atlas cell, still lands features at roughly 12-16 px - comfortably
 * above the ~4-6 px floor below which detail aliases and averages flat one mip
 * down.
 */
const GRAIN_LUT_SIZE = 64;

const buildGrainLut = (frequency: number, octaves: number, offset: number): Float32Array => {
  const lut = new Float32Array(GRAIN_LUT_SIZE * GRAIN_LUT_SIZE);
  for (let y = 0; y < GRAIN_LUT_SIZE; y++) {
    for (let x = 0; x < GRAIN_LUT_SIZE; x++) {
      lut[y * GRAIN_LUT_SIZE + x] = fbmNoiseSigned(
        offset + (x / GRAIN_LUT_SIZE) * frequency,
        offset + (y / GRAIN_LUT_SIZE) * frequency,
        octaves
      );
    }
  }
  return lut;
};

/** Nearest sample with wrap. `u`/`v` are in tile repeats, not texels. */
const sampleGrain = (lut: Float32Array, u: number, v: number): number => {
  const x = ((Math.floor(u * GRAIN_LUT_SIZE) % GRAIN_LUT_SIZE) + GRAIN_LUT_SIZE) % GRAIN_LUT_SIZE;
  const y = ((Math.floor(v * GRAIN_LUT_SIZE) % GRAIN_LUT_SIZE) + GRAIN_LUT_SIZE) % GRAIN_LUT_SIZE;
  return lut[y * GRAIN_LUT_SIZE + x];
};

let _leafGrainLut: Float32Array | null = null;
const leafGrainLut = (): Float32Array => (_leafGrainLut ??= buildGrainLut(9, 2, 3.1));

let _waxLut: Float32Array | null = null;
const waxLut = (): Float32Array => (_waxLut ??= buildGrainLut(6, 3, 11.7));

let _microLut: Float32Array | null = null;
const microLut = (): Float32Array => (_microLut ??= buildGrainLut(14, 2, 27.3));

/** Inside-ness of an ellipse at (px,py) in cell-normalised space; <=1 is inside. */
const ellipseDist = (leaf: Leaflet, px: number, py: number): number => {
  const dx = px - leaf.cx;
  const dy = py - leaf.cy;
  const u = (dx * leaf.cos + dy * leaf.sin) / leaf.rx;
  const v = (-dx * leaf.sin + dy * leaf.cos) / leaf.ry;
  return Math.sqrt(u * u + v * v);
};

/**
 * Push opaque colour outward into transparent texels so mip reduction never
 * averages an unwritten (black) texel into a leaf edge.
 */
const bleedColor = (data: Uint8Array, size: number, passes: number): Uint8Array => {
  const filled = new Uint8Array(size * size);
  for (let p = 0; p < size * size; p++) filled[p] = data[p * 4 + 3] > 0 ? 1 : 0;

  for (let pass = 0; pass < passes; pass++) {
    const next = filled.slice();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = y * size + x;
        if (filled[p]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? -1 : k === 1 ? 1 : 0);
          const ny = y + (k === 2 ? -1 : k === 3 ? 1 : 0);
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const q = ny * size + nx;
          if (!filled[q]) continue;
          r += data[q * 4];
          g += data[q * 4 + 1];
          b += data[q * 4 + 2];
          n++;
        }
        if (n === 0) continue;
        data[p * 4] = Math.round(r / n);
        data[p * 4 + 1] = Math.round(g / n);
        data[p * 4 + 2] = Math.round(b / n);
        next[p] = 1;
      }
    }
    filled.set(next);
  }
  return filled;
};

/**
 * Flood the still-unwritten texels of each atlas cell with that cell's mean
 * leaf colour.
 *
 * Local bleed only reaches a few pixels. Everything beyond that is still
 * (0,0,0), and GPU mip reduction averages RGB WITHOUT weighting by alpha - so
 * a canopy whose atlas is 90% black-but-transparent turns into a dark smudge
 * three mips down. Filling the background with the cell average makes the
 * limit colour of the mip chain the canopy's own colour.
 */
const fillCellBackground = (
  data: Uint8Array,
  size: number,
  filled: Uint8Array,
  cellsPerSide: number
): void => {
  const cell = Math.floor(size / cellsPerSide);
  for (let cy = 0; cy < cellsPerSide; cy++) {
    for (let cx = 0; cx < cellsPerSide; cx++) {
      const ox = cx * cell;
      const oy = cy * cell;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = oy; y < oy + cell; y++) {
        for (let x = ox; x < ox + cell; x++) {
          const p = y * size + x;
          if (data[p * 4 + 3] <= 200) continue;
          r += data[p * 4];
          g += data[p * 4 + 1];
          b += data[p * 4 + 2];
          n++;
        }
      }
      if (n === 0) continue;
      const mr = Math.round(r / n);
      const mg = Math.round(g / n);
      const mb = Math.round(b / n);
      for (let y = oy; y < oy + cell; y++) {
        for (let x = ox; x < ox + cell; x++) {
          const p = y * size + x;
          if (filled[p]) continue;
          data[p * 4] = mr;
          data[p * 4 + 1] = mg;
          data[p * 4 + 2] = mb;
        }
      }
    }
  }
};

/**
 * Write a sub-threshold alpha halo around every cut edge.
 *
 * The halo peaks at `mean3x3 * 0.6`, so an edge texel with four opaque
 * neighbours lands near 0.27 - below the 0.40 `alphaTest`, i.e. invisible at
 * mip 0 - while raising what the mip chain averages. Without it a 512px leaf
 * atlas has visibly thinned canopies by mip 3.
 */
const dilateAlpha = (data: Uint8Array, size: number, factor: number): void => {
  const src = new Uint8Array(size * size);
  for (let p = 0; p < size * size; p++) src[p] = data[p * 4 + 3];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = y * size + x;
      if (src[p] > 200) continue;
      let sum = 0;
      let n = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          sum += src[ny * size + nx];
          n++;
        }
      }
      if (n === 0) continue;
      const halo = Math.round((sum / n) * factor);
      if (halo > src[p]) data[p * 4 + 3] = halo;
    }
  }
};

/**
 * RGBA 2x2 atlas of four leaf clusters. Cell i is addressed by baked UVs on
 * the canopy cards, so one material covers four visually distinct cards.
 */
export const generateLeafAtlas = (
  size: number = 512,
  kind: FoliageKind = 'broadleaf'
): THREE.DataTexture => {
  return getTexture(`foliage-leaf-v4-${size}-${kind}`, () => {
    const data = new Uint8Array(size * size * 4);
    const cell = size >> 1;
    const count = LEAF_POPULATION[kind];
    // Margin keeps bilinear taps from pulling a neighbouring cell across the
    // seam; the bleed pass fills it with the adjacent leaf colour.
    const margin = Math.max(3, Math.round(size * 0.012));

    const grainLut = leafGrainLut();

    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * cell;
      const oy = (c >> 1) * cell;
      const leaflets = buildLeaflets(kind, c, count);

      for (const leaf of leaflets) {
        const reach = Math.max(leaf.rx, leaf.ry) + 0.004;
        const x0 = Math.max(margin, Math.floor((leaf.cx - reach) * cell));
        const x1 = Math.min(cell - margin - 1, Math.ceil((leaf.cx + reach) * cell));
        const y0 = Math.max(margin, Math.floor((leaf.cy - reach) * cell));
        const y1 = Math.min(cell - margin - 1, Math.ceil((leaf.cy + reach) * cell));

        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = (x + 0.5) / cell;
            const py = (y + 0.5) / cell;
            const d = ellipseDist(leaf, px, py);
            if (d > 1) continue;
            const i = ((oy + y) * size + (ox + x)) * 4;
            // Slight darkening toward the leaflet rim gives each leaf a shape
            // of its own instead of a flat colour chip.
            const shade = 0.82 + 0.18 * (1 - d * d);
            const grain = sampleGrain(grainLut, px, py) * 0.06;
            data[i] = Math.round(Math.max(0, Math.min(1, leaf.r * shade + grain)) * 255);
            data[i + 1] = Math.round(Math.max(0, Math.min(1, leaf.g * shade + grain)) * 255);
            data[i + 2] = Math.round(Math.max(0, Math.min(1, leaf.b * shade + grain * 0.7)) * 255);
            data[i + 3] = 255;
          }
        }
      }
    }

    fillCellBackground(data, size, bleedColor(data, size, 4), 2);
    dilateAlpha(data, size, 0.6);

    const texture = createColorDataTexture(data, size, size);
    texture.mipmaps = createLeafMipmaps(data, size);
    texture.generateMipmaps = false;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  });
};

/**
 * Matching tangent-space normal map. Built from a height field (per-leaflet
 * dome plus a central vein ridge) differenced with a Sobel kernel, so the
 * perturbation is signed and X/Y are decorrelated by construction - an
 * unsigned noise offset biases every texel the same way and cancels the
 * relief.
 */
export const generateLeafNormal = (
  size: number = 512,
  kind: FoliageKind = 'broadleaf'
): THREE.DataTexture => {
  return getTexture(`foliage-leaf-normal-v3-${size}-${kind}`, () => {
    const height = new Float32Array(size * size);
    const cell = size >> 1;
    const count = LEAF_POPULATION[kind];
    const margin = Math.max(3, Math.round(size * 0.012));

    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * cell;
      const oy = (c >> 1) * cell;
      const leaflets = buildLeaflets(kind, c, count);

      for (const leaf of leaflets) {
        const reach = Math.max(leaf.rx, leaf.ry) + 0.004;
        const x0 = Math.max(margin, Math.floor((leaf.cx - reach) * cell));
        const x1 = Math.min(cell - margin - 1, Math.ceil((leaf.cx + reach) * cell));
        const y0 = Math.max(margin, Math.floor((leaf.cy - reach) * cell));
        const y1 = Math.min(cell - margin - 1, Math.ceil((leaf.cy + reach) * cell));

        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = (x + 0.5) / cell;
            const py = (y + 0.5) / cell;
            const d = ellipseDist(leaf, px, py);
            if (d > 1) continue;
            const dx = px - leaf.cx;
            const dy = py - leaf.cy;
            // Distance across the leaf, perpendicular to its long axis: the
            // vein runs down the middle and the blade falls away either side.
            const across = Math.abs((-dx * leaf.sin + dy * leaf.cos) / leaf.ry);
            const dome = (1 - d * d) * leaf.amp;
            const vein = Math.exp(-across * across * 9) * 0.35 * leaf.amp;
            height[(oy + y) * size + (ox + x)] = Math.max(
              height[(oy + y) * size + (ox + x)],
              dome + vein
            );
          }
        }
      }
    }

    const data = new Uint8Array(size * size * 4);
    // Strength is in height-units per texel; scaled by size so a 256 and a
    // 512 atlas produce the same apparent relief.
    const strength = size / 96;
    // Row offsets hoisted and indices clamped once per row instead of nine
    // Math.min/Math.max pairs per texel - this loop runs at import time and the
    // closure version measured ~300 ms on a 512 atlas.
    for (let y = 0; y < size; y++) {
      const rowUp = (y > 0 ? y - 1 : 0) * size;
      const rowMid = y * size;
      const rowDown = (y < size - 1 ? y + 1 : size - 1) * size;
      for (let x = 0; x < size; x++) {
        const xl = x > 0 ? x - 1 : 0;
        const xr = x < size - 1 ? x + 1 : size - 1;
        const tl = height[rowUp + xl];
        const tc = height[rowUp + x];
        const tr = height[rowUp + xr];
        const ml = height[rowMid + xl];
        const mr = height[rowMid + xr];
        const bl = height[rowDown + xl];
        const bc = height[rowDown + x];
        const br = height[rowDown + xr];

        const gx = tl + 2 * ml + bl - (tr + 2 * mr + br);
        const gy = tl + 2 * tc + tr - (bl + 2 * bc + br);
        let nx = gx * strength;
        let ny = gy * strength;
        const nz = 1;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx /= len;
        ny /= len;
        const i = (y * size + x) * 4;
        data[i] = Math.round((nx * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((nz / len) * 0.5 * 255 + 127.5);
        data[i + 3] = 255;
      }
    }

    const texture = createLinearDataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  });
};

/**
 * Leaf roughness. Written to R, G and B: three samples `roughnessMap.g`, and
 * an R-only map multiplies roughness by zero.
 */
export const generateLeafRoughness = (size: number = 256): THREE.DataTexture => {
  return getTexture(`foliage-leaf-roughness-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    const wax = waxLut();
    const micro = microLut();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;
        // Waxy patches on an otherwise matte leaf. Both periods stay well
        // above 4px at generated size so they survive one mip drop.
        const waxV = sampleGrain(wax, nx * 2, ny * 2);
        const microV = sampleGrain(micro, nx * 5, ny * 5) * 0.08;
        const value = Math.max(0.8, Math.min(0.98, 0.88 + waxV * 0.08 + microV * 0.5));
        const v = Math.round(value * 255);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    return createLinearDataTexture(data, size, size);
  });
};

/**
 * RGBA 2x2 atlas of grass tufts for ground clutter. Blades root at the bottom
 * edge of each cell (v=0) and taper upward, so a card can be planted flush
 * with the ground with no visible cut at the base.
 */
export const generateGrassBladeAtlas = (size: number = 256): THREE.DataTexture => {
  return getTexture(`foliage-grass-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    const cell = size >> 1;
    const margin = 2;

    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * cell;
      const oy = (c >> 1) * cell;
      const seed = 71.3 + c * 29.1;
      const blades = 7 + Math.floor(rnd(seed, 0) * 4);

      for (let bi = 0; bi < blades; bi++) {
        const rootX = 0.12 + rnd(seed, bi * 5 + 1) * 0.76;
        const lean = (rnd(seed, bi * 5 + 2) - 0.5) * 0.62;
        const tall = 0.55 + rnd(seed, bi * 5 + 3) * 0.42;
        const width = 0.022 + rnd(seed, bi * 5 + 4) * 0.02;
        const dry = rnd(seed, bi * 5 + 5) > 0.78;
        const baseR = dry ? 0.42 : 0.16;
        const baseG = dry ? 0.36 : 0.31;
        const baseB = dry ? 0.16 : 0.11;
        const tipR = dry ? 0.62 : 0.4;
        const tipG = dry ? 0.55 : 0.58;
        const tipB = dry ? 0.26 : 0.2;

        const steps = cell;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          if (t > tall) break;
          const tn = t / tall;
          // Blade bends away from vertical as it rises, and narrows to a point.
          const bx = rootX + lean * tn * tn;
          const halfW = width * (1 - tn * 0.85);
          // DataTexture row 0 is v=0 (three does not flip DataTexture rows), so
          // t maps straight onto the row index and the blade roots on the
          // cell's v=0 edge - which is where the card's y=0 sits.
          const yPix = Math.round(t * (cell - 1));
          const x0 = Math.max(margin, Math.floor((bx - halfW) * cell));
          const x1 = Math.min(cell - margin - 1, Math.ceil((bx + halfW) * cell));
          for (let x = x0; x <= x1; x++) {
            const i = ((oy + yPix) * size + (ox + x)) * 4;
            const shade = 0.72 + 0.28 * tn;
            data[i] = Math.round(Math.min(1, (baseR + (tipR - baseR) * tn) * shade) * 255);
            data[i + 1] = Math.round(Math.min(1, (baseG + (tipG - baseG) * tn) * shade) * 255);
            data[i + 2] = Math.round(Math.min(1, (baseB + (tipB - baseB) * tn) * shade) * 255);
            data[i + 3] = 255;
          }
        }
      }
    }

    fillCellBackground(data, size, bleedColor(data, size, 3), 2);
    dilateAlpha(data, size, 0.6);

    const texture = createColorDataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  });
};

/** Cells of `generateMeadowAtlas`, in its 2x2 order. */
export const MEADOW_CELLS = { longGrass: 0, wildflowers: 1, reeds: 2, fern: 3 } as const;
/** Texels at 512 left round each plant inside its meadow-atlas cell. */
export const MEADOW_CELL_PAD = 4;

/**
 * RGBA 2x2 atlas for the ground cover (GroundCover.tsx): long grass with seed
 * heads, a wildflower sward, reeds and rushes with bulrush heads, and a fern.
 * Every plant roots on its cell's v=0 edge, as the grass atlas does, so a card
 * stands flush in the turf. Colours are authored sRGB albedo: the grass sits
 * just above the turf's own #4b5d35-#62753f, so a drift reads as the same
 * sward grown long rather than a second green laid on it.
 */
export const generateMeadowAtlas = (size: number = 512, fine = false): THREE.DataTexture => {
  // `fine` (finFields, at 1024): three times the blades at a third of the width, dead
  // thatch at their feet, and flowers with petals, no larger than flowers are.
  return getTexture(`foliage-meadow-${size}${fine ? '-fine' : ''}`, () => {
    const data = new Uint8Array(size * size * 4);
    const cell = size >> 1;
    // Each plant is painted inside its cell less `MEADOW_CELL_PAD` on every
    // side (scaled to the size), so far mips average a cell with its own
    // background rather than its neighbour; the clump's UVs inset to match.
    const pad = Math.round((MEADOW_CELL_PAD * size) / 512);
    const inner = cell - 2 * pad;
    // No stroke narrower than 3 px at 512: thinner aliases at the base level
    // and is gone one mip down.
    const minRadius = ((fine ? 0.62 : 1.5) * size) / 512;
    const hex = (value: number): [number, number, number] => [
      ((value >> 16) & 255) / 255,
      ((value >> 8) & 255) / 255,
      (value & 255) / 255,
    ];
    // One disc of paint at cell-relative (u, v), radius in cell units.
    const dab = (c: number, u: number, v: number, r: number, rgb: readonly number[]) => {
      const ox = (c % 2) * cell;
      const oy = (c >> 1) * cell;
      const pr = Math.max(minRadius, r * inner);
      const cx = pad + u * inner;
      const cy = pad + v * inner;
      for (let y = Math.floor(cy - pr); y <= Math.ceil(cy + pr); y++)
        for (let x = Math.floor(cx - pr); x <= Math.ceil(cx + pr); x++) {
          if (x < pad || x > cell - pad - 1 || y < pad || y > cell - pad - 1) continue;
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > pr * pr) continue;
          const i = ((oy + y) * size + ox + x) * 4;
          data[i] = Math.round(Math.min(1, rgb[0]) * 255);
          data[i + 1] = Math.round(Math.min(1, rgb[1]) * 255);
          data[i + 2] = Math.round(Math.min(1, rgb[2]) * 255);
          data[i + 3] = 255;
        }
    };
    // A tapering stroke along a quadratic bend, coloured base -> tip.
    const blade = (
      c: number,
      rootU: number,
      lean: number,
      tall: number,
      width: number,
      base: readonly number[],
      tip: readonly number[],
      taper = 0.85,
      from = 0,
      dark = 0.74
    ): [number, number] => {
      const steps = Math.ceil(tall * cell * 1.2);
      let u = rootU;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        u = rootU + lean * t * t;
        const shade = dark + (1 - dark) * t;
        dab(
          c,
          u,
          from + t * (tall - from),
          width * (1 - t * taper),
          base.map((b, k) => (b + (tip[k] - b) * t) * shade)
        );
      }
      return [u, tall];
    };
    const GREEN_BASE = hex(0x3a4a26);
    const GREEN_TIP = hex(0x7a8c4a);
    const FINE_BASE = hex(0x4c5f30);
    const STRAW_BASE = hex(0x6a6034);
    const STRAW_TIP = hex(0xb8a868);
    /**
     * A sward of fine blades over last year's thatch: many short, few tall, none even.
     * They root at every depth of the tuft, a little up the card, and are no darker there
     * than the turf: on one line, dark, they drew the card's own edge along the ground.
     */
    const sward = (c: number, seed: number, blades: number, tallest: number) => {
      for (let b = 0; b < 46; b++)
        blade(
          c,
          0.04 + rnd(seed, 900 + b * 4) * 0.92,
          (rnd(seed, 901 + b * 4) - 0.5) * 0.24,
          0.05 + rnd(seed, 902 + b * 4) ** 2 * 0.2,
          0.004,
          hex(0x68613a),
          rnd(seed, 903 + b * 4) > 0.5 ? hex(0x7a6e44) : hex(0x5f6236),
          0.85,
          0.02 + 0.13 * rnd(seed, 2000 + b),
          0.9
        );
      for (let b = 0; b < blades; b++) {
        const own = rnd(seed, 1200 + b * 6);
        const dry = own > 0.86;
        // Thick in the middle of the card and thin at its sides, so clumps run together.
        const at = rnd(seed, 1201 + b * 6) + rnd(seed, 1202 + b * 6) + rnd(seed, 1203 + b * 6);
        blade(
          c,
          0.06 + (at / 3) * 0.88,
          (rnd(seed, 1204 + b * 6) - 0.5) * 0.62,
          tallest * (0.3 + 0.7 * rnd(seed, 1205 + b * 6) ** 0.8),
          0.0045 + own * 0.0035,
          dry ? STRAW_BASE : FINE_BASE,
          dry ? STRAW_TIP : GREEN_TIP.map((v) => v * (0.88 + 0.24 * rnd(seed, 1500 + b))),
          0.8,
          0.16 * rnd(seed, 2200 + b) ** 1.4,
          0.92
        );
      }
    };
    if (fine) {
      sward(0, 211.7, 120, 0.94);
      for (let h = 0; h < 13; h++) {
        const [u, v] = blade(
          0,
          0.12 + rnd(211.7, 300 + h) * 0.76,
          (rnd(211.7, 320 + h) - 0.5) * 0.36,
          0.7 + rnd(211.7, 340 + h) * 0.26,
          0.002,
          STRAW_BASE,
          STRAW_TIP,
          0.2
        );
        for (let k = 0; k < 9; k++)
          dab(0, u + (k % 2 ? 0.0045 : -0.0045), v - k * 0.009, 0.0045, hex(0xb3a26c));
      }
      sward(1, 377.1, 95, 0.74);
      const petals = [
        0xd6d3c6, 0xd6d3c6, 0xd4b02a, 0xd4b02a, 0xd4b02a, 0x8c4f92, 0xc66587, 0x6780b8,
      ];
      const eyes = [0xc79c26, 0xc79c26, 0xc0951c, 0xc0951c, 0xc0951c, 0x6a3f72, 0xa94f70, 0x46608f];
      for (let f = 0; f < 24; f++) {
        const kind = Math.floor(rnd(377.1, 500 + f) * petals.length);
        const [u, v] = blade(
          1,
          0.08 + rnd(377.1, 520 + f) * 0.84,
          (rnd(377.1, 540 + f) - 0.5) * 0.3,
          0.4 + rnd(377.1, 560 + f) * 0.5,
          0.002,
          hex(0x40552a),
          hex(0x5d7436),
          0.1
        );
        // Seen a little from above: an oval of petals round the eye.
        const r = (kind > 1 && kind < 5 ? 0.0135 : 0.018) * (0.8 + 0.4 * rnd(377.1, 580 + f));
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * Math.PI * 2 + f;
          dab(
            1,
            u + Math.cos(a) * r,
            v + Math.sin(a) * r * 0.62,
            r * 0.42,
            hex(petals[kind]).map((c) => c * (0.86 + 0.14 * Math.sin(a) + 0.06 * (k % 2)))
          );
        }
        dab(1, u, v + r * 0.08, r * 0.42, hex(eyes[kind]));
      }
    }

    // ART finFields: the two blocks below go when finFields is on for good.
    // 0: long grass, a third of it gone to seed.
    if (!fine) {
      const seed = 211.7;
      for (let b = 0; b < 34; b++) {
        const dry = rnd(seed, b * 7) > 0.85;
        blade(
          0,
          0.08 + rnd(seed, b * 7 + 1) * 0.84,
          (rnd(seed, b * 7 + 2) - 0.5) * 0.5,
          0.5 + rnd(seed, b * 7 + 3) * 0.46,
          0.011 + rnd(seed, b * 7 + 4) * 0.01,
          dry ? STRAW_BASE : GREEN_BASE,
          dry ? STRAW_TIP : GREEN_TIP
        );
      }
      for (let h = 0; h < 7; h++) {
        const [u, v] = blade(
          0,
          0.12 + rnd(seed, 300 + h) * 0.76,
          (rnd(seed, 320 + h) - 0.5) * 0.3,
          0.78 + rnd(seed, 340 + h) * 0.18,
          0.004,
          STRAW_BASE,
          STRAW_TIP,
          0.2
        );
        for (let k = 0; k < 6; k++)
          dab(0, u + (k % 2 ? 0.006 : -0.006), v - k * 0.012, 0.009, hex(0xc2b077));
      }
    }

    // 1: a wildflower sward: ox-eye daisy, buttercup, knapweed, red campion, cornflower.
    if (!fine) {
      const seed = 377.1;
      for (let b = 0; b < 22; b++)
        blade(
          1,
          0.08 + rnd(seed, b * 5) * 0.84,
          (rnd(seed, b * 5 + 1) - 0.5) * 0.45,
          0.32 + rnd(seed, b * 5 + 2) * 0.4,
          0.011 + rnd(seed, b * 5 + 3) * 0.008,
          GREEN_BASE,
          GREEN_TIP
        );
      // Every channel at or under #d6, the albedo ceiling: the #f2efe2 daisy and
      // #e8c22c buttercup glowed pale over dark turf at 22:00 (`forecourt`).
      const flowers: [number, number][] = [
        [0xd6d3c6, 0xd0a828], // ox-eye daisy, gold eye
        [0xd6d3c6, 0xd0a828],
        [0xd4b02a, 0xc99d1c], // buttercup
        [0xd4b02a, 0xc99d1c],
        [0x8c4f92, 0x6e3a76], // knapweed
        [0xd2668a, 0xb44c70], // red campion
        [0x5a7cc8, 0x3f5ea8], // cornflower
      ];
      for (let f = 0; f < 15; f++) {
        const [petal, eye] = flowers[Math.floor(rnd(seed, 500 + f) * flowers.length)];
        const [u, v] = blade(
          1,
          0.1 + rnd(seed, 520 + f) * 0.8,
          (rnd(seed, 540 + f) - 0.5) * 0.25,
          0.42 + rnd(seed, 560 + f) * 0.48,
          0.0045,
          hex(0x40552a),
          hex(0x5d7436),
          0.1
        );
        const r = 0.02 + rnd(seed, 580 + f) * 0.014;
        dab(1, u, v, r, hex(petal));
        dab(1, u, v, r * 0.42, hex(eye));
      }
    }

    // 2: reeds and rushes, near vertical, with a few bulrush heads.
    {
      const seed = 613.3;
      for (let b = 0; b < 24; b++)
        blade(
          2,
          0.1 + rnd(seed, b * 5) * 0.8,
          (rnd(seed, b * 5 + 1) - 0.5) * 0.22,
          0.62 + rnd(seed, b * 5 + 2) * 0.36,
          0.012 + rnd(seed, b * 5 + 3) * 0.008,
          hex(0x34482a),
          rnd(seed, b * 5 + 4) > 0.8 ? hex(0xa49a5c) : hex(0x6f8a48),
          0.9
        );
      for (let h = 0; h < 4; h++) {
        const [u, v] = blade(
          2,
          0.2 + rnd(seed, 400 + h) * 0.6,
          (rnd(seed, 420 + h) - 0.5) * 0.08,
          0.82 + rnd(seed, 440 + h) * 0.14,
          0.005,
          hex(0x4a5a30),
          hex(0x5a6a38),
          0
        );
        for (let k = 0; k < 9; k++) dab(2, u, v - 0.04 - k * 0.009, 0.014, hex(0x5b3a22));
      }
    }

    // 3: a fern, fronds arching out of one crown, pinnae shortening to the tip.
    {
      const seed = 811.9;
      const fronds = 7;
      for (let f = 0; f < fronds; f++) {
        const side = (f / (fronds - 1)) * 2 - 1;
        const reach = 0.32 + rnd(seed, f) * 0.08;
        const rise = 0.55 + rnd(seed, f + 20) * 0.35 - Math.abs(side) * 0.25;
        const steps = 60;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          // Rachis: out along `side`, up, then drooping at the tip.
          const u = 0.5 + side * reach * t;
          const v = rise * (2 * t - 1.35 * t * t) + 0.02;
          const green = hex(0x3b6228).map((c, k) => c + (hex(0x6e9a40)[k] - c) * t);
          dab(3, u, v, 0.006, green);
          if (s % 3 !== 0 || t < 0.08) continue;
          const pinna = 0.075 * (1 - t) + 0.012;
          for (const dir of [-1, 1])
            for (let p = 1; p <= 5; p++) {
              const q = (p / 5) * pinna;
              dab(
                3,
                u - dir * q * 0.35 * Math.sign(side || 1),
                v + dir * q,
                0.008 * (1 - p / 7),
                green
              );
            }
        }
      }
    }

    fillCellBackground(data, size, bleedColor(data, size, 3), 2);
    dilateAlpha(data, size, 0.6);

    const texture = createColorDataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  });
};

/**
 * Soft radial mulch/dirt decal used to ground trunks and wall bases. Alpha
 * fades to zero at the rim so the ring never shows an edge against the
 * terrain, and the RGB is a muted soil brown with noise breakup.
 */
export const generateMulchDecal = (size: number = 128): THREE.DataTexture => {
  return getTexture(`foliage-mulch-${size}`, () => {
    const data = new Uint8Array(size * size * 4);
    const wobbleLut = waxLut();
    const grainLut = microLut();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const nx = (x + 0.5) / size - 0.5;
        const ny = (y + 0.5) / size - 0.5;
        const d = Math.sqrt(nx * nx + ny * ny) * 2; // 0 centre, 1 at rim
        const wobble = sampleGrain(wobbleLut, nx + 0.5, ny + 0.5) * 0.22;
        const edge = Math.max(0, Math.min(1, 1 - (d + wobble)));
        const alpha = edge * edge * 0.82;
        const grain = sampleGrain(grainLut, nx * 4, ny * 4) * 0.09;
        data[i] = Math.round(Math.max(0, Math.min(1, 0.24 + grain)) * 255);
        data[i + 1] = Math.round(Math.max(0, Math.min(1, 0.18 + grain * 0.9)) * 255);
        data[i + 2] = Math.round(Math.max(0, Math.min(1, 0.12 + grain * 0.7)) * 255);
        data[i + 3] = Math.round(alpha * 255);
      }
    }
    const texture = createColorDataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 8;
    return texture;
  });
};
