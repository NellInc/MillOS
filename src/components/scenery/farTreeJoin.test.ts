import { describe, expect, it } from 'vitest';
import { createJoinedFarCloud, createJoinedFarTrunk, joinedFarClumps } from './farTreeJoin';
import { PARK_CROWN_HABITS } from '../exterior/ExteriorVegetation';
import { SPECIES_CROWN_HABITS } from './InstancedFoliage';
import { createFarCloud } from './leafCloud';

const bounds = (g: ReturnType<typeof createFarCloud>) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};
const triangles = (g: ReturnType<typeof createFarCloud>) =>
  (g.index?.count ?? g.getAttribute('position').count) / 3;

describe('far oaks and birches join up (art entry A5)', () => {
  // Old top of each species' far bole, and where the new one closes.
  const boles = { oak: { old: 2.9, reach: 3.6 }, birch: { old: 3.1, reach: 4.1 } };

  it.each(['oak', 'birch'] as const)('%s: the lowest masses stay on the far crown', (species) => {
    const habit = SPECIES_CROWN_HABITS[species];
    const kept = joinedFarClumps(habit.clumps);
    const lowest = [...habit.clumps].sort((a, b) => a.y - b.y).slice(0, 2);
    for (const clump of lowest) expect(kept).toContain(clump);
    expect(kept.length).toBeLessThanOrEqual(Math.ceil(habit.clumps.length * 0.6) + 2);
    expect(new Set(kept).size).toBe(kept.length);
  });

  it.each(['oak', 'birch'] as const)(
    '%s: the bole closes to a point inside the crown',
    (species) => {
      const habit = SPECIES_CROWN_HABITS[species];
      const crown = bounds(createJoinedFarCloud(habit));
      const profile = [
        [0, -1.4],
        [0.24, -1.4],
        [0.2, -1.2],
        [0.17, -1],
        [0.14, 1.45],
        [0, 1.45],
      ] as const;
      const { reach } = boles[species];
      const trunk = createJoinedFarTrunk(profile, 3, reach);
      const top = bounds(trunk).max.y;
      expect(top).toBeCloseTo(reach);
      // The crown's underside hangs well below the point, and its top well above.
      expect(crown.min.y).toBeLessThan(reach - 1);
      expect(crown.max.y).toBeGreaterThan(reach + 0.5);
      const p = trunk.getAttribute('position');
      for (let i = 0; i < p.count; i++)
        if (p.getY(i) > top - 1e-6) expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(1e-6);
      // No flat top: it only narrows above the old one.
      let widest = Infinity;
      const rings = [...new Set(Array.from({ length: p.count }, (_, i) => p.getY(i)))].sort(
        (a, b) => a - b
      );
      for (const y of rings) {
        let r = 0;
        for (let i = 0; i < p.count; i++)
          if (p.getY(i) === y) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
        expect(r).toBeLessThanOrEqual(widest + 1e-6);
        widest = r;
      }
    }
  );

  it('the park trees too: every far crown hangs over the end of its bole', () => {
    for (const habit of PARK_CROWN_HABITS) {
      const p = createJoinedFarCloud(habit).getAttribute('position');
      // Leaves right round the bole, below the 3 m at which it used to be cut off or close to it.
      let lowest = Infinity;
      for (let i = 0; i < p.count; i++)
        if (Math.hypot(p.getX(i), p.getZ(i)) < 1.6) lowest = Math.min(lowest, p.getY(i));
      expect(lowest).toBeLessThan(4.3);
    }
  });

  it('adds at most two masses of leaves to a far tree', () => {
    for (const habit of [...Object.values(SPECIES_CROWN_HABITS), ...PARK_CROWN_HABITS]) {
      const before = triangles(createFarCloud(habit));
      const after = triangles(createJoinedFarCloud(habit));
      expect(after).toBeGreaterThan(before);
      expect(after).toBeLessThan(before * 1.6);
    }
  });
});
