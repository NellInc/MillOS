import { describe, expect, it } from 'vitest';
import { sampleAtmosphere } from '../../simulation/atmosphere';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { getRiverCenterZ, MILLOS_RIVER_CONFIG } from '../terrain/splatMapGenerator';
import { layOutMist, MIST_CARD_FIELDS, sampleMist } from './dawnMistLayout';
import { createFlockNow, FLOCKS, MOST_BIRDS, sampleFlock } from './hourFlockPaths';

const mist = (hour: number, weather: 'clear' | 'rain' | 'storm' = 'clear') =>
  sampleMist(hour, sampleAtmosphere(1, hour, weather), { amount: 0, lift: 0 });

/** The drifts leave the water's outline and lie a little way out over the grass (finWater). */
const SHORE = 1.21;

describe('the mist (E12)', () => {
  it('lies on the water at six and is gone by eight', () => {
    expect(mist(6).amount).toBeGreaterThan(0.95);
    expect(mist(4).amount).toBe(0);
    for (const hour of [7.5, 8, 12, 18, 22]) expect(mist(hour).amount).toBe(0);
    expect(mist(7).amount).toBeLessThan(mist(6.4).amount);
    expect(mist(7).lift).toBeGreaterThan(mist(6.2).lift);
  });

  it('does not form in rain or a gale', () => {
    expect(mist(6, 'rain').amount).toBeLessThan(0.02);
    expect(mist(6, 'storm').amount).toBeLessThan(0.02);
  });

  it('stands over water, and the half that the low tier draws covers every water', () => {
    const cards = layOutMist();
    const count = cards.length / MIST_CARD_FIELDS;
    const waters = { lake: 0, river: 0, canal: 0, pond: 0 };
    for (let i = 0; i < count; i++) {
      const [x, , z] = cards.subarray(i * MIST_CARD_FIELDS, i * MIST_CARD_FIELDS + 3);
      const lake =
        ((x - LAKE_BASIN.x) / LAKE_BASIN.radiusX) ** 2 +
        ((z - LAKE_BASIN.z) / LAKE_BASIN.radiusZ) ** 2;
      const river = Math.abs(z - getRiverCenterZ(x, MILLOS_RIVER_CONFIG));
      const kind =
        lake < SHORE ** 2
          ? 'lake'
          : river < 20
            ? 'river'
            : Math.abs(x + 145) < 4
              ? 'canal'
              : Math.hypot(x + 125, z - 105) < 10 * SHORE || Math.hypot(x - 115, z + 80) < 6 * SHORE
                ? 'pond'
                : null;
      expect(kind, `card ${i} at ${x}, ${z}`).not.toBeNull();
      if (kind && i < count >> 1) waters[kind] += 1;
    }
    expect(Math.min(...Object.values(waters))).toBeGreaterThan(4);
    expect(count).toBeLessThan(400);
  });
});

describe('the birds of the hour (E12)', () => {
  it('come one flock at a time, and most hours have none', () => {
    const now = createFlockNow();
    const seen = new Set<string>();
    let empty = 0;
    for (let hour = 0; hour < 24; hour += 0.05) {
      sampleFlock(hour, 30, now);
      if (now.kind) seen.add(now.kind);
      else empty += 1;
      if (now.kind) expect(FLOCKS[now.kind].birds).toBeLessThanOrEqual(MOST_BIRDS);
    }
    expect([...seen].sort()).toEqual(['kite', 'rooks', 'starlings']);
    expect(empty).toBeGreaterThan(360);
  });

  it('never jump: a second of the clock moves a flock no faster than a bird flies', () => {
    const [a, b] = [createFlockNow(), createFlockNow()];
    for (let hour = 6.9; hour < 18.7; hour += 0.01) {
      sampleFlock(hour, hour * 120, a);
      sampleFlock(hour + 1 / 120, hour * 120 + 1, b);
      if (a.kind && a.kind === b.kind && a.share > 0.05 && b.share > 0.05)
        expect(a.centre.distanceTo(b.centre), `${a.kind} at ${hour}`).toBeLessThan(26);
    }
  });

  it('keeps the starlings clear of the clock tower until they drop to the reeds', () => {
    const now = createFlockNow();
    for (let time = 0; time < 400; time += 1) {
      sampleFlock(18.1, time, now);
      expect(now.centre.y).toBeGreaterThan(38);
      expect(now.centre.x).toBeGreaterThan(34);
    }
    sampleFlock(18.6, 50, now);
    expect(Math.hypot(now.centre.x - LAKE_BASIN.x, now.centre.z - LAKE_BASIN.z)).toBeLessThan(22);
  });
});
