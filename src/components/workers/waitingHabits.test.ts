import { describe, expect, it } from 'vitest';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';
import { createFlourTestState } from './flourTest';
import {
  gazeAt,
  habitAt,
  layHabit,
  legAt,
  ONE_HANDED,
  SITTING,
  STANDING,
  waysOf,
  type Habit,
  type Stance,
} from './waitingHabits';

const IDS = COMMUNITY_ROSTER.map(({ id }) => id);
const STANCES: readonly Stance[] = ['standing', 'sitting', 'wheels', 'cane'];
const now = () => ({ habit: null as Habit | null, second: 0, weight: 0 });

describe('waiting habits', () => {
  it('gives each person two or three of their own, and not one set to all', () => {
    const sets = new Set<string>();
    for (const id of IDS)
      for (const stance of STANCES) {
        const mine = waysOf(id).of[stance];
        expect(mine.length, `${id} ${stance}`).toBeGreaterThanOrEqual(2);
        expect(mine.length).toBeLessThanOrEqual(3);
        if (stance === 'standing')
          sets.add(mine.map((habit) => Object.values(STANDING).indexOf(habit as never)).join());
      }
    expect(Object.keys(STANDING).length).toBeGreaterThanOrEqual(8);
    expect(sets.size).toBeGreaterThan(IDS.length / 2);
  });

  it('never jumps: a habit begins and ends with the hands where they hung', () => {
    const was = now();
    const is = now();
    for (const id of IDS)
      for (const stance of STANCES) {
        const ways = waysOf(id);
        let seen = 0;
        habitAt(ways, stance, 86400, was);
        let leg = legAt(ways, 86400);
        let jump = 0;
        let sway = 0;
        for (let t = 86400; t < 86400 + 240; t += 1 / 20) {
          habitAt(ways, stance, t, is);
          jump = Math.max(jump, Math.abs(is.weight - was.weight));
          // From one to the next only through hanging hands.
          if (is.habit !== was.habit) jump = Math.max(jump, is.weight, was.weight);
          sway = Math.max(sway, Math.abs(legAt(ways, t) - leg));
          leg = legAt(ways, t);
          const turned = Math.abs(gazeAt(ways, t) - gazeAt(ways, t - 1 / 20));
          jump = Math.max(jump, turned / 3.2);
          if (is.weight === 1) seen += 1 / 20;
          Object.assign(was, is);
        }
        expect(jump, `${id} ${stance}`).toBeLessThan(0.05);
        expect(sway).toBeLessThan(0.14);
        // Often enough to be seen, and most of the time only standing there.
        expect(seen, `${id} ${stance}`).toBeGreaterThan(20);
        expect(seen).toBeLessThan(150);
      }
  });

  it('leaves two who sit side by side out of step', () => {
    const bench = ['mill-operator-west', 'mill-engineer', 'mill-quality', 'mill-supervisor'];
    for (let a = 0; a < bench.length; a++)
      for (let b = a + 1; b < bench.length; b++) {
        const one = now();
        const two = now();
        let same = 0;
        for (let t = 0; t < 3600; t += 0.5) {
          habitAt(waysOf(bench[a]), 'sitting', t, one);
          habitAt(waysOf(bench[b]), 'sitting', t, two);
          if (one.habit && one.habit === two.habit && Math.abs(one.second - two.second) < 0.5)
            same += 0.5;
        }
        expect(same).toBeLessThan(120);
      }
  });

  it('puts every hand where an arm goes, and one-handed people use the free one', () => {
    const state = createFlourTestState();
    for (const [habits, shoulder] of [
      [STANDING, 1.38],
      [SITTING, 0.98],
      [ONE_HANDED, 1.38],
    ] as const)
      for (const [name, habit] of Object.entries(habits) as [string, Habit][])
        for (let t = 0; t <= habit.seconds; t += 0.25) {
          layHabit(habit, t, 1, 1, state);
          for (const side of ['left', 'right'] as const) {
            if (!habit[side]) continue;
            const { x, y, z } = state[side];
            const from = side === 'left' ? 0.19 : -0.19;
            // Leaning on the knees brings the shoulders forward by the lean.
            const reach = Math.hypot(
              x - from,
              y - shoulder * Math.cos(state.lean * 0.5),
              z - 0.55 * Math.sin(Math.max(0, state.lean))
            );
            expect(reach, `${name} ${side} ${t.toFixed(1)}`).toBeLessThan(0.67);
          }
        }
    for (const habit of Object.values(ONE_HANDED) as Habit[]) expect(habit.right).toBeUndefined();
    // Nobody in a wheelchair is asked to lean on their knees over the armrests.
    for (const id of IDS) expect(waysOf(id).of.wheels).not.toContain(SITTING.forward);
  });
});
