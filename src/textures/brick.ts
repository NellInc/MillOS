/**
 * Brick/Masonry Texture Generator
 *
 * For village buildings, walls, and chimneys.
 * Includes mortar lines and natural brick color variation.
 */

import * as THREE from 'three';
import {
  getTexture,
  fbmNoise,
  fbmNoiseSigned,
  hash,
  createColorDataTexture,
  createLinearDataTexture,
} from '../utils/textureGenerator';

export interface BrickOptions {
  brickWidth?: number; // Width of each brick in pixels
  brickHeight?: number; // Height of each brick in pixels
  mortarWidth?: number; // Width of mortar lines
  baseColor?: string; // Base brick color (hex)
  mortarColor?: string; // Mortar color (hex)
}

const DEFAULT_OPTIONS: Required<BrickOptions> = {
  brickWidth: 32,
  brickHeight: 16,
  mortarWidth: 2,
  // Re-authored for correct sRGB decode. '#8b4513' decodes to linear
  // (0.254, 0.061, 0.007) - a 37:9:1 channel ratio that reads as a fierce
  // orange, because the old linear misread compressed the ratio to 7:4:1.
  // '#8b5038' decodes to (0.254, 0.082, 0.038): same red, real brick chroma.
  baseColor: '#8b5038',
  mortarColor: '#b2ab9c', // Warm lime-sand mortar
};

/**
 * Parse hex color to RGB object (0-1 range).
 */
const parseHex = (hex: string): { r: number; g: number; b: number } => ({
  r: parseInt(hex.slice(1, 3), 16) / 255,
  g: parseInt(hex.slice(3, 5), 16) / 255,
  b: parseInt(hex.slice(5, 7), 16) / 255,
});

/**
 * Generates brick/masonry texture.
 * Returns: color texture with brick pattern and mortar
 */
export const generateBrick = (
  size: number = 512,
  options: BrickOptions = {}
): THREE.DataTexture => {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const cacheKey = `brick-${size}-${opts.brickWidth}-${opts.brickHeight}-${opts.mortarWidth}-${opts.baseColor}-${opts.mortarColor}`;

  return getTexture(cacheKey, () => {
    const data = new Uint8Array(size * size * 4);

    const baseColor = parseHex(opts.baseColor);
    const mortarColor = parseHex(opts.mortarColor);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;

        // Determine brick row
        const brickRow = Math.floor(y / opts.brickHeight);

        // Offset every other row by half brick width (running bond pattern)
        const xOffset = (brickRow % 2) * (opts.brickWidth / 2);
        const adjustedX = (x + xOffset) % size;

        // Position within the brick
        const brickX = adjustedX % opts.brickWidth;
        const brickY = y % opts.brickHeight;

        // Check if in mortar
        const inMortarX = brickX < opts.mortarWidth || brickX >= opts.brickWidth - opts.mortarWidth;
        const inMortarY =
          brickY < opts.mortarWidth || brickY >= opts.brickHeight - opts.mortarWidth;
        const inMortar = inMortarX || inMortarY;

        let r: number, g: number, b: number;

        if (inMortar) {
          // Mortar with slight variation
          const mortarNoise = fbmNoise((x / size) * 30, (y / size) * 30, 2) * 0.05;
          r = mortarColor.r + mortarNoise;
          g = mortarColor.g + mortarNoise;
          b = mortarColor.b + mortarNoise;
        } else {
          // Brick face
          // Per-brick random color variation
          const brickCol = Math.floor(adjustedX / opts.brickWidth);
          const brickId = hash(brickCol, brickRow);
          // ±17%. At ±12% the faces converged on one value a mip or two down
          // and a wall at 30 m read as flat terracotta: brick-to-brick
          // variation is the detail that survives distance, not the grit.
          const colorVar = (brickId - 0.5) * 0.34;

          // Surface texture noise - 5 octaves plus a pore octave so the face
          // still has grit at close range instead of a smooth wash.
          const nx = x / size;
          const ny = y / size;
          const surfaceNoise = fbmNoiseSigned(nx * 40, ny * 40, 5) * 0.14;
          const pores = fbmNoiseSigned(nx * 160, ny * 160, 2) * 0.05;

          // Some bricks are darker (weathered)
          const weathered = hash(brickCol * 7, brickRow * 13) > 0.7 ? -0.12 : 0;
          // The odd over-fired brick from the clamp's hot side: darker and
          // bluer, the purple-brown that gives a red wall its depth.
          const overFired = hash(brickCol * 3 + 5, brickRow * 11 + 2) > 0.88 ? 1 : 0;

          r = baseColor.r + colorVar + surfaceNoise + pores + weathered - overFired * 0.16;
          g = baseColor.g + colorVar * 0.8 + surfaceNoise + pores + weathered - overFired * 0.07;
          b = baseColor.b + colorVar * 0.5 + surfaceNoise + pores + weathered - overFired * 0.02;
        }

        // Macro-scale soot/damp drift so a long wall does not show the tile
        // beat. Sub-tile frequency, so per-brick contrast is untouched.
        const macro = fbmNoiseSigned((x / size) * 2 + 3, (y / size) * 2 + 11, 2) * 0.08;
        r += macro;
        g += macro * 0.95;
        b += macro * 0.85;

        data[i] = Math.floor(Math.max(0, Math.min(1, r)) * 255);
        data[i + 1] = Math.floor(Math.max(0, Math.min(1, g)) * 255);
        data[i + 2] = Math.floor(Math.max(0, Math.min(1, b)) * 255);
        data[i + 3] = 255;
      }
    }

    return createColorDataTexture(data, size, size);
  });
};

