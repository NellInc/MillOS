import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  TARMAC_YARD_OPTIONS,
  YARD_CONCRETE_GAIN,
  generateTarmac,
  generateTarmacRoughness,
} from '../tarmac';

const srgbToLinear = (byte: number): number => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Mean and maximum of each channel, decoded to linear as the GPU sees it. */
const linearStats = (data: Uint8Array) => {
  const mean = [0, 0, 0];
  const max = [0, 0, 0];
  const pixels = data.length / 4;
  for (let offset = 0; offset < data.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const value = srgbToLinear(data[offset + channel]);
      mean[channel] += value / pixels;
      max[channel] = Math.max(max[channel], value);
    }
  }
  return { mean, max };
};

describe('procedural tarmac', () => {
  it('declares colour space and lands its mean on worn asphalt', () => {
    // Energy contract (D-124, 2026-12-09): worn tarmac is a texture MEAN of
    // about linear 0.095 (#57595c), displaying ~32% sunlit beside ~61% for
    // #9a968d concrete. The old pin (sRGB red 96-140) described the 0.134 map
    // that read too pale beside concrete.
    const texture = generateTarmac(512);
    const { mean } = linearStats(texture.image.data as Uint8Array);
    const luma = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];

    expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(luma).toBeGreaterThan(0.085);
    expect(luma).toBeLessThan(0.105);
    expect(mean[1]).toBeGreaterThanOrEqual(mean[0]);
    expect(mean[2]).toBeGreaterThan(mean[1]);
  });

  it('keeps the yard map, and its concrete gain lands on #9a968d without over-reflecting', () => {
    const { mean, max } = linearStats(
      generateTarmac(512, TARMAC_YARD_OPTIONS).image.data as Uint8Array
    );
    const target = [0.3231, 0.305, 0.2664]; // #9a968d, linear
    for (let channel = 0; channel < 3; channel++) {
      const lit = mean[channel] * YARD_CONCRETE_GAIN[channel];
      expect(Math.abs(lit / target[channel] - 1)).toBeLessThan(0.04);
      expect(max[channel] * YARD_CONCRETE_GAIN[channel]).toBeLessThan(0.85);
    }
  });

  it('keeps roughness data linear and writes every sampled channel', () => {
    const texture = generateTarmacRoughness(32);
    const data = texture.image.data as Uint8Array;

    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    for (let offset = 0; offset < data.length; offset += 4) {
      expect(data[offset + 1]).toBe(data[offset]);
      expect(data[offset + 2]).toBe(data[offset]);
    }
  });
});

describe('tarmac sampling hierarchy', () => {
  it('retains joined tiles and gentle fine aggregate beneath a readable coarse field', () => {
    const size = 256;
    const data = generateTarmac(size).image.data as Uint8Array;
    let neighbourEnergy = 0;
    let samples = 0;
    const coarse: number[] = [];
    for (let y = 16; y < size - 16; y++) {
      for (let x = 16; x < size - 16; x++) {
        const i = (y * size + x) * 4;
        neighbourEnergy += (data[i + 4] - data[i]) ** 2;
        samples++;
      }
    }
    for (let y = 0; y < size; y += 16) {
      for (let x = 0; x < size; x += 16) {
        let sum = 0;
        for (let dy = 0; dy < 16; dy++) {
          for (let dx = 0; dx < 16; dx++) sum += data[((y + dy) * size + x + dx) * 4];
        }
        coarse.push(sum / 256);
      }
    }
    expect(Math.sqrt(neighbourEnergy / samples)).toBeLessThan(5);
    expect(Math.max(...coarse) - Math.min(...coarse)).toBeGreaterThan(8);
    for (let i = 0; i < size; i++) {
      for (let channel = 0; channel < 3; channel++) {
        expect(data[i * size * 4 + channel]).toBe(data[(i * size + size - 1) * 4 + channel]);
        expect(data[i * 4 + channel]).toBe(data[((size - 1) * size + i) * 4 + channel]);
      }
    }
  });
});
