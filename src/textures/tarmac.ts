/**
 * Procedural Tarmac/Asphalt Texture Generator
 *
 * Creates realistic asphalt textures for roads and parking areas.
 * Features aggregate particles, crack patterns, and oil stains.
 */
import * as THREE from 'three';
import {
  getTexture,
  createColorDataTexture,
  createLinearDataTexture,
  fbmNoise,
  fbmNoiseSigned,
  hash,
  voronoi,
  blendTileEdges,
} from '../utils/textureGenerator';
import { artOn } from '../runtime/artSwitches';

/**
 * The base the truck yard's aggregate was tuned on: the map the yard and the
 * terrain's hardstanding channel multiply up to concrete (`yardTarmacColor`).
 * Passed explicitly, it reproduces that map byte for byte.
 */
export const TARMAC_YARD_BASE: [number, number, number] = [0.4, 0.41, 0.43];
/** The options that reproduce the yard map: its base and its aggregate tones. */
export const TARMAC_YARD_OPTIONS: TarmacOptions = {
  baseColor: TARMAC_YARD_BASE,
  aggregateTone: 0.42,
  stoneTone: 0.38,
};

/**
 * Linear gain that turns the yard map (TARMAC_YARD_BASE) into the handbook's
 * sunlit concrete, #9a968d, on average. Unequal channels cancel the map's
 * cool binder. The palest aggregate stays under 0.85 after it (tarmac.test.ts):
 * a surface must not reflect more than it receives. Shared by the truck yard
 * and the terrain's hardstanding channel so the two never seam.
 */
export const YARD_CONCRETE_GAIN: [number, number, number] = [2.41, 2.16, 1.72];

export interface TarmacOptions {
  baseColor?: [number, number, number]; // Base asphalt color (R, G, B 0-1)
  aggregateAmount?: number; // Amount of visible aggregate (0-1)
  /** sRGB floor of the fine chippings; they sit +0.02 to +0.11 over the binder. */
  aggregateTone?: number;
  /** sRGB floor of the sparse larger stones. */
  stoneTone?: number;
  wearAmount?: number; // Wear/weathering amount (0-1)
  oilStains?: boolean; // Include oil stain patches
}

/**
 * Generate a procedural tarmac/asphalt texture
 * Creates realistic road surface with aggregate and wear
 */
