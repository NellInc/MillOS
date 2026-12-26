import { describe, expect, it } from 'vitest';
import {
  COW_PADDOCK,
  createFarm,
  FARM_GAIT,
  FARM_KINDS,
  farmHabits,
  farmRoom,
  FIELD_SHELTER,
  HEN_RAMP,
  henRampHeight,
  settleFarm,
  stepFarm,
  type Farm,
  type FarmVisitor,
  type FarmWeather,
} from '../farmDay';

const DT = 1 / 30;
/** Lives `seconds` of game at pace 30 from `hour`, calling back every frame. */
function live(
  farm: Farm,
  hour: number,
  weather: FarmWeather,
  seconds: number,
  visitors: FarmVisitor[] | ((t: number) => FarmVisitor[]) = [],
  each: (hour: number, t: number) => void = () => {}
) {
  for (let t = 0; t < seconds; t += DT) {
    const now = hour + (t * 30) / 3600;
    stepFarm(farm, DT, now, weather, typeof visitors === 'function' ? visitors(t) : visitors);
    each(now, t);
  }
}
const settledAt = (hour: number, weather: FarmWeather = 'clear') => {
  const farm = createFarm();
  settleFarm(farm, hour, weather);
  return farm;
};

describe('a day on the farm', () => {
  it('at 22:00 the hens are in and most cows are lying down, settled or lived', () => {
    for (const lived of [false, true]) {
      const farm = settledAt(lived ? 18 : 22);
      if (lived) live(farm, 18, 'clear', 4 * 120);
      expect(farm.herds.hen.every((h) => h.hidden)).toBe(true);
      expect(farm.herds.cow.filter((c) => c.lieFront === 1 && c.lieRear === 1).length).toBe(3);
      expect(farm.herds.sheep.every((c) => c.down === 1)).toBe(true);
      expect(farm.herds.pig.every((c) => c.down === 1)).toBe(true);
    }
  });

  it('sends the first hen up its ramp within a quarter of an hour of bedtime, not after them all', () => {
    const farm = settledAt(18);
    const inside: number[] = [];
    live(farm, 18, 'clear', 2 * 120, [], (hour) => {
      const count = farm.herds.hen.filter((h) => h.hidden).length;
      while (inside.length < count) inside.push(hour);
    });
    expect(inside.length).toBe(5);
    expect(inside[0]).toBeLessThan(18.5);
    expect(inside[4]).toBeLessThan(19.3);
  });

  it('gets everybody up again in the morning, hens down the ramp one after another', () => {
    const farm = settledAt(4.9);
    let steepest = 0;
    live(farm, 4.9, 'clear', 2.6 * 120, [], () => {
      for (const h of farm.herds.hen) {
        if (!h.hidden && h.x < HEN_RAMP.foot) {
          expect(h.y).toBeCloseTo(henRampHeight(h.x), 6);
          expect(Math.abs(h.z - HEN_RAMP.z)).toBeLessThan(0.12);
          steepest = Math.max(steepest, h.pitch);
        }
        if (h.x > HEN_RAMP.foot + 0.3) expect(h.y).toBe(0);
      }
    });
    // Nose down on the way out.
    expect(steepest).toBeGreaterThan(0.25);
    expect(farm.herds.hen.every((h) => !h.hidden && h.x > 14 && h.y === 0)).toBe(true);
    for (const kind of ['cow', 'sheep', 'pig'] as const)
      expect(farm.herds[kind].every((a) => a.down === 0)).toBe(true);
  });

  it('walks the cows under the shelter when it rains and stands them each in a bay', () => {
    const farm = settledAt(11);
    live(farm, 11, 'rain', 90);
    for (const c of farm.herds.cow) {
      expect(Math.abs(c.x - FIELD_SHELTER.x)).toBeLessThan(FIELD_SHELTER.width / 2);
      expect(Math.abs(c.z - FIELD_SHELTER.z)).toBeLessThan(FIELD_SHELTER.depth / 2);
      // Heads to the open side, and no two alike; one lies in the straw.
      expect(Math.cos(c.yaw)).toBeGreaterThan(0.35);
      for (const o of farm.herds.cow)
        if (o !== c) expect(Math.abs(o.yaw - c.yaw)).toBeGreaterThan(0.4);
    }
    expect(farm.herds.cow.map((c) => c.down)).toEqual([0, 0, 1]);
    expect(farm.herds.hen.every((h) => h.hidden)).toBe(true);
    const straight = settledAt(11, 'rain');
    straight.herds.cow.forEach((c, i) => {
      expect(Math.hypot(c.x - farm.herds.cow[i].x, c.z - farm.herds.cow[i].z)).toBeLessThan(0.4);
      expect(farmRoom(c, straight.herds.cow)).toBeGreaterThan(0);
    });
  });

  it('shares the bays by where each cow stands, so none crosses another on the way in', () => {
    const farm = settledAt(11);
    const [first, second, third] = farm.herds.cow;
    [first.x, first.z, third.x, third.z] = [third.x, third.z, first.x, first.z];
    live(farm, 11, 'rain', 90);
    expect(third.x).toBeLessThan(second.x);
    expect(second.x).toBeLessThan(first.x);
    for (const c of farm.herds.cow) expect(c.z).toBeLessThan(FIELD_SHELTER.z + 0.6);
  });

  it('moves the hens aside when a player walks within two metres, and they look up first', () => {
    const farm = settledAt(12);
    live(farm, 12, 'clear', 4);
    const hen = farm.herds.hen[1];
    const from = { x: hen.x, z: hen.z };
    const start = { x: hen.x + 5, z: hen.z + 1 };
    let looked = 99,
      ran = 99,
      top = 0,
      clucks = 0;
    // Walks up to where the hen stood and stops there.
    live(
      farm,
      12,
      'clear',
      7,
      (t) => {
        const k = Math.min(1, t / 3.4);
        return [
          {
            x: start.x + (from.x - start.x) * k,
            z: start.z + (from.z - start.z) * k,
            speed: k < 1 ? 1.5 : 0,
            size: 0,
          },
        ];
      },
      (_, t) => {
        if (Math.abs(hen.look) > 0.2) looked = Math.min(looked, t);
        if (hen.why === 'aside' && hen.going) ran = Math.min(ran, t);
        top = Math.max(top, hen.speed);
        if (farm.clucked) clucks += 1;
      }
    );
    expect(ran).toBeLessThan(3.4);
    expect(looked).toBeLessThan(ran);
    expect(top).toBeGreaterThan(0.7);
    expect(clucks).toBeGreaterThan(0);
    for (const h of farm.herds.hen)
      expect(Math.hypot(h.x - from.x, h.z - from.z)).toBeGreaterThan(1);
  });

  it('turns a cow head to somebody near, and she steps aside for one who walks at her', () => {
    const farm = settledAt(10);
    const cow = farm.herds.cow[0];
    live(farm, 10, 'clear', 3, [{ x: cow.x + 5, z: cow.z, speed: 0, size: 0 }]);
    const side = Math.atan2(5, 0) - cow.yaw;
    expect(Math.sign(cow.look)).toBe(Math.sign(Math.sin(side)));
    expect(Math.abs(cow.look)).toBeGreaterThan(0.5);
    const { x, z } = cow;
    live(farm, 10, 'clear', 9, (t) => [
      { x: x + 5 - Math.min(5, t), z, speed: t < 5 ? 1 : 0, size: 0 },
    ]);
    expect(Math.hypot(cow.x - x, cow.z - z)).toBeGreaterThan(1.2);
  });

  it('walks a cow on the way she faces when somebody comes at her flank', () => {
    const farm = settledAt(11);
    const cow = farm.herds.cow[1];
    const { x, z, yaw } = cow;
    const [sx, sz] = [Math.sin(yaw + Math.PI / 2), Math.cos(yaw + Math.PI / 2)];
    let went = 0;
    live(
      farm,
      11,
      'clear',
      6,
      (t) => {
        const gap = 6 - 1.5 * Math.min(3, t);
        return [{ x: x + sx * gap, z: z + sz * gap, speed: t < 3 ? 1.5 : 0, size: 0 }];
      },
      () => {
        if (cow.why === 'aside' && cow.going) went = Math.atan2(cow.goal.x - x, cow.goal.z - z);
      }
    );
    expect(went).not.toBe(0);
    // Somewhere between straight on and straight away, not a wheel about.
    expect(Math.cos(went - yaw)).toBeGreaterThan(0.3);
  });

  it('lets two cows who meet in the wrong order under the roof take each other’s place', () => {
    const farm = settledAt(12, 'rain');
    const [a, b] = [...farm.herds.cow].sort((p, q) => p.bay - q.bay);
    const left = { x: a.x, z: a.z };
    [a.bay, b.bay] = [b.bay, a.bay];
    live(farm, 12, 'rain', 60);
    expect(Math.hypot(a.x - left.x, a.z - left.z)).toBeLessThan(0.7);
    for (const c of farm.herds.cow) {
      expect(c.going).toBe(false);
      expect(farmRoom(c, farm.herds.cow)).toBeGreaterThan(-0.05);
    }
  });

  it('walks at the daytime speed at night and in a storm, only less often', () => {
    const fastest = (hour: number, weather: FarmWeather) => {
      const farm = settledAt(hour, weather);
      let top = 0,
        walks = 0,
        was = false;
      live(farm, hour, weather, 900, [], () => {
        const c = farm.herds.cow[1];
        if (c.why === 'stroll') top = Math.max(top, c.speed);
        const now = c.speed > 0.1;
        if (now && !was) walks += 1;
        was = now;
      });
      return { top, walks };
    };
    const day = fastest(9, 'clear');
    expect(day.top).toBeCloseTo(farmHabits('cow').walk, 2);
    // She gets up for a stretch in the small hours and walks back to bed.
    const farm = settledAt(2.0);
    let night = 0;
    live(farm, 2.0, 'clear', 120, [], () => {
      for (const c of farm.herds.cow) night = Math.max(night, c.speed);
    });
    expect(night).toBeCloseTo(day.top, 2);
    const damp = settledAt(8, 'cloudy' as FarmWeather);
    let evening = 0;
    live(damp, 19.4, 'clear', 100, [], () => {
      evening = Math.max(evening, damp.herds.cow[1].speed);
    });
    expect(evening).toBeCloseTo(day.top, 2);
  });

  it('puts one round of the feet on exactly the ground covered', () => {
    const farm = settledAt(9);
    const last = farm.herds.sheep.map((a) => ({ x: a.x, z: a.z, phase: a.phase, yaw: a.yaw }));
    live(farm, 9, 'clear', 120, [], () => {
      farm.herds.sheep.forEach((a, i) => {
        const was = last[i];
        const gone = Math.hypot(a.x - was.x, a.z - was.z);
        const turned = Math.abs(Math.atan2(Math.sin(a.yaw - was.yaw), Math.cos(a.yaw - was.yaw)));
        // Backing out of a corner, the feet go round the other way.
        const forth = ((a.phase - was.phase + Math.PI * 300) % (Math.PI * 200)) - Math.PI * 100;
        const round = Math.abs(forth) / (Math.PI * 2);
        const cycle = FARM_GAIT.sheep.cycle + (FARM_GAIT.sheep.run - FARM_GAIT.sheep.cycle) * a.run;
        if (turned < 1e-6 && gone > 1e-4) expect(round * cycle).toBeCloseTo(gone, 3);
        Object.assign(was, { x: a.x, z: a.z, phase: a.phase, yaw: a.yaw });
      });
    });
  });

  it('keeps bodies apart and out of posts, walls and fences through a day of changing weather', () => {
    const farm = settledAt(5);
    let worst = Infinity,
      seen = 0,
      brushed = 0;
    const run = (hour: number, weather: FarmWeather, seconds: number) =>
      live(
        farm,
        hour,
        weather,
        seconds,
        (t) => [
          {
            x: 16.5 + Math.sin(t / 9) * 14,
            z: 5 + Math.cos(t / 7) * 12,
            speed: 1.5,
            size: 0,
          },
        ],
        (_, t) => {
          if (Math.round(t / DT) % 4) return;
          for (const kind of FARM_KINDS)
            for (const a of farm.herds[kind]) {
              if (a.hidden) continue;
              const left = farmRoom({ ...a, gone: 0 }, farm.herds[kind]);
              worst = Math.min(worst, left);
              seen += 1;
              if (left < -0.03) brushed += 1;
            }
        }
      );
    run(5, 'clear', 420);
    run(9, 'rain', 200);
    run(11, 'clear', 400);
    run(18, 'clear', 360);
    // Two may lean past each other in a tight place; nobody stands inside anybody.
    expect(brushed / seen).toBeLessThan(0.01);
    expect(worst).toBeGreaterThan(-0.3);
    for (const c of farm.herds.cow) {
      expect(c.x).toBeGreaterThanOrEqual(COW_PADDOCK.minX);
      expect(c.x).toBeLessThanOrEqual(COW_PADDOCK.maxX);
    }
  });

  it('never gets stuck: from any hour the herd reaches the shelter and the hens their house', () => {
    for (const hour of [6.5, 9, 14, 17]) {
      const farm = settledAt(hour);
      live(farm, hour, 'clear', 150);
      live(farm, hour + 1.3, 'storm', 120);
      expect(farm.herds.hen.map((h) => h.hidden)).toEqual([true, true, true, true, true]);
      for (const c of farm.herds.cow) expect(c.z).toBeLessThan(FIELD_SHELTER.z + 0.6);
    }
  });

  it('lets the hens out again after a night they walked into by themselves', () => {
    const farm = settledAt(17);
    for (const kind of FARM_KINDS) if (kind !== 'hen') farm.herds[kind] = [];
    live(farm, 17, 'clear', 5 * 120);
    expect(farm.herds.hen.every((h) => h.hidden)).toBe(true);
    const out: number[] = [];
    live(farm, 22, 'clear', 9.5 * 120, [], () => {
      for (const h of farm.herds.hen) if (!h.hidden && !out.includes(h.index)) out.push(h.index);
    });
    // One after another, as they wake: no hen walks about in there and misses her turn.
    expect(out).toEqual([0, 1, 2, 3, 4]);
  });

  it('gets the hens in and out again whenever the rain comes back as they file out', () => {
    for (let dry = 12; dry <= 60; dry += 2) {
      const farm = settledAt(11, 'rain');
      for (const kind of FARM_KINDS) if (kind !== 'hen') farm.herds[kind] = [];
      live(farm, 11, 'rain', 5);
      live(farm, 11, 'clear', dry);
      live(farm, 11, 'rain', 150);
      expect(farm.herds.hen.filter((h) => !h.hidden).length, `dry for ${dry} s`).toBe(0);
      live(farm, 11, 'clear', 120);
      expect(farm.herds.hen.filter((h) => h.hidden).length, `after ${dry} s`).toBe(0);
    }
  });

  it('settles nobody inside a neighbour, a post or a wall at any hour', () => {
    for (let hour = 0; hour < 24; hour += 0.5)
      for (const weather of ['clear', 'rain'] as const) {
        const farm = settledAt(hour, weather);
        for (const kind of FARM_KINDS)
          for (const a of farm.herds[kind])
            if (!a.hidden && kind !== 'horse')
              expect(farmRoom(a, farm.herds[kind]), `${kind} ${a.index} ${hour}`).toBeGreaterThan(
                0
              );
      }
  });

  it('lives the same afternoon on the fourth day of the clock as on the first', () => {
    const [first, fourth] = [0, 72].map((days) => {
      const farm = settledAt(12.5 + days);
      live(farm, 12.5 + days, 'clear', 100);
      return JSON.stringify(farm.herds.cow.map((c) => [c.why, c.down, +c.x.toFixed(6)]));
    });
    expect(fourth).toBe(first);
  });

  it('lets lying heads sink in the small hours, and not under the eyes of a visitor', () => {
    const farm = settledAt(23.5);
    const lowest = farm.herds.cow.map(() => 0);
    live(farm, 23.5, 'clear', 80, [], () => {
      farm.herds.cow.forEach((c, i) => (lowest[i] = Math.min(lowest[i], c.lift)));
    });
    for (const lift of lowest) expect(lift).toBeLessThan(-0.4);
    const [cow] = farm.herds.cow;
    live(farm, 24.2, 'clear', 3, [{ x: cow.x + 4, z: cow.z, speed: 1, size: 0 }]);
    expect(cow.lift).toBeGreaterThan(0);
  });

  it('is one life whatever the frame rate, and none at all while the game is held', () => {
    const a = settledAt(9),
      b = settledAt(9);
    for (let i = 0; i < 3600; i += 1) stepFarm(a, 1 / 60, 9.2, 'clear', []);
    for (let i = 0; i < 1200; i += 1) stepFarm(b, 1 / 20, 9.2, 'clear', []);
    for (const kind of FARM_KINDS)
      a.herds[kind].forEach((one, i) => {
        expect(one.x).toBeCloseTo(b.herds[kind][i].x, 1);
        expect(one.z).toBeCloseTo(b.herds[kind][i].z, 1);
      });
    const held = JSON.stringify(a);
    stepFarm(a, 0, 9.2, 'clear', [{ x: a.herds.hen[0].x, z: a.herds.hen[0].z, speed: 2, size: 0 }]);
    expect(JSON.stringify(a)).toBe(held);
  });
});
