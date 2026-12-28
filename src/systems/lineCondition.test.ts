import { expect, it } from 'vitest';
import { getWearConfig } from '../stores/productionStore';
import { gameMinutesToWearBreakdown, machineWearPace, unitOverdrive } from './lineCondition';

it('uses load, duty and the Chronicle rate exactly once in the wear forecast', () => {
  const { breakdownThreshold, wearRatePerSecond } = getWearConfig('ROLLER_MILL');
  const minutes = gameMinutesToWearBreakdown('rm-102', 'ROLLER_MILL', 20, 50, 2, 1.25);
  expect(minutes).toBeCloseTo(
    (breakdownThreshold - 20) / (wearRatePerSecond * 0.88 * 2 * 1.5 * 60)
  );
  expect(gameMinutesToWearBreakdown('rm-102', 'ROLLER_MILL', breakdownThreshold, 50)).toBe(0);
});

it('keeps coasting units out of overdrive and unknown IDs on the normal duty cycle', () => {
  expect(unitOverdrive(49.99, 1.25)).toBe(1);
  expect(unitOverdrive(Number.NaN, 1.25)).toBe(1);
  expect(unitOverdrive(50, 1.25)).toBe(1.5);
  expect(machineWearPace('constructor')).toBe(1);
});
