import { describe, expect, it } from 'vitest';
import { getTerrainGridSegments } from '../../terrain/terrainTypes';
import { withYardStrips } from '../../truckbay/yardStripPlanting';
import {
  buildMillOSProcFloraPlacements,
  procFloraRiparianClear,
  procFloraUplandClear,
  wildLayoutOf,
} from '../ProcFloraDressing';
import { buildBankStone, STONE_SUNK } from './bankStone';
import { DRIFTS } from './drifts';
import { buildPlant, WILD_HEIGHT, WILD_KINDS } from './plantShapes';

const segments = getTerrainGridSegments('medium');
const placed = buildMillOSProcFloraPlacements(segments, 0.65);
const strips = withYardStrips(placed, 0.65);
const layout = wildLayoutOf(placed, strips, segments);

describe('wild plants (E15)', () => {
  it.each(WILD_KINDS)('%s is rooted, sound and light far off', (kind) => {
    const near = buildPlant(kind, false),
      far = buildPlant(kind, true);
    for (const g of [near, far]) {
      const at = g.getAttribute('position'),
        normal = g.getAttribute('normal');
      for (let i = 0; i < at.count; i++) {
        expect(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i))).toBe(true);
        // Never lit from below, so never black from behind.
        expect(normal.getY(i)).toBeGreaterThan(0.5);
      }
      expect(g.boundingBox!.min.y).toBeGreaterThan(-0.03);
      expect(g.boundingBox!.max.y).toBeLessThan(WILD_HEIGHT[kind] * 1.3);
    }
    expect(Math.abs(near.boundingBox!.max.y - far.boundingBox!.max.y)).toBeLessThan(0.14);
    expect(near.index!.count / 3).toBeLessThan(1400);
    expect(far.index!.count / 3).toBeLessThan(280);
  });

  it('stand in drifts, on ground that is free', () => {
    for (const kind of WILD_KINDS) {
      const { clear } = DRIFTS[kind];
      // The yard's bed ferns, last in the list, were set where they stand.
      const beds = kind === 'fern' ? strips.ptgLadyFern.length - placed.ptgLadyFern.length : 0;
      const wild = layout[kind].slice(0, layout[kind].length - beds);
      expect(wild.length).toBeGreaterThan(20);
      const taken = wild.filter(
        ({ x, z }) =>
          !procFloraUplandClear(x, z, clear) && !procFloraRiparianClear(x, z, clear, segments)
      );
      expect(taken, kind).toEqual([]);
    }
  });

  it('lays each stone nearly half in the ground', () => {
    const g = buildBankStone(2);
    const { min, max } = g.boundingBox!;
    expect(-min.y / (max.y - min.y)).toBeCloseTo(STONE_SUNK, 2);
    expect(layout.stone.length).toBeGreaterThanOrEqual(placed.ptgRiverBasalt.length);
  });
});
