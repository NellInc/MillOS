import { describe, expect, it } from 'vitest';
import {
  AT_REST,
  createSeasonLook,
  sampleSeasonLook,
  sampleTreeLook,
  type SeasonLook,
} from './seasonLook';

const flat = (look: SeasonLook) => [
  look.turn,
  look.bare,
  look.fresh,
  look.bloom,
  look.litter,
  look.daffodils,
  ...look.turf,
  look.straw,
  look.ploughed,
  look.young,
  look.frost,
  look.snow,
];
const tree = (p: number, late: number) =>
  sampleTreeLook(p, late, 1, { turn: 0, density: 0, fresh: 0, bloom: 0 });

describe('the look of the year', () => {
  it('is exactly the old valley in late summer, at every hour and for every kind', () => {
    const rest = flat(createSeasonLook());
    for (const p of [0, 0.03, AT_REST.until, AT_REST.from, 0.95, 0.9999, 1, 3, NaN])
      for (const hour of [0, 7, 12, 22]) {
        const look = sampleSeasonLook(p, hour);
        expect(look.on).toBe(false);
        expect(flat(look)).toEqual(rest);
        for (const late of [0, 0.5, 1])
          expect(tree(p, late)).toEqual({ turn: 0, density: 1, fresh: 0, bloom: 0 });
      }
  });

  it('never jumps, but for the colour of leaves that are all on the ground', () => {
    const step = 1 / 2000;
    for (let p = 0; p < 1; p += step) {
      const a = flat(sampleSeasonLook(p, 8)),
        b = flat(sampleSeasonLook(p + step, 8));
      a.forEach((value, i) => {
        // turn and fresh change hands at midwinter, when nothing is in leaf.
        if (i === 0 || i === 2) return;
        expect(Math.abs(value - b[i])).toBeLessThan(0.05);
      });
    }
    expect(sampleSeasonLook(0.5, 8).bare).toBe(1);
    expect(tree(0.5, 0).density).toBe(0);
    expect(tree(0.5, 1).density).toBe(0);
  });

  it('puts each thing in its own season', () => {
    const autumn = sampleSeasonLook(0.225, 12),
      winter = sampleSeasonLook(0.45, 8),
      spring = sampleSeasonLook(0.715, 12);
    expect(autumn.turn).toBe(1);
    expect(autumn.litter).toBeGreaterThan(0.7);
    expect(autumn.snow + autumn.bloom + autumn.frost).toBe(0);
    expect(winter.bare).toBe(1);
    expect(winter.snow).toBeGreaterThan(0.4);
    expect(winter.litter + winter.bloom + winter.daffodils).toBe(0);
    expect(spring.bloom).toBe(1);
    expect(spring.daffodils).toBe(1);
    expect(spring.snow + spring.litter + spring.frost).toBe(0);
    // The morning's rime is still there at noon, about half of it.
    const noon = sampleSeasonLook(0.45, 12).frost / winter.frost;
    expect(noon).toBeGreaterThan(0.4);
    expect(noon).toBeLessThan(0.7);
    // Birch before oak, both ways.
    expect(tree(0.21, 0).turn).toBeGreaterThan(tree(0.21, 1).turn);
    expect(tree(0.68, 0).density).toBeGreaterThan(tree(0.68, 1).density);
  });
});
