import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { DOCK_FLOOD_HEADS, YARD_MAST } from '../../components/truckbay/dockApronLayout';
import { setVisualTerm } from '../../runtime/visualTerms';
import { FIXTURE_GRID_X, FIXTURE_GRID_Z } from '../../components/environment/InteriorLightRig';
import { DOCK_END_PLANS, DOCK_WALL } from '../../components/infrastructure/dockEndWall';
import { SLAB_JOINT_PITCH } from '../../utils/concreteSlab';
import { SURFACE_WETNESS, WET_PUDDLE_REFLECTION_GLSL } from '../surfaceWetness';
import {
  setWetLookLamps,
  WET_LAMP_QUARTER,
  WET_LAMPS,
  WET_LOOK,
  WET_LOOK_GLSL,
  WET_MILL,
  WET_POOLS,
  wetPools,
  wetSoakKeep,
} from '../wetGround';

const RAIN = 0.82;
const STORM = 1;

/** Share of 60 x 60 m of ground under water, sampled every 20 cm. */
function cover(wetness: number, hold: number, slab: number): number {
  let wet = 0;
  let count = 0;
  for (let x = -30; x < 30; x += 0.2) {
    for (let z = 50; z < 110; z += 0.2) {
      wet += wetPools(x, z, 0.01, wetness, hold, slab).pool;
      count += 1;
    }
  }
  return wet / count;
}

beforeEach(() => {
  setVisualTerm('artA8', 0);
});
afterEach(() => {
  setVisualTerm('artA8', 0);
  setWetLookLamps(0);
});

describe('the switch', () => {
  it('is off until A8 is on, whatever the lamps do', () => {
    expect(WET_LOOK.value).toBe(0);
    setWetLookLamps(1);
    expect(WET_LOOK.value).toBe(0);
  });

  it('carries the lamp level above 1, held to 0 to 1', () => {
    setVisualTerm('artA8', 1);
    expect(WET_LOOK.value).toBe(1);
    setWetLookLamps(0.4);
    expect(WET_LOOK.value).toBeCloseTo(1.4);
    setWetLookLamps(7);
    expect(WET_LOOK.value).toBe(2);
    setWetLookLamps(Number.NaN);
    expect(WET_LOOK.value).toBe(1);
  });

  it('is the object every wet surface already binds', () => {
    expect(SURFACE_WETNESS.look).toBe(WET_LOOK);
    expect(WET_PUDDLE_REFLECTION_GLSL).toContain(WET_LOOK_GLSL);
  });
});

describe('wet ground darkens', () => {
  it('takes about half off pale concrete and stone in rain', () => {
    // The yard's concrete, linear luminance 0.31; a sandstone path, 0.35.
    for (const pale of [0.31, 0.35]) {
      expect(wetSoakKeep(pale, RAIN)).toBeLessThan(0.6);
      expect(wetSoakKeep(pale, RAIN)).toBeGreaterThan(0.45);
    }
  });

  it('takes less off tarmac, which is nearly black already', () => {
    expect(wetSoakKeep(0.03, RAIN)).toBeGreaterThan(wetSoakKeep(0.31, RAIN));
    expect(wetSoakKeep(0.03, RAIN)).toBeLessThan(0.85);
  });

  it('leaves dry ground alone and never brightens', () => {
    expect(wetSoakKeep(0.31, 0)).toBe(1);
    let last = 1;
    for (let w = 0; w <= 1; w += 0.05) {
      const keep = wetSoakKeep(0.31, w);
      expect(keep).toBeLessThanOrEqual(last + 1e-9);
      last = keep;
    }
  });
});

describe('puddles lie in the dips', () => {
  it('stands water on a tenth to a quarter of the yard, more in a storm', () => {
    const rain = cover(RAIN, 1, 1);
    const storm = cover(STORM, 1, 1);
    expect(rain).toBeGreaterThan(0.1);
    expect(rain).toBeLessThan(0.25);
    expect(storm).toBeGreaterThan(rain);
    expect(storm).toBeLessThan(0.3);
  });

  it('keeps roads nearly clear and dry ground quite clear', () => {
    expect(cover(RAIN, 0.62, 0)).toBeLessThan(0.05);
    expect(cover(0.2, 1, 1)).toBe(0);
    expect(cover(STORM, 0, 1)).toBe(0);
  });

  it('ends in a waterline and not in a fade', () => {
    // Near the eye, ground that is part wet, part dry is a small share of the pool.
    let edge = 0;
    let wet = 0;
    for (let x = -30; x < 30; x += 0.1) {
      for (let z = 60; z < 80; z += 0.1) {
        const { pool } = wetPools(x, z, 0.005, RAIN, 1, 1);
        wet += pool > 0.02 ? 1 : 0;
        edge += pool > 0.02 && pool < 0.98 ? 1 : 0;
      }
    }
    // The old patches were part wet nearly everywhere they reached.
    expect(edge / wet).toBeLessThan(0.2);
  });

  it('cuts its slabs where the concrete does', () => {
    expect(WET_POOLS.jointPitch).toBe(SLAB_JOINT_PITCH);
  });
});

