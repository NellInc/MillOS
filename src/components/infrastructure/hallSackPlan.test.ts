import { describe, expect, it } from 'vitest';
import { HALL_SACK_STACKS } from './hallDressingLayout';
import { FLOOR_CRAFT_LOADS, HALL_STACK_STOCK, hallLoads } from './hallSackPlan';

const deep = (sacks: number) => Math.ceil(sacks / 2);

describe('what stands on the hall pallets (B2)', () => {
  it('plans every pallet place, and none that has gone', () => {
    expect(Object.keys(HALL_STACK_STOCK).sort()).toEqual(
      HALL_SACK_STACKS.map(({ id }) => id).sort()
    );
  });

  it('never stands higher than its place was laid out for', () => {
    for (const { id, courses } of HALL_SACK_STACKS) {
      const stock = HALL_STACK_STOCK[id];
      if ('empty' in stock) {
        expect(stock.empty, id).toBeGreaterThan(0);
        expect(stock.empty * 0.168, id).toBeLessThan(0.168 + courses * 0.252 + 0.1);
      } else {
        expect(stock.sacks, id).toBeGreaterThan(0);
        expect(deep(stock.sacks), id).toBeLessThanOrEqual(courses);
      }
    }
  });

  it('stores four kinds, part loads, odd sacks and empty pallets', () => {
    const loads = hallLoads();
    const kinds = new Set(loads.map(({ stock }) => ('empty' in stock ? 'empty' : stock.product)));
    expect([...kinds].sort()).toEqual(['bran', 'community', 'cornmeal', 'empty', 'strong']);
    const sacks = loads.flatMap(({ stock }) => ('empty' in stock ? [] : [stock.sacks]));
    expect(sacks.filter((count) => count < 12).length).toBeGreaterThan(sacks.length / 3);
    expect(sacks.some((count) => count % 2 === 1)).toBe(true);
  });

  it('stands an upper load on the courses of the one below', () => {
    for (const load of FLOOR_CRAFT_LOADS.filter(({ baseY }) => baseY > 0)) {
      const below = FLOOR_CRAFT_LOADS.find(
        ({ x, z, baseY }) => baseY === 0 && x === load.x && z === load.z
      );
      expect(
        below && 'sacks' in below.stock && 0.168 + deep(below.stock.sacks) * 0.252
      ).toBeCloseTo(load.baseY, 6);
    }
  });
});
