import { describe, expect, it } from 'vitest';
import { RAIN_SHELTERS, SHELTER_GLSL, rainReachesPoint } from '../../../simulation/rainShelters';
import { WEATHER_FRONT, withWeatherFront } from '../../../shaders/weatherFront';
import { OPTIMIZED_SKY_FRAGMENT_SHADER } from '../OptimizedSkySystem';
import { withNightSky } from '../nightSky';
import { LIGHTNING, lightningAt, swells } from './lightning';
import { rainDrops } from './RainField';
import { dripPlaces } from './RainLanding';

describe('lightning', () => {
  it('never swells three times in a second, nor within the pause between two', () => {
    const times: number[] = [];
    for (let n = 0; n < 2000; n += 1)
      for (const [at] of swells(n)) times.push(n * LIGHTNING.spell + at);
    expect(times.length).toBeGreaterThan(2000);
    for (let i = 1; i < times.length; i += 1)
      expect(times[i] - times[i - 1]).toBeGreaterThan(LIGHTNING.apart - 1e-6);
    // Two gaps of 0.42 s: three swells take longer than 0.8 s, and nothing has more than three.
    for (let n = 0; n < 2000; n += 1) expect(swells(n).length).toBeLessThanOrEqual(3);
  });

  it('rises softly: at sixty pictures a second no picture is far from the last', () => {
    const flash = { light: 0, bearing: 0, height: 0 };
    let last = 0;
    let most = 0;
    for (let t = 0; t < 600; t += 1 / 60) {
      const { light } = lightningAt(t, flash);
      expect(light - last).toBeLessThan(0.3);
      most = Math.max(most, light);
      last = light;
    }
    expect(most).toBeGreaterThan(0.7);
    expect(most).toBeLessThanOrEqual(1);
  });
});

it('joins the front to the dome, with the night sky or without, and uses every uniform it gives', () => {
  for (const shader of [
    withWeatherFront(OPTIMIZED_SKY_FRAGMENT_SHADER),
    withNightSky(withWeatherFront(OPTIMIZED_SKY_FRAGMENT_SHADER)),
  ]) {
    expect(shader).toContain('if ( uFrontLive > 0.5 ) sky = weatherFront(');
    for (const name of Object.keys(WEATHER_FRONT))
      expect(shader.split(new RegExp(`\\b${name}\\b`)).length, name).toBeGreaterThan(2);
  }
  expect(OPTIMIZED_SKY_FRAGMENT_SHADER).not.toContain('uFront');
});

it('draws no rain in the dry, and more on a better card and in a harder shower', () => {
  expect(rainDrops('medium', 0)).toBe(0);
  expect(rainDrops('medium', 1)).toBeGreaterThan(rainDrops('medium', 0.4));
  expect(rainDrops('low', 1)).toBeLessThan(rainDrops('medium', 1));
});

it('drips only from canopies, outside every roof, above the ground', () => {
  const places = dripPlaces(() => 0);
  expect(places.length / 4).toBeGreaterThan(150);
  for (let i = 0; i < places.length; i += 4) {
    const [x, y, z] = places.slice(i, i + 3);
    expect(y).toBeGreaterThan(3);
    for (const box of RAIN_SHELTERS)
      expect(
        x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ && y - 0.3 < box.maxY
      ).toBe(false);
  }
});

it('keeps the same places dry in a shader as in the game, and without a branch', () => {
  // Ten early returns, copied in at five places, were three fifths of a Mac's work on a material.
  expect(SHELTER_GLSL).not.toMatch(/\breturn\b|\bif\b|&&|\?/);
  const inShader = new Function(
    'p',
    'min',
    'max',
    `let within = 0;\n${SHELTER_GLSL}\nreturn within > 0;`
  ) as (p: { x: number; y: number; z: number }, min: unknown, max: unknown) => boolean;
  const round = (from: number, to: number) => [
    from - 0.01,
    from,
    from + 0.01,
    (from + to) / 2,
    to - 0.01,
    to,
    to + 0.01,
  ];
  let under = 0;
  for (const box of RAIN_SHELTERS)
    for (const x of round(box.minX, box.maxX))
      for (const z of round(box.minZ, box.maxZ))
        for (const y of [0, box.maxY - 0.01, box.maxY, box.maxY + 0.01]) {
          const dry = inShader({ x, y, z }, Math.min, Math.max);
          expect(dry, `${x}, ${y}, ${z}`).toBe(!rainReachesPoint(x, y, z));
          under += Number(dry);
        }
  expect(under).toBeGreaterThan(RAIN_SHELTERS.length * 18 - 1);
});
