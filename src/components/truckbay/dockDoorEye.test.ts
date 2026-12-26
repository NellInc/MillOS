import { afterEach, expect, it } from 'vitest';
import { artTerm } from '../../runtime/artSwitches';
import { positionRegistry } from '../../utils/positionRegistry';
import { easeDockDoors } from './dockDoorEye';
import { restDockMotion, TRAILER_DOORS_WIDE } from './dockServiceMotion';

const DT = 1 / 60;
const show = (shutter: number, trailerDoors: number, seconds: number) => {
  const now = { ...restDockMotion(), shutter, trailerDoors };
  easeDockDoors('shipping', now, seconds);
  return now;
};
const was = artTerm('endCars').value;
afterEach(() => {
  positionRegistry.unregister('forklift-1');
  artTerm('endCars').value = was;
});

it('raises the door off a forklift in the doorway, and lets it down once it has gone', () => {
  artTerm('endCars').value = 1;
  show(1, 0, 0);
  positionRegistry.register('forklift-1', 0.3, 47.6, 0, 1, true, 0);
  for (let t = 0; t < 4; t += DT) expect(show(1 - t / 4, 0, DT).shutter).toBe(1);
  // Beside the opening, or back in the hall, it holds nothing up.
  positionRegistry.register('forklift-1', 0, 44, 0, 1, false, 0);
  let least = 1;
  for (let t = 0; t < 3; t += DT) {
    const { shutter } = show(0, 0, DT);
    expect(least - shutter).toBeLessThan(0.02);
    least = shutter;
  }
  expect(least).toBe(0);
});

it('shuts a trailer’s doors over a second when the visit is cut short', () => {
  artTerm('endCars').value = 1;
  show(1, TRAILER_DOORS_WIDE, 0);
  show(1, TRAILER_DOORS_WIDE, DT);
  expect(show(0, 0, DT).trailerDoors).toBeGreaterThan(TRAILER_DOORS_WIDE * 0.95);
  let seconds = 0;
  while (show(0, 0, DT).trailerDoors > 0) seconds += DT;
  expect(seconds).toBeGreaterThan(0.8);
  expect(seconds).toBeLessThan(1.3);
});

it('leaves the visit’s own look alone when it is off', () => {
  artTerm('endCars').value = 0;
  show(1, 1, DT);
  expect(show(0, 0, DT)).toEqual(restDockMotion());
});
