// @vitest-environment node
import { expect, it } from 'vitest';
import {
  BUS_DOORS_OPEN,
  COMMUNITY_ROSTER,
  STANDARD_HOURS_PER_REAL_SECOND,
  placeShuttleRider,
  sampleCommunityBus,
  sampleCommunityPerson,
  scheduledBell,
} from '../../simulation/communityLife';
import { coachCabin, setSaloonClock, setStopLamp } from '../scenery/CoachCabin';

it('one seated regular calls from either aisle side, leaving the lift user undisturbed', () => {
  for (const [start, side] of [
    [6, -1],
    [10, 1],
    [14, -1],
    [18, 0],
  ]) {
    const at = (lead: number) => start + BUS_DOORS_OPEN - lead * STANDARD_HOURS_PER_REAL_SECOND;
    const h = at(9),
      bus = sampleCommunityBus(h);
    const callers = [];
    for (const person of COMMUNITY_ROSTER) {
      const pose = sampleCommunityPerson(person, h);
      if (!placeShuttleRider(person, h, bus, pose)) continue;
      if (pose.bellReach) {
        expect(person.mobility).not.toBe('wheelchair');
        expect(pose.coachStep).toBe(1);
        expect(pose.bellReach).toBe(1);
        callers.push(pose.coachSide);
      }
      placeShuttleRider(person, h, bus, pose, true);
      expect(pose.bellReach).toBe(0);
    }
    expect(callers).toEqual(side ? [side] : []);
    expect([10, 9, 7, 0].map((t) => scheduledBell(at(t)))).toEqual([false, !!side, !!side, false]);
  }
});

it('only the request lens changes colour, independently of the saloon clock', () => {
  const { mount } = coachCabin();
  const { color, position } = mount.attributes;
  // Check spans, including long rails with both ends outside the lift.
  const index = mount.getIndex()!;
  let intrusions = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (
      Math.max(position.getZ(a), position.getZ(b), position.getZ(c)) < 1.8 ||
      Math.min(position.getZ(a), position.getZ(b), position.getZ(c)) > 3
    )
      continue;
    if (Math.min(position.getY(a), position.getY(b), position.getY(c)) < 2.6) intrusions++;
  }
  expect(intrusions).toBe(0);
  const original = color.array.slice();
  setSaloonClock(mount, 3.5);
  const clock = position.array.slice();
  setStopLamp(mount, true);
  const lit = [];
  for (let i = 0; i < color.count; i++) {
    if (color.getX(i) === original[i * 3]) continue;
    expect(position.getZ(i)).toBeCloseTo(3.809, 5);
    expect(color.getX(i)).toBeGreaterThan(1);
    lit.push(i);
  }
  expect(lit).toHaveLength(4);
  setStopLamp(mount, false);
  expect(color.array).toEqual(original);
  expect(position.array).toEqual(clock);
});