export const generateTarmac = (
  size: number = 256,
  options: TarmacOptions = {}
): THREE.DataTexture => {
  const {
    // Authored in sRGB: worn asphalt binder. The map's MEAN is pinned to the
    // handbook's worn tarmac, linear ~0.095 (#57595c), by tarmac.test.ts; the
    // light aggregate lifts it a little above the binder, which is the point:
    // the stones read at close range. The old 0.40 base (mean 0.134) displayed
    // at 41% beside sunlit concrete's 52% under D-124. The yard keeps that
    // map through TARMAC_YARD_BASE.
    baseColor = [0.33, 0.34, 0.355],
    aggregateAmount = 0.4,
    // Relative to the binder, as on the yard map (0.42 / 0.38 over 0.40), so
    // the aggregate keeps the same restrained contrast on the darker road.
    aggregateTone = 0.35,
    stoneTone = 0.31,
    wearAmount = 0.3,
    oilStains = true,
  } = options;

  // v8: aggregate tones relative to the binder. Keep old HMR cache entries separate.
  const netted = !artOn('finPaving');
  // endGround: the chippings lay on a square grid, and lifted to concrete they stood on the
  // yard as rows of pale beads. Each lies off its cell's middle now, no two alike, and on
  // the poured yard they are the faint sand of a worn slab.
  // ART endGround: the grid goes when endGround is on for good.
  const strewn = artOn('endGround');
  const chipping = strewn ? (baseColor === TARMAC_YARD_BASE ? 0.17 : 0.42) : 0.55;
  const cacheKey = `tarmac-${netted ? 'v8' : 'v9'}${strewn ? '-strewn' : ''}-${size}-${baseColor.join(',')}-${aggregateAmount}-${aggregateTone}-${stoneTone}-${wearAmount}-${oilStains}`;

  return getTexture(cacheKey, () => {
    const data = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const u = x / size;
        const v = y / size;

        // Base asphalt color
        let r = baseColor[0];
        let g = baseColor[1];
        let b = baseColor[2];

        // Fine noise for base texture (4 octaves - the binder needs grit)
        const fineNoise = fbmNoise(u * 40, v * 40, 4);
        r += (fineNoise - 0.5) * 0.07;
        g += (fineNoise - 0.5) * 0.07;
        b += (fineNoise - 0.5) * 0.07;

        // Four-pixel aggregate cells retain their footprint through the first
        // mips. Rounded coverage and restrained binder-relative contrast keep
        // the yard from turning into a bright square mosaic in close views.
        const aggregateX = x * 0.25;
        const aggregateY = y * 0.25;
        const aggregateNoise = hash(Math.floor(aggregateX), Math.floor(aggregateY));
        if (aggregateNoise > 1 - aggregateAmount * 0.7) {
          const [cellX, cellY] = [Math.floor(aggregateX), Math.floor(aggregateY)];
          const aside = strewn ? (hash(cellX + 211, cellY + 17) - 0.5) * 0.5 : 0;
          const along = strewn ? (hash(cellX + 89, cellY + 307) - 0.5) * 0.5 : 0;
          const wide = strewn ? 0.36 + 0.24 * hash(cellX + 53, cellY + 131) : 0.64;
          const distance = Math.hypot(
            (aggregateX % 1) - 0.5 - aside,
            (aggregateY % 1) - 0.5 - along
          );
          const coverage = 1 - THREE.MathUtils.smoothstep(distance, strewn ? 0.1 : 0.18, wide);
          const brightness = aggregateTone + aggregateNoise * 0.09;
          const blend = coverage * chipping;
          r = r * (1 - blend) + brightness * blend;
          g = g * (1 - blend) + brightness * blend;
          b = b * (1 - blend) + brightness * blend;
        }

        // Sparse larger stones blend into the binder instead of replacing an
        // entire hash cell with one flat square. Same density, less visual noise.
        const bigX = u * 30;
        const bigY = v * 30;
        const bigAggregate = hash(Math.floor(bigX), Math.floor(bigY));
        if (bigAggregate > 0.93) {
          const stoneColor = stoneTone + hash(Math.floor(bigX) + 100, Math.floor(bigY)) * 0.1;
          const coverage =
            1 -
            THREE.MathUtils.smoothstep(Math.hypot((bigX % 1) - 0.5, (bigY % 1) - 0.5), 0.12, 0.55);
          const blend = coverage * 0.45;
          r = THREE.MathUtils.lerp(r, stoneColor, blend);
          g = THREE.MathUtils.lerp(g, stoneColor, blend);
          b = THREE.MathUtils.lerp(b, stoneColor * 0.98, blend);
        }

        // Wear patterns (lighter patches from tire wear)
        const wearNoise = fbmNoise(u * 3 + 50, v * 3, 2);
        if (wearNoise > 1 - wearAmount && wearNoise < 1) {
          const wearBrightness = (wearNoise - (1 - wearAmount)) / wearAmount;
          r += wearBrightness * 0.08;
          g += wearBrightness * 0.08;
          b += wearBrightness * 0.07;
        }

        // Oil stains (darker patches)
        if (oilStains) {
          const oilNoise = fbmNoise(u * 8 + 200, v * 8, 3);
          const oilThreshold = hash(Math.floor(u * 5), Math.floor(v * 5));
          if (oilNoise > 0.6 && oilThreshold > 0.7) {
            const oilDark = (oilNoise - 0.6) * 1.5;
            r -= oilDark * 0.08;
            g -= oilDark * 0.06;
            b -= oilDark * 0.04;
            // Slight rainbow sheen on fresh oil
            if (oilNoise > 0.8) {
              r += 0.02;
              b += 0.015;
            }
          }
        }

        // Subtle cracks (using voronoi edges)
        // ART finPaving: goes when finPaving is on for good (a net, in every bay)
        const crackEdge = netted ? voronoi(u * 15, v * 15).edge : 1;
        if (crackEdge < 0.08) {
          const crackDark = (0.08 - crackEdge) * 3;
          r -= crackDark * 0.05;
          g -= crackDark * 0.05;
          b -= crackDark * 0.05;
        }

        // Medium-scale color variation
        const mediumNoise = fbmNoise(u * 10, v * 10, 2);
        r += (mediumNoise - 0.5) * 0.035;
        g += (mediumNoise - 0.5) * 0.035;
        b += (mediumNoise - 0.5) * 0.035;

        // Gentle within-tile drift. This repeats with the map; large-scale
        // variation belongs to TerrainMaterial's existing world-space macro.
        const macro = fbmNoiseSigned(u * 1.7 + 23, v * 1.7 + 41, 2) * 0.035;
        r += macro;
        g += macro;
        b += macro * 0.9;

        data[i] = Math.floor(Math.max(0, Math.min(1, r)) * 255);
        data[i + 1] = Math.floor(Math.max(0, Math.min(1, g)) * 255);
        data[i + 2] = Math.floor(Math.max(0, Math.min(1, b)) * 255);
        data[i + 3] = 255;
      }
    }

    blendTileEdges(data, size);
    return createColorDataTexture(data, size, size);
  });
};

