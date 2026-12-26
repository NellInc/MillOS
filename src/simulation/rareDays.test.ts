import { describe, expect, it } from 'vitest';
import {
  BALLOON,
  balloonAt,
  birdsIn,
  createBalloonPose,
  createGoosePose,
  GEESE,
  gooseAt,
  SKEINS,
} from './rareFlights';
import { RARE_ROUND, rareDayOn, type YearOn } from './rareDays';

const DAYS = 720;
const calendar = (yearOn?: YearOn) =>
  Array.from({ length: DAYS }, (_, day) => rareDayOn(day, yearOn));
/** The fewest and the most rare days in any thirty in a row. */
const inThirty = (days: readonly unknown[]) => {
  const counts = days
    .slice(0, DAYS - 29)
    .map((_, from) => days.slice(from, from + 30).filter(Boolean).length);
  return [Math.min(...counts), Math.max(...counts)];
};

describe('ART E18: rare days', () => {
  it('has at least two in any thirty days, and never enough to be a habit', () => {
    for (const yearOn of [
      undefined,
      // A crop year of the full Chronicle is 3 days long.
      ...[3, 24, 60, 121].map(
        (long): YearOn =>
          (day) =>
            day / long
      ),
    ]) {
      const [fewest, most] = inThirty(calendar(yearOn));
      expect(fewest).toBeGreaterThanOrEqual(2);
      expect(most).toBeLessThanOrEqual(7);
    }
  });

  it('has them all, the harvest supper first, and none on the first day of a game', () => {
    const days = calendar();
    expect(days[0]).toBeNull();
    expect(days.find(Boolean)).toBe('supper');
    for (const kind of RARE_ROUND) expect(days).toContain(kind);
    expect(calendar()).toEqual(days);
  });

  it('never has two on days that touch the same kind, nor a supper before the wheat is in', () => {
    const early: YearOn = () => 0.02;
    expect(new Set(calendar(early))).not.toContain('supper');
    const days = calendar();
    days.forEach((kind, i) => kind && expect(days[i + 1]).not.toBe(kind));
  });

  it('flies the balloon clear of the ground in every frame, the same way at the same hour', () => {
    const at = createBalloonPose();
    expect(balloonAt(12, at)).toBe(false);
    for (let hour = BALLOON.from; hour < BALLOON.until; hour += 0.02) {
      expect(balloonAt(hour, at)).toBe(true);
      expect(at.y).toBeGreaterThan(18);
    }
  });

  it('sends the geese toward the noon sun, no two in one place', () => {
    for (const skein of SKEINS) {
      const birds = Array.from({ length: birdsIn(skein) }, (_, i) =>
        gooseAt(skein, i, 3, createGoosePose())
      );
      const later = gooseAt(skein, 0, 13, createGoosePose());
      expect(later.z - birds[0].z).toBeGreaterThan(8 * GEESE.speed);
      for (const [i, a] of birds.entries())
        for (const b of birds.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.9);
    }
  });
});
