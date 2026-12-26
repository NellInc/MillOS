import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { sampleAtmosphere, sampleCelestial } from '../../simulation/atmosphere';
import { setVisualTerm } from '../../runtime/visualTerms';
import {
  KEY_LIGHT_DAY,
  KEY_LIGHT_GOLDEN,
  KEY_LIGHT_MOON,
  keyAmberHour,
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
    // It keeps 0.6 of the golden colour's amber (endView), and carries the low-sun gain (`litLowSun`).
    expectColour(
      keyLightColour(new THREE.Color(), 1, 0),
      KEY_LIGHT_DAY.clone().lerp(KEY_LIGHT_GOLDEN, 0.6).multiplyScalar(lowSunKeyGain(1))
    );
  });

  it('carries the low-sun gain only at golden hour (noon and night bit-exact)', () => {
    expect(lowSunKeyGain(0)).toBe(1);
    expect(lowSunKeyGain(0.83, 0)).toBe(1);
    // Fifth form of the arm: gain 1.69 (was 0.56, x1.465), with the squared amber share. 0.6 of both is kept (endView).
    expect(lowSunKeyGain(0.83, 1)).toBeCloseTo(1.8416, 3);
    expect(keyAmberShare(0.83, 1)).toBeCloseTo(0.6 * 0.83 * 0.83, 10);
    expect(keyAmberShare(0.83, 0)).toBeCloseTo(0.6 * 0.83 ** 3, 10);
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
  it('keeps 17.25 near 4000 K and saves the amber for the last minutes', async () => {
    const { keyAmberShare, KEY_GOLDEN_GAIN } = await import('./keyLight');
    const c = keyLightColour(new THREE.Color(), 0.83, 0);
    // A 7 degree clear sun, with part of its amber given back by the camera (endView): about (1, 0.66, 0.42).
    expect(c.g / c.r).toBeGreaterThan(0.6);
    expect(c.g / c.r).toBeLessThan(0.7);
    expect(c.b / c.r).toBeGreaterThan(0.35);
    expect(c.b / c.r).toBeLessThan(0.5);
    expect(keyAmberShare(0)).toBe(0);
    expect(keyAmberShare(1)).toBe(0.6);
    expect(keyAmberShare(Number.NaN)).toBe(0);
    // Level ground at 17.25: the key about equals the fill, not four times it.
    expect(keyGoldenBoost(0.83, 0)).toBeLessThan(1.5);
    expect(KEY_GOLDEN_GAIN).toBeGreaterThan(0);
  });
});

describe('the light after sunset (A19)', () => {
  afterEach(() => setVisualTerm('artA19', 0));
  /** Red over blue in the key's colour, and whether the sun still outshines the moon. */
  const at = (hour: number) => {
    const sky = sampleAtmosphere(1, hour, 'clear');
    const { goldenHour, sunLightIntensity: sun, moonLightIntensity: moon } = sampleCelestial(sky);
    const moonKey = moon / Math.max(1e-5, sun + moon);
    const amber = keyAmberHour(goldenHour, sky.solarElevation);
    const colour = keyLightColour(new THREE.Color(), goldenHour, moonKey, amber);
    return { warmth: colour.r / colour.b, goldenHour, amber, sunLeads: sun > moon };
  };

  it('never loses its amber from 17:45 to 18:15 while the sun gives more than the moon', () => {
    setVisualTerm('artA19', 0);
    const drained = at(17.75).warmth / at(18 + 1 / 6).warmth;
    expect(drained).toBeGreaterThan(1.8); // without A19
    setVisualTerm('artA19', 1);
    let last = 0;
    for (let minute = 0; minute <= 30; minute++) {
      const { warmth, sunLeads } = at(17.75 + minute / 60);
      if (!sunLeads) continue;
      expect(warmth, `${minute} min after 17:45`).toBeGreaterThanOrEqual(last - 1e-6);
      last = warmth;
    }
    expect(last).toBeGreaterThan(3);
  });

  it('leaves the light under rain as it was', () => {
    setVisualTerm('artA19', 1);
    const sky = sampleAtmosphere(1, 18 + 1 / 12, 'rain');
    const { goldenHour } = sampleCelestial(sky);
    expect(keyAmberHour(goldenHour, sky.solarElevation, sky.cloudCoverage)).toBe(goldenHour);
  });

  it('is the golden hour itself all day, before sunrise the same amber', () => {
    setVisualTerm('artA19', 1);
    for (let hour = 6.5; hour <= 17.5; hour += 0.25) {
      const { amber, goldenHour } = at(hour);
      expect(amber).toBe(goldenHour);
    }
    expect(at(5.85).amber).toBe(1);
  });
});
