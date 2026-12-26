/** The hills by the village, the railway's hillside and the lake's lawn, with endHills on. */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.history.replaceState({}, '', '/?terms=endHills');
});

import { hillDressLayout } from './hillCountry';
import { buildHillGrove } from './hillGrove';
import { HILL_HEDGES } from './hillHedges';
import { sampleFoothillGroundHeight } from './foothillGround';
import { RAIL_RIDGE_ON, fromPortal, railRidgeAt, railRidgeHeight } from '../../constants/railRidge';
import { RAILWAY_FORMATION, RAILWAY_PORTALS } from '../../constants/railwayLayout';
import { tunnelBankBlocks } from '../../constants/tunnelBanks';
import { createRailRidge, ridgePlanting } from '../exterior/railRidge';
import { SWARD_PARS } from '../terrain/meadowSward';

describe('endHills: hedges and trees that stand', () => {
  const layout = hillDressLayout();

  it('grows the same hills every time, in at least five outlines', () => {
    expect(hillDressLayout()).toBe(layout);
    expect(new Set(layout.trees.map((t) => t.form)).size).toBeGreaterThanOrEqual(5);
    expect(layout.hedges!.runs.length).toBeGreaterThan(200);
    expect(layout.gates.length).toBeGreaterThan(30);
  });

  it('keeps every hedge on its ring and at a height a farmer would know', () => {
    const [inner, outer] = HILL_HEDGES.ring;
    for (const run of layout.hedges!.runs)
      for (const { x, z, height } of run) {
        const r = Math.hypot(x, z);
        expect(r).toBeGreaterThanOrEqual(inner);
        expect(r).toBeLessThanOrEqual(outer);
        expect(height).toBeGreaterThan(1);
        expect(height).toBeLessThan(4);
      }
  });

  it('puts all of it in one mesh inside its budget, each corner knowing its root', () => {
    const trees = layout.trees.map((t) => ({ ...t, y: sampleFoothillGroundHeight(t.x, t.z) }));
    const grove = buildHillGrove(trees, layout.hedges!.runs, sampleFoothillGroundHeight);
    expect(grove.index!.count / 3).toBeLessThan(80_000);
    const root = grove.getAttribute('aHillRoot');
    const position = grove.getAttribute('position');
    expect(root.count).toBe(position.count);
    for (let i = 0; i < position.count; i += 37) {
      expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true);
      expect(Math.abs(root.getW(i))).toBeGreaterThan(0.2);
    }
    grove.dispose();
  });
});

describe('endHills: the hillside the railway goes into', () => {
  it('is long, stands over the arch, and leaves the line clear', () => {
    expect(RAIL_RIDGE_ON).toBe(true);
    RAILWAY_PORTALS.forEach((_, i) => {
      expect(railRidgeHeight(i, 0, -30)).toBeGreaterThan(14);
      const wide = [-70, -50, -30, 30, 50, 70].filter((x) =>
        [-80, -60, -40, -20].some((z) => railRidgeHeight(i, x, z) > 5)
      );
      expect(wide.length).toBeGreaterThanOrEqual(5);
      for (let z = 0; z < 60; z += 2)
        for (const x of [-RAILWAY_FORMATION.toe - 2, 0, RAILWAY_FORMATION.toe + 2])
          expect(railRidgeHeight(i, x, z), `${i} ${x} ${z}`).toBeLessThan(0);
    });
  });

  it('hangs nothing into the bore', () => {
    RAILWAY_PORTALS.forEach((_, i) => {
      const ridge = createRailRidge(i);
      const p = ridge.getAttribute('position');
      const index = ridge.getIndex()!;
      for (let k = 0; k < index.count; k++) {
        const v = index.getX(k);
        // The bore ends 57 m in; behind it the hillside goes down to the fields.
        if (Math.abs(p.getX(v)) < 6 && p.getZ(v) > -60) expect(p.getY(v)).toBeGreaterThan(8);
      }
      ridge.dispose();
    });
  });

  it('holds a walker where the bank is, and not on the lawn or the line', () => {
    RAILWAY_PORTALS.forEach((_, i) => {
      const [bx, bz] = fromPortal(i, 32, -8);
      expect(railRidgeAt(bx, bz)).toBeGreaterThan(2);
      expect(tunnelBankBlocks(bx, bz, 0)).toBe(true);
      const [lx, lz] = fromPortal(i, 0, 30);
      expect(tunnelBankBlocks(lx, lz, 0)).toBe(false);
    });
  });

  it('seats its trees in the ground and keeps them off the slope over the arch', () => {
    RAILWAY_PORTALS.forEach((_, i) => {
      const { oaks, wood } = ridgePlanting(i);
      expect(oaks.length + wood.length).toBeGreaterThan(35);
      for (const { position } of [...oaks, ...wood]) {
        const [x, y, z] = position;
        const h = railRidgeHeight(i, x, z);
        expect(y).toBeLessThanOrEqual(h);
        expect(y).toBeGreaterThan(h - 1.4);
      }
    });
  });
});

describe('endHills: the lawn by the lake', () => {
  it('adds no texture read to the ground', () => {
    expect(SWARD_PARS).toContain('swardTone');
    expect(SWARD_PARS).not.toContain('texture2D');
    expect(SWARD_PARS).not.toMatch(/fwidth|dFdx/);
  });
});
