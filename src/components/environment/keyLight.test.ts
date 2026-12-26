import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  KEY_LIGHT_DAY,
  KEY_LIGHT_GOLDEN,
  KEY_LIGHT_MOON,
  keyAmberShare,
  keyGoldenBoost,
  keyLightColour,
  lowSunKeyGain,
} from './keyLight';

// A lerp at weight 1 is `a + (b - a)`, which need not be `b` to the last bit.
const expectColour = (actual: THREE.Color, expected: THREE.Color) => {
  expect(actual.r).toBeCloseTo(expected.r, 6);
  expect(actual.g).toBeCloseTo(expected.g, 6);
  expect(actual.b).toBeCloseTo(expected.b, 6);
};

describe('keyLightColour', () => {
  it('is the day colour under a high sun and the golden colour at golden hour', () => {
    expectColour(keyLightColour(new THREE.Color(), 0, 0), KEY_LIGHT_DAY);
    // The golden colour carries the low-sun key gain (`litLowSun`); its hue is unchanged.
    expectColour(
      keyLightColour(new THREE.Color(), 1, 0),
      KEY_LIGHT_GOLDEN.clone().multiplyScalar(lowSunKeyGain(1))
    );
  });

  it('carries the low-sun gain only at golden hour (noon and night bit-exact)', () => {
    expect(lowSunKeyGain(0)).toBe(1);
    expect(lowSunKeyGain(0.83, 0)).toBe(1);
    // Fifth form of the arm: gain 1.69 (was 0.56, x1.465), with the squared amber share.
    expect(lowSunKeyGain(0.83, 1)).toBeCloseTo(2.4027, 3);
    expect(keyAmberShare(0.83, 1)).toBeCloseTo(0.83 * 0.83, 10);
    expect(keyAmberShare(0.83, 0)).toBeCloseTo(0.83 ** 3, 10);
    expect(keyLightColour(new THREE.Color(), 0, 0).equals(KEY_LIGHT_DAY)).toBe(true);
  });

  it('is moonlight when the moon carries the whole key', () => {
    expectColour(keyLightColour(new THREE.Color(), 0.4, 1), KEY_LIGHT_MOON);
  });

  it('writes the colour it was given and returns it', () => {
    const target = new THREE.Color('#000000');
    expect(keyLightColour(target, 0.5, 0)).toBe(target);
    expect(target.r).toBeGreaterThan(0);
  });
});

describe('keyGoldenBoost', () => {
  it('lifts a clear golden hour and nothing else', () => {
    expect(keyGoldenBoost(0, 0)).toBe(1);
    expect(keyGoldenBoost(1, 0)).toBeGreaterThan(1);
    expect(keyGoldenBoost(1, 1)).toBe(1);
  });
});

describe('keyAmberShare (D-124)', () => {
  it('keeps 17.25 near 3800 K and saves the amber for the last minutes', async () => {
    const { keyAmberShare, KEY_GOLDEN_GAIN } = await import('./keyLight');
    const c = keyLightColour(new THREE.Color(), 0.83, 0);
    // A 7 degree clear sun: linear about (1, 0.6, 0.3).
    expect(c.g / c.r).toBeGreaterThan(0.5);
    expect(c.g / c.r).toBeLessThan(0.65);
    expect(c.b / c.r).toBeGreaterThan(0.25);
    expect(c.b / c.r).toBeLessThan(0.4);
    expect(keyAmberShare(0)).toBe(0);
    expect(keyAmberShare(1)).toBe(1);
    expect(keyAmberShare(Number.NaN)).toBe(0);
    // Level ground at 17.25: the key about equals the fill, not four times it.
    expect(keyGoldenBoost(0.83, 0)).toBeLessThan(1.5);
    expect(KEY_GOLDEN_GAIN).toBeGreaterThan(0);
  });
});
