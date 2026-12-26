import { describe, expect, it } from 'vitest';
import { blinkAt } from '../../components/models/strains/blink';
import { BROODY, createChicks, settleChicks, stepChicks } from '../chicks';
import {
  createFarm,
  FARM_STEP,
  farmHabits,
  HEN_RAMP,
  settleFarm,
  stepFarm,
  type FarmVisitor,
} from '../farmDay';
import { createYoung, settleYoung, stepYoung, YOUNG } from '../farmYoung';

/** The farm with its young, lived from `hour` on, a callback after every frame. */
function live(
  hour: number,
  seconds: number,
  each: (t: number) => void = () => {},
  visitors: (t: number) => FarmVisitor[] = () => []
) {
  const farm = createFarm();
  const young = createYoung(farm);
  const chicks = createChicks();
  settleFarm(farm, hour, 'clear');
  settleYoung(farm, young);
  settleChicks(farm, chicks);
  const run = () => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      const before = farm.time;
      const seen = visitors(t);
      stepFarm(farm, 1 / 30, hour + (t * 30) / 3600, 'clear', seen);
      const steps = Math.round((farm.time - before) / FARM_STEP);
      stepYoung(farm, young, steps, seen);
      stepChicks(farm, chicks, steps);
      each(t);
    }
  };
  return { farm, young, chicks, run };
}

describe('the young of the farm', () => {
  it('keep by their mothers, clear of them and of each other', () => {
    let far = 0,
      close = Infinity,
      late = 0,
      frames = 0;
    const day = live(8, 600, () => {
      for (const y of day.young) {
        const mother = day.farm.herds[y.body.kind][y.mother];
        const away = Math.hypot(y.body.x - mother.x, y.body.z - mother.z);
        const { half } = farmHabits(y.body.kind);
        far = Math.max(far, away - half);
        late += away - half > 1.6 ? 1 : 0;
        frames += 1;
        close = Math.min(close, away);
      }
    });
    day.run();
    expect(close).toBeGreaterThan(0.2);
    expect(far).toBeLessThan(5);
    expect(late / frames).toBeLessThan(0.1);
  });

  it('leave the day of the grown ones as it was', () => {
    const day = live(10, 240);
    day.run();
    const alone = createFarm();
    settleFarm(alone, 10, 'clear');
    for (let t = 0; t < 240; t += 1 / 30)
      stepFarm(alone, 1 / 30, 10 + (t * 30) / 3600, 'clear', []);
    expect(day.farm.herds.cow).toEqual(alone.herds.cow);
    expect(day.farm.herds.pig).toEqual(alone.herds.pig);
  });

  it('lie down at their mothers’ sides at night', () => {
    const { farm, young } = live(23, 0);
    for (const y of young) expect(y.body.down).toBe(farm.herds[y.body.kind][y.mother].down);
    expect(young[0].body.down).toBe(1);
  });

  it('are smaller than any grown one, and are left out where a mother is not at home', () => {
    expect(Math.max(...YOUNG.map((y) => y.scale))).toBeLessThan(0.7);
    const farm = createFarm();
    farm.herds.sheep.length = 0;
    expect(createYoung(farm).map((y) => y.body.kind)).toEqual(['cow', 'pig', 'pig', 'pig']);
  });

  it('follow the hen in at dusk and out in the morning', () => {
    const dusk = live(17.5, 1500);
    dusk.run();
    expect(dusk.farm.herds.hen[BROODY].hidden).toBe(true);
    expect(dusk.chicks.map((c) => c.hidden)).toEqual(Array(5).fill(true));
    const dawn = live(5, 1500);
    dawn.run();
    const hen = dawn.farm.herds.hen[BROODY];
    for (const c of dawn.chicks) {
      expect(c.hidden).toBe(false);
      expect(c.x).toBeGreaterThan(HEN_RAMP.foot);
      expect(Math.hypot(c.x - hen.x, c.z - hen.z)).toBeLessThan(1.5);
    }
    // Fifty minutes of farm life: some seconds of work on a busy machine.
  }, 30_000);
});

describe('a blink', () => {
  it('shuts the eye fully, soon opens it, and comes every few seconds', () => {
    let shut = 0,
      blinks = 0,
      was = 0;
    for (let t = 0; t < 120; t += 0.01) {
      const now = blinkAt(t, 301);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(1);
      if (now > 0.98 && was <= 0.98) blinks += 1;
      if (now > 0) shut += 0.01;
      was = now;
    }
    expect(blinks).toBeGreaterThan(18);
    expect(blinks).toBeLessThan(50);
    expect(shut / 120).toBeLessThan(0.17);
  });
});
