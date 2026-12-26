import { expect, it, vi } from 'vitest';

// The dome is put together from its parts at load, so the entries it meets are on from the start.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E10,E11,finSky'));

const { OPTIMIZED_SKY_FRAGMENT_SHADER } =
  await import('../../components/environment/OptimizedSkySystem');
const { FAIR_DRIFT, FAIR_ROWS, withFairSky } = await import('../fairSky');
const { withWeatherFront } = await import('../weatherFront');

const fair = withFairSky(OPTIMIZED_SKY_FRAGMENT_SHADER);

it('takes the old clouds and the old grid out of the dome', () => {
  expect(fair).not.toBe(OPTIMIZED_SKY_FRAGMENT_SHADER);
  expect(fair.match(/vec4 millosSkyClouds\(/g)).toHaveLength(1);
  expect(fair.match(/vec4 millosCumulusBanks\(/g)).toHaveLength(1);
  expect(fair).toContain('FAIR_COUNT');
  const count = (mark: string) => fair.split(mark).length;
  expect(count('{')).toBe(count('}'));
  expect(count('(')).toBe(count(')'));
});

it('says so if the dome has lost a line it needs', () => {
  expect(() => withFairSky('void main() {}')).toThrow(/Fair sky/);
  expect(() => withFairSky(fair)).toThrow(/Fair sky/);
});

it('leaves the weather its own places in the dome', () => {
  expect(withWeatherFront(fair)).not.toBe(fair);
  // The night and the turn of the day read these.
  for (const kept of ['  vec4 clouds = millosSkyClouds(', 'float strand', 'banks']) {
    expect(fair).toContain(kept);
  }
});

it('closes round the sky, at north and when the drift wraps', () => {
  for (const row of FAIR_ROWS) {
    expect(Number.isInteger(row.count)).toBe(true);
    // A drift of 1 turns the row by whole clouds.
    expect(Number.isInteger(row.turns * row.count)).toBe(true);
  }
  expect(Number.isInteger(FAIR_DRIFT)).toBe(true);
});

it('has clouds smaller and closer together toward the horizon', () => {
  FAIR_ROWS.slice(1).forEach((row, i) => {
    expect(row.base).toBeGreaterThan(FAIR_ROWS[i].base);
    expect(row.count).toBeLessThan(FAIR_ROWS[i].count);
  });
});

it('hides the sun behind the cloud that crosses it', () => {
  expect(fair).toContain('float sunGap = ( 1.0 - banks.a ) * ( 1.0 - clouds.a );');
  expect(fair.indexOf('float sunGap')).toBeGreaterThan(fair.indexOf('sky = mix( sky, banks.rgb'));
});