/**
 * Generate tarmac roughness map
 * Asphalt has varied roughness from wear patterns
 */
export const generateTarmacRoughness = (
  size: number = 256,
  wearAmount: number = 0.3
): THREE.DataTexture => {
  return getTexture(`tarmac-roughness-v2-${size}-${wearAmount}`, () => {
    const data = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const u = x / size;
        const v = y / size;

        // Base roughness (asphalt is rough)
        let roughness = 0.75;

        // Aggregate adds roughness
        const aggregateNoise = fbmNoise(u * 40, v * 40, 2);
        roughness += aggregateNoise * 0.15;

        // Wear patterns reduce roughness slightly (polished by tires)
        const wearNoise = fbmNoise(u * 3 + 50, v * 3, 2);
        if (wearNoise > 1 - wearAmount) {
          roughness -= (wearNoise - (1 - wearAmount)) * 0.1; // Reduced from 0.25
        }

        // Oil stains are slightly smoother
        const oilNoise = fbmNoise(u * 8 + 200, v * 8, 3);
        if (oilNoise > 0.6) {
          roughness -= (oilNoise - 0.6) * 0.1; // Reduced from 0.3
        }

        // Clamp - higher minimum for matte appearance
        roughness = Math.max(0.75, Math.min(0.95, roughness)); // Raised min from 0.4 to 0.75

        const val = Math.floor(roughness * 255);
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
      }
    }

    blendTileEdges(data, size);
    return createLinearDataTexture(data, size, size);
  });
};

/**
 * Generate road markings texture (white/yellow lines)
 * Returns alpha channel for blending
 */
export const generateRoadMarkings = (
  size: number = 256,
  lineType: 'solid' | 'dashed' | 'double' = 'dashed',
  color: 'white' | 'yellow' = 'white'
): THREE.DataTexture => {
  return getTexture(`road-markings-${size}-${lineType}-${color}`, () => {
    const data = new Uint8Array(size * size * 4);
    const lineColor = color === 'yellow' ? [0.95, 0.85, 0.2] : [0.95, 0.95, 0.95];

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const u = x / size;
        const v = y / size;

        let alpha = 0;

        // Center line position
        const centerDist = Math.abs(u - 0.5);

        if (lineType === 'solid') {
          if (centerDist < 0.04) {
            alpha = 1;
          }
        } else if (lineType === 'dashed') {
          if (centerDist < 0.04) {
            // Dashed pattern
            const dashPhase = (v * 4) % 1;
            if (dashPhase < 0.5) {
              alpha = 1;
            }
          }
        } else if (lineType === 'double') {
          if (
            (centerDist > 0.03 && centerDist < 0.06) ||
            (centerDist > 0.08 && centerDist < 0.11)
          ) {
            alpha = 1;
          }
        }

        // Add wear to markings
        if (alpha > 0) {
          const wearNoise = fbmNoise(u * 30, v * 30, 2);
          alpha *= 0.7 + wearNoise * 0.3;
        }

        data[i] = Math.floor(lineColor[0] * 255);
        data[i + 1] = Math.floor(lineColor[1] * 255);
        data[i + 2] = Math.floor(lineColor[2] * 255);
        data[i + 3] = Math.floor(Math.max(0, Math.min(1, alpha)) * 255);
      }
    }

    return createColorDataTexture(data, size, size);
  });
};
