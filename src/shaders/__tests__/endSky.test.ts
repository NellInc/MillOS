import { expect, it, vi } from 'vitest';

// The dome is put together from its parts at load, so the entries it meets are on from the start.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E10,E11,E12,finSky,endView'));

const { OPTIMIZED_SKY_FRAGMENT_SHADER } =
  await import('../../components/environment/OptimizedSkySystem');
const { withDayTurn } = await import('../../components/environment/dayTurn');
const { withFairSky } = await import('../fairSky');
const { withWeatherFront } = await import('../weatherFront');
const { withNightSky } = await import('../../components/environment/nightSky');
const { withEndSky } = await import('../endSky');

const finished = withNightSky(
  withWeatherFront(withFairSky(withDayTurn(OPTIMIZED_SKY_FRAGMENT_SHADER)))
);
const ended = withEndSky(finished);

it('goes over the finished dome', () => {
  expect(ended).not.toBe(finished);
  const count = (mark: string) => ended.split(mark).length;
  expect(count('{')).toBe(count('}'));
  expect(count('(')).toBe(count(')'));
});

it('no longer colours the shade of a cloud with the sun', () => {
  expect(finished).toContain('clouds.rgb *= atmCloudWarm;');
  expect(ended).not.toContain('rgb *= atmCloudWarm;');
  expect(ended.match(/float gilt = /g)).toHaveLength(2);
});

it('says so if the dome has lost a line it needs', () => {
  expect(() => withEndSky('void main() {}')).toThrow(/End sky/);
  expect(() => withEndSky(ended)).toThrow(/End sky/);
});
