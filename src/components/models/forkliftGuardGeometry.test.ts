import { describe, expect, it } from 'vitest';
import { FORKLIFT_BEACON } from './forkliftBeacon';
import {
  createForkliftCarriageGeometry,
  createForkliftGuardGeometry,
  createForkliftMastGeometry,
  FORKLIFT_BACKREST,
  FORKLIFT_COUNTERWEIGHT_TOP,
  FORKLIFT_GUARD_TOP,
  FORKLIFT_TIER_FOOTPRINT_LIMITS,
} from './forkliftGuardGeometry';

describe('authored forklift structure', () => {
  const guard = createForkliftGuardGeometry();
  const mast = createForkliftMastGeometry();
  const carriage = createForkliftCarriageGeometry();

  it('is finite, merged geometry', () => {
    for (const g of [guard, mast, carriage]) {
      const p = g.getAttribute('position');
      expect(p.count).toBeGreaterThan(36);
      expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
      expect(g.getAttribute('normal')).toBeDefined();
    }
  });

  it('seats the beacon on the slatted guard top', () => {
    expect(FORKLIFT_GUARD_TOP).toBeCloseTo(
      FORKLIFT_BEACON.mountHeight.authored + FORKLIFT_BEACON.base.bottom,
      6
    );
    // The counterweight cap's bevel is the only part allowed past the slats.
    expect(guard.boundingBox!.max.y).toBeLessThanOrEqual(FORKLIFT_GUARD_TOP + 1e-6);
  });

  it('stays inside the authored envelope the dock and drive code measure', () => {
    for (const g of [guard, mast, carriage]) {
      const b = g.boundingBox!;
      expect(b.max.z).toBeLessThanOrEqual(FORKLIFT_TIER_FOOTPRINT_LIMITS.mastFaceZ + 0.005);
      expect(Math.max(-b.min.x, b.max.x)).toBeLessThanOrEqual(
        FORKLIFT_TIER_FOOTPRINT_LIMITS.halfWidth
      );
      expect(b.min.z).toBeGreaterThanOrEqual(FORKLIFT_TIER_FOOTPRINT_LIMITS.rearZ);
    }
  });

  it('starts the backrest where the authored fork grille ends, behind the pallet', () => {
    expect(carriage.boundingBox!.min.y).toBeGreaterThanOrEqual(FORKLIFT_BACKREST.bottom - 0.03);
    expect(FORKLIFT_BACKREST.maxZ).toBeLessThanOrEqual(0.74);
  });

  it('casts the counterweight top inside the slab it replaces, rounded at the tail', () => {
    const cast = createForkliftGuardGeometry(true);
    const C = FORKLIFT_COUNTERWEIGHT_TOP;
    const b = cast.boundingBox!;
    expect(b.max.y).toBeLessThanOrEqual(FORKLIFT_GUARD_TOP + 1e-6);
    expect(Math.max(-b.min.x, b.max.x)).toBeLessThanOrEqual(
      FORKLIFT_TIER_FOOTPRINT_LIMITS.halfWidth
    );
    expect(b.min.z).toBeGreaterThanOrEqual(FORKLIFT_TIER_FOOTPRINT_LIMITS.rearZ);
    // Near the tail the plan has turned its corners: nothing reaches the
    // rear half width within 1 cm of the rear face.
    const p = cast.getAttribute('position');
    let tailHalfWidth = 0;
    for (let i = 0; i < p.count; i++)
      if (p.getZ(i) < C.rearZ + 0.01 && p.getY(i) > C.bottom - 0.01 && p.getY(i) < C.top + 0.01)
        tailHalfWidth = Math.max(tailHalfWidth, Math.abs(p.getX(i)));
    expect(tailHalfWidth).toBeGreaterThan(0.1);
    expect(tailHalfWidth).toBeLessThan(C.rearHalfWidth - 0.03);
  });
});