describe('no pattern is painted on the ground', () => {
  it('draws no sine wave and adds no fog in the new text', () => {
    // The zebra stripes were a sine across world x + z; the pale patches were `fogColor`.
    expect(WET_LOOK_GLSL).not.toMatch(/\bsin\s*\(/);
    expect(WET_LOOK_GLSL).not.toMatch(/\bcos\s*\(/);
    expect(WET_LOOK_GLSL).not.toContain('fogColor');
  });
});

describe('the mirrored mill stands where the mill stands', () => {
  it('has the hall and the silos of the site layout', () => {
    const { bounds } = SITE_LAYOUT.factory;
    expect([-WET_MILL.halfX, WET_MILL.halfX]).toEqual([bounds.minX, bounds.maxX]);
    expect([-WET_MILL.halfZ, WET_MILL.halfZ]).toEqual([bounds.minZ, bounds.maxZ]);
    expect(SITE_LAYOUT.machines.silos.map((s) => [s.position[0], s.position[2]])).toEqual(
      WET_MILL.silos.z.map((z) => [WET_MILL.silos.x, z])
    );
    // The shader steps them by one pitch.
    const pitch = WET_MILL.silos.z[0] - WET_MILL.silos.z[1];
    WET_MILL.silos.z.forEach((z, i) => expect(z).toBe(WET_MILL.silos.z[0] - pitch * i));
  });

  it('shows the dock walls with their windows between the right bricks', () => {
    const { dockWall, portal } = WET_MILL;
    expect(dockWall.doorsTop).toBeCloseTo(DOCK_WALL.doorsTop);
    expect(dockWall.sill).toBeCloseTo(DOCK_WALL.sill);
    expect(dockWall.crown).toBeCloseTo(DOCK_WALL.crown);
    const ends = [
      [DOCK_END_PLANS.shipping, dockWall.bricks, portal.half],
      [DOCK_END_PLANS.receiving, dockWall.backBricks, portal.backHalf],
    ] as const;
    for (const [plan, bricks, half] of ends) {
      expect(Math.abs(plan.half - half)).toBeLessThan(0.8);
      const inBrick = (x: number) => bricks.some(([at, w]) => Math.abs(Math.abs(x) - at) < w);
      for (const { x, width } of plan.windows) {
        expect(inBrick(x)).toBe(false);
        // The jambs stand within a hand of where the mirror has them.
        for (const side of [-1, 1]) expect(inBrick(x + side * (width / 2 - 0.12))).toBe(false);
      }
    }
  });

  it('hangs the ceiling lamps it shows where the hall hangs them', () => {
    const { tubes } = WET_MILL;
    expect([...tubes.rows].sort()).toEqual([...FIXTURE_GRID_Z].sort());
    // The shader repeats them along x, one at 0, out to `reachX`.
    for (const x of FIXTURE_GRID_X) {
      expect(Math.abs(x % tubes.pitchX)).toBe(0);
      expect(Math.abs(x) + tubes.halfLength).toBeLessThanOrEqual(tubes.reachX);
    }
    expect(Math.max(...FIXTURE_GRID_X) + tubes.pitchX).toBeGreaterThan(tubes.reachX);
  });

  it('mirrors one quarter of the lamps into all of them', () => {
    const all = WET_LAMP_QUARTER.flatMap(([x, y, z, r]) =>
      [1, -1].flatMap((sx) => [1, -1].map((sz) => [sx * x, y, sz * z, r].join()))
    );
    expect(all.sort()).toEqual(WET_LAMPS.map((lamp) => lamp.join()).sort());
  });

  it('has the yard masts and the dock floods, both ends', () => {
    const masts = WET_LAMPS.filter((l) => l[1] > 10);
    const floods = WET_LAMPS.filter((l) => l[1] < 10);
    expect(masts).toHaveLength(8);
    expect(masts.every((l) => Math.abs(l[1] - YARD_MAST.height) < 0.1)).toBe(true);
    expect(floods).toHaveLength(4);
    for (const [x, y, z] of floods) {
      expect(DOCK_FLOOD_HEADS.xs).toContain(x);
      expect(Math.abs(y - DOCK_FLOOD_HEADS.y)).toBeLessThan(0.25);
      expect(Math.abs(Math.abs(z) - (50 + DOCK_FLOOD_HEADS.u))).toBeLessThan(0.05);
    }
  });
});
