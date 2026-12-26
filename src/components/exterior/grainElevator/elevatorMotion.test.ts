import { describe, expect, it } from 'vitest';
import {
  BUCKETS,
  fullBuckets,
  LIFT_METRES,
  restElevator,
  stepElevator,
  strandShift,
  TROUGH_SECONDS,
} from './elevatorMotion';

/** A pit that holds wheat from `from` to `to`, read ten times a second. */
const play = (seconds: number, from = 2, to = 27, step = 0.1) => {
  const now = restElevator();
  const seen: { at: number; travel: number; run: number; first: number; count: number }[] = [];
  const full = { first: 0, count: 0 };
  for (let i = 1; i * step <= seconds; i += 1) {
    const at = i * step;
    const fed = at > from && at < to;
    stepElevator(now, { seconds: at, pit: fed ? 0.5 : 0, belt: fed ? 1 : 0 });
    fullBuckets(now, full);
    seen.push({ at, travel: now.travel, run: now.run, ...full });
  }
  return { now, seen };
};

describe('the elevator’s belt', () => {
  it('stands still until the pit is fed, and again once the last full bucket is over', () => {
    const { seen } = play(120);
    expect(seen.filter((s) => s.at <= 2).every((s) => s.travel === 0)).toBe(true);
    const last = seen[seen.length - 1];
    expect(last.run).toBe(0);
    expect(last.count).toBe(0);
    const still = seen.filter((s) => s.at > 70);
    expect(new Set(still.map((s) => s.travel)).size).toBe(1);
  });

  it('runs one way, and never faster than its speed', () => {
    const { seen } = play(120);
    for (let i = 1; i < seen.length; i += 1) {
      const went = seen[i].travel - seen[i - 1].travel;
      expect(went).toBeGreaterThanOrEqual(0);
      expect(went).toBeLessThanOrEqual(BUCKETS.speed * 0.1 + 1e-9);
    }
  });

  it('sends empty buckets up first, then full ones from the bottom, and clears the leg', () => {
    const { seen } = play(120);
    const starts = seen.find((s) => s.travel > 0)!.at;
    const wheat = seen.find((s) => s.count > 0)!;
    expect(wheat.at - starts).toBeGreaterThan(TROUGH_SECONDS - 0.5);
    expect(wheat.first).toBe(0);
    const top = seen.find((s) => s.first + s.count === BUCKETS.count)!;
    expect(top.at).toBeGreaterThan(wheat.at + LIFT_METRES / BUCKETS.speed - 1);
    // The foot of the leg empties before the head does.
    const clearing = seen.filter((s) => s.at > top.at && s.count > 0 && s.first > 0);
    expect(clearing.length).toBeGreaterThan(20);
    for (const s of clearing) expect(s.first + s.count).toBe(BUCKETS.count);
  });

  it('keeps the wheat in the same bucket as it climbs', () => {
    const { seen } = play(30);
    // Height of the topmost full bucket goes up with the belt and nothing else.
    let before: number | undefined;
    for (const [i, s] of seen.entries()) {
      if (s.count === 0 || s.first + s.count >= BUCKETS.count) continue;
      const height = (s.first + s.count - 1) * BUCKETS.pitch + strandShift(s.travel);
      if (before !== undefined)
        expect(height - before).toBeCloseTo(s.travel - seen[i - 1].travel, 6);
      before = height;
    }
    expect(before).toBeGreaterThan(20);
  });

  it('draws the same whatever the frame rate, and starts afresh when the clock goes back', () => {
    const slow = play(40, 2, 27, 0.5).now;
    const quick = play(40, 2, 27, 1 / 64).now;
    expect(Math.abs(slow.travel - quick.travel)).toBeLessThan(1.5);
    stepElevator(slow, { seconds: 0, pit: 0, belt: 0 });
    expect(slow).toEqual(restElevator());
  });
});
