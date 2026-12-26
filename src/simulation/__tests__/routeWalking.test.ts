/** Everybody's day on foot with C2 on: the timetable, the boots and the company kept. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { artTerm } from '../../runtime/artSwitches';
import {
  COMMUNITY_ROSTER,
  communityStillHour,
  createCommunityPose,
  routineDuration,
  sampleCommunityPerson,
  STANDARD_HOURS_PER_REAL_SECOND,
  type CommunityPerson,
  type CommunityPose,
} from '../communityLife';
import { turnBetween } from '../footsteps';
import { plannedTrips } from '../routeWalking';

const C2 = artTerm('C2');
const before = C2.value;
beforeAll(() => void (C2.value = 1));
afterAll(() => void (C2.value = before));

const onFoot = COMMUNITY_ROSTER.filter(
  ({ role, district, id }) => role !== 'Cyclist' && district !== 'bus' && id !== 'village-courier'
);
/** The hours in which a person's whole round is seen. */
const span = (person: CommunityPerson): [number, number] =>
  person.day ? [person.day.open, person.day.close] : [8, 8 + routineDuration(person)];
const at = (person: CommunityPerson, hour: number, pose = createCommunityPose()) =>
  sampleCommunityPerson(person, hour, pose);
const plain = (person: CommunityPerson, hour: number) => {
  C2.value = 0;
  const pose = at(person, hour);
  C2.value = 1;
  return pose;
};
const kept = (pose: CommunityPose) => JSON.stringify(pose);

describe('a day on foot', () => {
  it('walks somebody', () => {
    expect(onFoot.length).toBeGreaterThan(18);
    expect(onFoot.some((person) => at(person, 10.2).steps)).toBe(true);
  });

  it('borrows no more than each stop has', () => {
    for (const person of onFoot)
      for (const { plan, dwell, borrowed } of plannedTrips(
        person,
        person.stops,
        person.district !== 'commute'
      )) {
        if (dwell > 0) expect(borrowed, person.id).toBeLessThan(dwell - 0.5);
        expect(plan.early, person.id).toBeGreaterThanOrEqual(0);
        expect(plan.late, person.id).toBeGreaterThanOrEqual(0);
        expect(plan.early + plan.late, person.id).toBeLessThan(6);
      }
  });

  it('keeps every stop’s hours, and is never far from where the timetable has them', () => {
    for (const person of onFoot) {
      const [from, to] = span(person);
      let worst = 0;
      const pose = createCommunityPose();
      for (let hour = from + 1e-6; hour < to; hour += 0.004) {
        at(person, hour, pose);
        const old = plain(person, hour);
        // Stopping at a door, or setting off from one, takes them a moment more.
        if (pose.visible !== old.visible) {
          const moment = 1.2 * STANDARD_HOURS_PER_REAL_SECOND;
          const near = [hour - moment, hour + moment].map((h) => plain(person, h).visible);
          expect(near, `${person.id} at ${hour}`).toContain(pose.visible);
          continue;
        }
        const off = Math.hypot(
          pose.position[0] - old.position[0],
          pose.position[2] - old.position[2]
        );
        worst = Math.max(worst, off);
        // At work, at rest or walking for the same reason, but for the turns.
        if (old.activity === 'working' && pose.activity === 'working')
          expect(pose.task).toBe(old.task);
      }
      // A cab waits for its operator, so their bench lends the seconds of both turns.
      // A lap that turns back on itself has no stop there: its next dwell lends them.
      const late = /^mill-(forklift|.*round$|.*relief$)/.test(person.id);
      expect(worst, person.id).toBeLessThan(late ? 2.7 : 1);
    }
  });

  it('never slides a boot that is down, jumps, or spins', { timeout: 120_000 }, () => {
    const dt = 1 / 30;
    const riders = COMMUNITY_ROSTER.filter(({ district }) => district === 'bus');
    expect(riders.length).toBe(2);
    for (const person of [...onFoot, ...riders]) {
      // Two coaches’ worth for the riders: off, to the bench, and aboard again.
      const [from, to] = person.district === 'bus' ? [6, 14] : span(person);
      const pose = createCommunityPose();
      const last = { x: NaN, z: NaN, yaw: 0, feet: [NaN, NaN, NaN, NaN], down: [false, false] };
      let planted = 0;
      for (let hour = from + 1e-7; hour < to; hour += dt * STANDARD_HOURS_PER_REAL_SECOND) {
        at(person, hour, pose);
        if (!pose.visible) {
          last.x = NaN;
          last.down = [false, false];
          continue;
        }
        const [x, , z] = pose.position;
        if (!Number.isNaN(last.x)) {
          const where = `${person.id} at ${hour.toFixed(4)}`;
          expect(Math.hypot(x - last.x, z - last.z) / dt, where).toBeLessThan(2.1);
          expect(Math.abs(turnBetween(last.yaw, pose.rotation)) / dt, where).toBeLessThan(4.6);
        }
        last.x = x;
        last.z = z;
        last.yaw = pose.rotation;
        const { steps } = pose;
        for (const i of [0, 1]) {
          const foot = steps?.feet[i];
          const down = !!foot && foot.swing === 0;
          if (down) planted += 1;
          if (down && last.down[i])
            expect(
              Math.hypot(foot.x - last.feet[i * 2], foot.z - last.feet[i * 2 + 1]),
              `${person.id} ${hour}`
            ).toBeLessThan(1e-6);
          last.down[i] = down;
          if (foot) [last.feet[i * 2], last.feet[i * 2 + 1]] = [foot.x, foot.z];
        }
      }
      if (person.mobility !== 'wheelchair') expect(planted, person.id).toBeGreaterThan(100);
    }
  });

  it('shows the same body forward, backward and straight there', () => {
    for (const person of onFoot) {
      const [from, to] = span(person);
      const hours = Array.from({ length: 160 }, (_, i) => from + ((i + 0.37) * (to - from)) / 160);
      const pose = createCommunityPose();
      const forward = hours.map((hour) => kept(at(person, hour, pose)));
      const back = [...hours].reverse().map((hour) => kept(at(person, hour, pose)));
      expect(back.reverse(), person.id).toEqual(forward);
      expect(hours.map((hour) => kept(at(person, hour)))).toEqual(forward);
    }
  });

  it('cuts from stop to stop under reduced motion', () => {
    for (const person of onFoot) {
      const [from, to] = span(person);
      let moments = 0;
      let last = NaN;
      for (let hour = from + 1e-4; hour < to; hour += 0.002) {
        const still = communityStillHour(person, hour);
        expect(still, person.id).toBeLessThanOrEqual(hour);
        const pose = at(person, still);
        if (at(person, hour).activity !== 'walking') continue;
        expect(pose.steps?.stepping ?? false, `${person.id} ${hour}`).toBe(false);
        if (Math.abs(still - last) > 1e-6) moments += 1;
        last = still;
      }
      // One held moment for each trip, not one for each frame.
      const rounds = Math.ceil((to - from) / routineDuration(person)) + 1;
      expect(moments, person.id).toBeLessThanOrEqual(person.stops.length * rounds);
    }
  });
});
