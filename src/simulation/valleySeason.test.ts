// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cropYearShifts } from '../chronicle/schedule';
import {
  createValleySeason,
  harvestIsOn,
  LATE_SUMMER,
  sampleValleySeason,
  SEASON_STARTS,
  valleyYearsAt,
  WHEAT_STARTS,
  type ChronicleClock,
} from './valleySeason';

const signed = (length: 'short' | 'full', shift: number): ChronicleClock =>
  ({ status: 'active', charter: { length }, shift }) as ChronicleClock;

describe('the valley’s year', () => {
  it('stays in late summer, gold, until a charter is signed and after it ends', () => {
    for (const status of ['unsigned', 'ended'] as const)
      for (const shift of [0, 5, 40])
        expect(valleyYearsAt({ status, charter: null, shift }, 0.5)).toBe(LATE_SUMMER);
    const { season, wheat } = sampleValleySeason(LATE_SUMMER);
    expect(season).toBe('summer');
    expect(wheat).toMatchObject({ state: 'gold', height: 1, ripeness: 1, ears: 1 });
    expect(harvestIsOn(LATE_SUMMER)).toBe(true);
  });

  it.each(['short', 'full'] as const)(
    'runs one year to a crop year, never backwards: %s',
    (length) => {
      let last = -1;
      const shifts = cropYearShifts(signed(length, 0).charter!, 0);
      for (let shift = 0; shift < 27; shift++)
        for (const part of [0, 0.3, 0.7, 1, 4]) {
          const now = valleyYearsAt(signed(length, shift), part);
          expect(now).toBeGreaterThanOrEqual(last);
          last = now;
        }
      expect(valleyYearsAt(signed(length, 0), 0)).toBe(0);
      expect(valleyYearsAt(signed(length, shifts), 0)).toBe(1);
    }
  );

  it('goes gold, stubble, ploughed, green, turning and gold again, in every charter', () => {
    const states: string[] = [];
    for (let i = 0; i <= 1000; i++) {
      const { state } = sampleValleySeason(i / 1000).wheat;
      if (states[states.length - 1] !== state) states.push(state);
    }
    expect(states).toEqual(['gold', 'stubble', 'ploughed', 'green', 'turning', 'gold']);
    const seasons = new Set<string>();
    for (let i = 0; i < 100; i++) seasons.add(sampleValleySeason(i / 100).season);
    expect([...seasons]).toEqual(['summer', 'autumn', 'winter', 'spring']);
  });

  it('grows without a jump, and only a combine or a year’s turn lowers the crop', () => {
    let before = sampleValleySeason(WHEAT_STARTS.green + 1e-6).wheat;
    for (let p = WHEAT_STARTS.green; p < 1; p += 0.001) {
      const { wheat } = sampleValleySeason(p + 1e-6);
      for (const key of ['height', 'ripeness', 'ears'] as const) {
        expect(wheat[key]).toBeGreaterThanOrEqual(before[key] - 1e-9);
        expect(wheat[key] - before[key]).toBeLessThan(0.03);
        expect(wheat[key]).toBeLessThanOrEqual(1);
      }
      before = { ...wheat };
    }
    // A hand high through the winter.
    const midwinter = sampleValleySeason((SEASON_STARTS.winter + SEASON_STARTS.spring) / 2).wheat;
    expect(midwinter.height).toBeGreaterThan(0.08);
    expect(midwinter.height).toBeLessThan(0.16);
  });

  it('fills one object again and again, and survives nonsense', () => {
    const out = createValleySeason();
    expect(sampleValleySeason(2.4, out)).toBe(out);
    expect(out.year).toBe(2);
    expect(out.position).toBeCloseTo(0.4);
    for (const bad of [NaN, Infinity, -3])
      expect(sampleValleySeason(bad, out).wheat.state).toBe('gold');
    expect(valleyYearsAt(signed('full', NaN), NaN)).toBe(0);
  });
});
