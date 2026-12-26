/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url": "http://localhost/?terms=A24,B2,B11,B23,C1,C2,C9"}
 */
import { describe, expect, it } from 'vitest';
import { getShiftForHour } from '../../stores/gameSimulationStore';
import { walkingCollides } from '../../utils/firstPersonSpawn';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { mobilityAidFor } from '../agreedAdjustments';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  sampleCommunityBus,
  sampleCommunityPerson,
} from '../communityLife';
import {
  BOARDS_AT,
  CHANGES,
  GATE,
  WINDOW,
  boarding,
  changeNear,
  createNow,
  journeyOf,
  peopleOf,
  type Walker,
} from './shiftPlan';

const ground = (x: number, z: number) => sampleWalkingGroundHeight(x, z, 128);
const outOf = (change: number) =>
  peopleOf(change).map((who) => ({ who, journey: journeyOf(who, ground), now: createNow() }));
const changes = CHANGES.map((_, change) => outOf(change));
const about = ({ journey, who }: (typeof changes)[number][number], second: number) =>
  second >= journey.from &&
  (second <= journey.until || who.part === 'takes' || who.bay !== undefined);
const crews = (change: number, part: Walker['part']) =>
  new Set(changes[change].filter(({ who }) => who.part === part).map(({ who }) => who.crew));

describe('a change of shift (C9)', () => {
  it('comes when the plant changes its own shift, and gives each crew one way in and one home', () => {
    for (const hour of CHANGES)
      expect(getShiftForHour(hour)).not.toBe(getShiftForHour((hour + 23.9) % 24));
    for (const [change] of CHANGES.entries()) {
      expect(crews(change, 'going')).toEqual(crews((change + 2) % 3, 'coming'));
      expect(crews(change, 'takes')).toEqual(crews(change, 'coming'));
    }
    const near = { change: -1, seconds: 0 };
    expect(changeNear(24.25 - 24, near).change).toBe(2);
    expect(near.seconds).toBeCloseTo(270, 6);
    expect(changeNear(5.75, near)).toEqual({ change: 0, seconds: -30 });
  });

  it('brings five in and lets five out at the front gate within one minute', () => {
    for (const people of changes) {
      const at = (part: Walker['part']) =>
        people
          .filter(({ who }) => who.part === part)
          .map(({ journey }) => journey.crosses(GATE.z, GATE.x)!);
      const [ins, outs] = [at('coming'), at('going')];
      expect([ins.length, outs.length]).toEqual([5, 5]);
      for (const second of [...ins, ...outs]) expect(Math.abs(second)).toBeLessThan(32);
      const all = [...ins, ...outs];
      expect(Math.max(...all) - Math.min(...all)).toBeLessThan(55);
    }
  });

  it('keeps everybody clear of walls and machines, and of one another', () => {
    for (const people of changes) {
      const blocked = new Set<string>();
      const close = new Set<string>();
      for (let s = WINDOW.from; s <= 160; s += 0.25) {
        const there = people.filter((one) => about(one, s));
        for (const one of there) {
          const { x, z } = one.journey.sample(s, one.now).state;
          if (walkingCollides(x, z)) blocked.add(`${one.who.key} ${x.toFixed(1)},${z.toFixed(1)}`);
        }
        for (const [i, a] of there.entries())
          for (const b of there.slice(i + 1)) {
            const [p, q] = [a.now.state, b.now.state];
            // Friends walk shoulder to shoulder, and people pass in the gate.
            const apart = Math.hypot(p.x - q.x, p.z - q.z);
            if (apart < 0.62)
              close.add(`${a.who.key} ${b.who.key} ${s} ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
          }
      }
      expect(blocked.size, [...blocked].join('; ')).toBe(0);
      expect(close.size, [...close].join('; ')).toBe(0);
    }
  });

  it('walks nobody into a colleague of the plant', () => {
    const pose = createCommunityPose();
    const met: string[] = [];
    for (const [change, people] of changes.entries())
      for (let s = WINDOW.from; s <= 200; s += 0.5) {
        const hour = (CHANGES[change] + s / 120 + 24) % 24;
        const there = people.filter((one) => about(one, s));
        for (const one of there) one.journey.sample(s, one.now);
        for (const person of COMMUNITY_ROSTER) {
          sampleCommunityPerson(person, hour, pose);
          if (!pose.visible) continue;
          // D-058: a wide way round whoever is in a wheelchair.
          const room = mobilityAidFor(person.id) === 'wheelchair' ? 0.85 : 0.6;
          for (const { who, now } of there) {
            const away = Math.hypot(now.state.x - pose.position[0], now.state.z - pose.position[2]);
            if (away < room && Math.abs(now.state.y - pose.position[1]) < 1)
              met.push(
                `${who.key} ${person.id} ${s} ${now.state.x.toFixed(1)},${now.state.z.toFixed(1)}`
              );
          }
        }
      }
    expect(met.length, met.join('; ')).toBe(0);
  });

  it('puts the two who wait into the coach while its doors stand open', () => {
    const riders = changes[0].filter(({ who }) => who.bay !== undefined);
    expect(riders).toHaveLength(2);
    for (const { who, journey } of riders) {
      const begins = 6 + BOARDS_AT[who.bay!];
      expect(sampleCommunityBus(begins).doorsOpen).toBe(true);
      expect(journey.until).toBeLessThan((begins - 6) * 120);
      const plan = boarding(who, ground);
      const inside = sampleCommunityBus(begins + plan.seconds / 120);
      expect(inside.doorsOpen && inside.liftHeight).toBe(0);
      const now = createNow();
      plan.sample(plan.seconds, now.state);
      expect(now.state.x).toBeLessThan(26.4);
      const [from, to] = [journey.sample(1e4, createNow()).state, plan.sample(0, now.state)];
      expect(Math.hypot(from.x - to.x, from.z - to.z)).toBeLessThan(0.02);
    }
  });

  it('is the same at a second however the clock came to it', () => {
    const [one] = changes[1].filter(({ who }) => who.part === 'coming');
    const straight = structuredClone(one.journey.sample(3.3, createNow()).state);
    one.journey.sample(-100, one.now);
    one.journey.sample(90, one.now);
    expect(one.journey.sample(3.3, one.now).state).toEqual(straight);
  });
});