/**
 * Generates brick normal map for 3D depth.
 */
export const generateBrickNormal = (
  size: number = 512,
  brickWidth: number = 32,
  brickHeight: number = 16,
  mortarWidth: number = 2
): THREE.DataTexture => {
  return getTexture(`brick-normal-${size}-${brickWidth}-${brickHeight}-${mortarWidth}`, () => {
    const data = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;

        const brickRow = Math.floor(y / brickHeight);
        const xOffset = (brickRow % 2) * (brickWidth / 2);
        const adjustedX = (x + xOffset) % size;

        const brickX = adjustedX % brickWidth;
        const brickY = y % brickHeight;

        // Normal calculation based on position
        let nx = 0.5; // Default flat
        let ny = 0.5;

        // Left mortar edge - normal points right
        if (brickX < mortarWidth * 2) {
          nx = 0.24 + (brickX / (mortarWidth * 2)) * 0.26;
        }
        // Right mortar edge - normal points left
        else if (brickX > brickWidth - mortarWidth * 2) {
          nx = 0.76 - ((brickWidth - brickX) / (mortarWidth * 2)) * 0.26;
        }

        // Top mortar edge - normal points down
        if (brickY < mortarWidth * 2) {
          ny = 0.24 + (brickY / (mortarWidth * 2)) * 0.26;
        }
        // Bottom mortar edge - normal points up
        else if (brickY > brickHeight - mortarWidth * 2) {
          ny = 0.76 - ((brickHeight - brickY) / (mortarWidth * 2)) * 0.26;
        }

        // Signed, decorrelated per-axis perturbation. The previous unsigned
        // `fbmNoise(...) * 0.1` added the SAME +0.05 mean to both channels,
        // which is a constant diagonal tilt, not surface relief.
        const surfaceX = fbmNoiseSigned((x / size) * 50, (y / size) * 50, 3) * 0.2;
        const surfaceY = fbmNoiseSigned((x / size) * 50 + 41, (y / size) * 50 + 83, 3) * 0.2;

        data[i] = Math.floor(Math.max(0, Math.min(1, nx + surfaceX)) * 255);
        data[i + 1] = Math.floor(Math.max(0, Math.min(1, ny + surfaceY)) * 255);
        data[i + 2] = 255; // Z always pointing out
        data[i + 3] = 255;
      }
    }

    return createLinearDataTexture(data, size, size);
  });
};

// Shared by the frontage and its off-thread startup recipe.
export const millFrontageMaps = () => ({
  map: generateBrick(256, {
    baseColor: '#aa5336',
    mortarColor: '#ae9282',
    brickWidth: 32,
    brickHeight: 16,
    mortarWidth: 1,
  }),
  normalMap: generateBrickNormal(256, 32, 16, 1),
});
