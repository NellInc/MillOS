import { expect, it } from 'vitest';
import { schoolBellOwnLevel, SCHOOL_BELL_EARSHOT } from '../../audio/schoolBellVoice';
import { createSchoolDay, SCHOOL_BELL_PULLS, stepSchoolDay } from './schoolDayBell';

const FRAME = 1 / 30;
/** Hours at which the rope is pulled over `hours`, at `pace` game hours a second. */
function run(from: number, hours: number, pace: number) {
  const day = createSchoolDay();
  const pulls: number[] = [];
  for (let t = 0; t * pace <= hours; t += FRAME) {
    const hour = (from + t * pace) % 24;
    if (stepSchoolDay(day, hour, FRAME)) pulls.push(hour);
  }
  return pulls;
}

it('rings twice in a day, at nine and at half past three', () => {
  const pulls = run(0, 24, 0.05);
  expect(pulls).toHaveLength(2 * SCHOOL_BELL_PULLS);
  expect(pulls[0]).toBeCloseTo(9, 1);
  expect(pulls[SCHOOL_BELL_PULLS]).toBeCloseTo(15.5, 1);
});

it('stays quiet when the clock is set by hand, stands still or loads past the hour', () => {
  const day = createSchoolDay();
  let pulls = 0;
  for (const hour of [6, 12, 12, 8.9, 17, 9.5]) pulls += stepSchoolDay(day, hour, FRAME) ? 1 : 0;
  expect(pulls).toBe(0);
  expect(run(9.01, 2, 0.05)).toHaveLength(0);
});

it('is loud in the yard, faint across the village and gone at the mill', () => {
  expect(schoolBellOwnLevel(10)).toBeGreaterThan(schoolBellOwnLevel(60) * 4);
  expect(schoolBellOwnLevel(SCHOOL_BELL_EARSHOT)).toBe(0);
  expect(schoolBellOwnLevel(Number.NaN)).toBe(0);
});
