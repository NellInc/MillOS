// @vitest-environment node
import { it, expect } from 'vitest';
import {
  COMMUNITY_ROSTER,
  shuttleCrossing,
  sampleCommunityBus,
  WALK_HOURS_PER_METRE,
} from '../../simulation/communityLife';
import { COACH_PHASE, createWorkerGesture, passengerGesture } from './workerPose';

it('reacts to actual east-shift crossings, including the relief chair, on the delayed service clock', () => {
  const riders = COMMUNITY_ROSTER.filter((p) => p.shuttle && p.day);
  expect(riders.some((p) => p.mobility === 'wheelchair')).toBe(true);
  for (const person of riders) {
    for (const h of [person.day!.open, person.day!.close]) {
      expect(sampleCommunityBus(h).doorsOpen).toBe(true);
      expect(shuttleCrossing(h)).toBeCloseTo(1, 8);
    }
  }
  expect(shuttleCrossing(2)).toBe(0);
  expect(shuttleCrossing(15.72 + 4 * WALK_HOURS_PER_METRE)).toBe(0);
});
it('leads an answering glance across the aisle, yielding to the door', () => {
  const read = (side: number, beat: number, door = 0) => {
    const g = createWorkerGesture();
    const t = beat + (side > 0 ? COACH_PHASE.post - COACH_PHASE.reader : 0);
    const smile = passengerGesture(g, { side, bend: 0, brake: 0, door }, t);
    return { g, smile };
  };
  expect(read(-1, 8.45).smile).toBeGreaterThan(read(1, 8.45).smile);
  expect(read(1, 9.12).g.lookPitch).toBeGreaterThan(0.12);
  expect(read(1, 9.12, 1).smile).toBe(0.66);
  expect(read(1, 9.12, 1).g.lookPitch).toBeCloseTo(0.085);
  expect(read(-1, 9.12).g.lookYaw).toBeCloseTo(-read(1, 9.12).g.lookYaw, 7);
});
