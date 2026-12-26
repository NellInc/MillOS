import { describe, expect, it } from 'vitest';
import { firstDeliveryStage, firstTruckOptions, guessHeld } from './firstDeliveryStages';

const order = (shippedKg = 0, manifestIds: string[] = []) => ({
  requiredKg: 6000,
  shippedKg,
  manifestIds,
});
const lesson = { view: 'Milling' as const, inspect: true as const, detail: '' };
const running = { view: 'Milling' as const, detail: '' };

describe('the first card asks one thing at a time', () => {
  it('teaches the inspection before it asks for a guess', () => {
    expect(firstDeliveryStage(lesson, order(), 5000, undefined)).toBe('inspect');
    expect(firstDeliveryStage(running, order(), 5000, undefined)).toBe('guess');
  });

  it('asks once: an answer and a skip both move on', () => {
    expect(firstDeliveryStage(running, order(), 5000, 5000)).toBe('wait');
    expect(firstDeliveryStage(running, order(), 5000, null)).toBe('wait');
  });

  it('asks nothing it could not settle: no truck limit, no question', () => {
    expect(firstDeliveryStage(running, order(), 0, undefined)).toBe('wait');
  });

  it('goes to the verdict once a truck has left, asked or not', () => {
    for (const guess of [undefined, null, 3000])
      expect(firstDeliveryStage(running, order(5000, ['a']), 5000, guess)).toBe('gone');
  });

  it('lets a repair, a quality hold or another order come first', () => {
    expect(firstDeliveryStage({ detail: 'x' }, order(), 5000, undefined)).toBe('stopped');
    expect(firstDeliveryStage({ ...running, quality: true }, order(5000, ['a']), 5000, 5000)).toBe(
      'stopped'
    );
  });
});

it('offers half the order, a full truck and the whole order, never one twice', () => {
  expect(firstTruckOptions(6000, 5000)).toEqual([3000, 5000, 6000]);
  expect(firstTruckOptions(4000, 5000)).toEqual([2000, 4000]);
});

it('allows a guess a few bags either way, and nothing that prints as the same figure', () => {
  expect(guessHeld(5000, 5000, 6000)).toBe(true);
  expect(guessHeld(5000, 4925, 6000)).toBe(true);
  expect(guessHeld(5000, 4000, 6000)).toBe(false);
  expect(guessHeld(6000, 5000, 6000)).toBe(false);
});
