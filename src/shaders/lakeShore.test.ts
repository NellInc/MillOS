import { describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { LAKE_BASIN } from '../components/terrain/lakeBasin';
import { LAKE_SHORE_GLSL, LAKE_SHORE_THINGS, LAKE_SHORE_TREES } from './lakeShore';

const { barn, farmhouse, windmill, hall } = LAKE_SHORE_THINGS;

describe('the shore the lake mirrors (ART E5)', () => {
  it('puts the farm where the farm stands', () => {
    const [x, , z] = SITE_LAYOUT.landmarks.farm.position;
    // The farm is turned half round: its own (15, -15) and (-10, 12).
    expect(barn.at).toEqual([x, z]);
    expect(windmill.at).toEqual([x - 15, z + 15]);
    expect(farmhouse.at).toEqual([x + 10, z - 12]);
    expect(hall.half).toEqual([40, 50]);
  });

  it('shows the barn and the windmill to somebody on the bench, on water that is there', () => {
    const eye = { x: 140.6, y: 1.65 - LAKE_BASIN.waterLevel, z: 123 };
    for (const [thing, top] of [
      [barn, barn.ridge],
      [windmill, windmill.top],
    ] as const) {
      const dx = thing.at[0] - eye.x,
        dz = thing.at[1] - eye.z;
      // The water point that mirrors half its height, on the way there.
      const f = eye.y / (eye.y + top / 2);
      const wx = eye.x + dx * f,
        wz = eye.z + dz * f;
      const inside =
        ((wx - LAKE_BASIN.x) / LAKE_BASIN.radiusX) ** 2 +
        ((wz - LAKE_BASIN.z) / LAKE_BASIN.radiusZ) ** 2;
      expect(inside).toBeLessThan(0.95);
    }
  });

  it('keeps every tree out of the lake and writes only decimal numbers', () => {
    for (const [x, z, r] of [...LAKE_SHORE_TREES.round, ...LAKE_SHORE_TREES.branching]) {
      const out =
        ((x - LAKE_BASIN.x) / (LAKE_BASIN.radiusX + r * 0.3)) ** 2 +
        ((z - LAKE_BASIN.z) / (LAKE_BASIN.radiusZ + r * 0.3)) ** 2;
      expect(out).toBeGreaterThan(1);
    }
    expect(LAKE_SHORE_GLSL).not.toMatch(/undefined|NaN|\[object/);
  });
});
