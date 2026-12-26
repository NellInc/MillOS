import { describe, expect, it } from 'vitest';
import {
  createPresentedClock,
  createSmoothHour,
  stepPresentedClock,
  stepSmoothHour,
} from '../presentedClock';

const TICK = (0.5 * 30) / 3600;
const start = () => ({
  gameDay: 0,
  gameTime: 13.9,
  gameSpeed: 30,
  emergencyActive: false,
  emergencyDrillMode: false,
  isTabVisible: true,
});

describe('a clock that stops in the tick that moved it', () => {
  it('is no jump of the hour: the cars on the road stay where they are', () => {
    const now = start();
    const clock = createPresentedClock(now.gameTime);
    for (let i = 0; i < 5; i++) stepPresentedClock(clock, now, 1 / 60);
    // "Stop after this shift": the plant's tick moves the hour and holds the clock at its end.
    now.gameTime += TICK;
    now.gameSpeed = 0;
    stepPresentedClock(clock, now, 1 / 60);
    expect(clock.cut).toBe(false);
    expect(clock.elapsed).toBe(0);
    expect(clock.hour).toBeCloseTo(now.gameTime, 10);
    // An hour chosen while the clock is held is one, however near it is.
    now.gameTime += TICK;
    stepPresentedClock(clock, now, 1 / 60);
    expect(clock.cut).toBe(true);
  });

  it('is still a jump when the hour went further than a tick', () => {
    const now = start();
    const clock = createPresentedClock(now.gameTime);
    stepPresentedClock(clock, now, 1 / 60);
    now.gameTime += 0.1;
    now.gameSpeed = 0;
    stepPresentedClock(clock, now, 1 / 60);
    expect(clock.cut).toBe(true);
  });
});

it('gives sky and smoke an hour that runs through midnight and a drill, and stops without a leap', () => {
  const now = { ...start(), gameTime: 24 - 5 * TICK, emergencyDrillMode: true };
  const clock = createSmoothHour();
  const world = () => now.gameDay * 24 + now.gameTime;
  let last = stepSmoothHour(clock, now, 1 / 60);
  for (let i = 0; i < 300; i++) {
    if (i % 30 === 0) now.gameTime += TICK;
    if (now.gameTime >= 24) {
      now.gameTime -= 24;
      now.gameDay += 1;
    }
    const hour = stepSmoothHour(clock, now, 1 / 60);
    expect(hour - last).toBeGreaterThan(0);
    expect(hour - last).toBeLessThan(TICK / 20);
    last = hour;
  }
  expect(now.gameDay).toBe(1);
  now.gameTime += TICK;
  now.gameSpeed = 0;
  expect(stepSmoothHour(clock, now, 1 / 60)).toBe(last);
  // Six pictures a second: the hour keeps up all the same.
  now.gameSpeed = 120;
  for (let i = 0; i < 200; i++) {
    now.gameTime += 120 / 6 / 3600;
    expect(world() - stepSmoothHour(clock, now, 1 / 6)).toBeLessThan(0.041);
  }
});
