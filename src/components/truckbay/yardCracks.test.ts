import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { WORLD_REALM_PATHS } from '../../constants/publicRealmLayout';
import { generateTarmacSurface } from '../terrain/terrainTextures';
import { buildMendGeometry } from './GroundFine';
import { groundMends } from './groundFineLayout';
import { yardConcreteMends } from './yardCracks';
import { HALL_FOOT, SETT_RUNS, YARD_BEDS, shippingLaneDistance } from './yardGroundLayout';

beforeEach(() => void setVisualTerm('artfinPaving', 1));
afterEach(() => void setVisualTerm('artfinPaving', 0));

const inside = (
  r: { minX: number; maxX: number; minZ: number; maxZ: number },
  x: number,
  z: number,
  m: number
) => x > r.minX - m && x < r.maxX + m && z > r.minZ - m && z < r.maxZ + m;

/** What lies at a point instead of poured concrete, or null. */
function otherGround(x: number, z: number): string | null {
  const m = 0.3;
  if (
    inside(
      { minX: -HALL_FOOT.x, maxX: HALL_FOOT.x, minZ: -HALL_FOOT.z, maxZ: HALL_FOOT.z },
      x,
      z,
      m
    )
  )
    return 'hall';
  for (const run of SETT_RUNS) if (inside(run, x, z, m)) return run.id;
  for (const bed of YARD_BEDS) if (inside(bed, x, z, m)) return bed.id;
  const lane = z > 0 ? shippingLaneDistance(x, z, true) : shippingLaneDistance(-x, -z, false);
  if (lane < m) return 'lane';
  if (Math.abs(x) < 10.3 && Math.abs(z) < 66.3) return 'apron';
  if (inside({ minX: -88, maxX: -68, minZ: 20, maxZ: 50 }, x, z, m)) return 'drop yard';
  const yard = Math.abs(x) < 29.6 && Math.abs(z) < 109.6;
  if (!yard && (Math.abs(x) > 98.6 || Math.abs(z) > 88.6)) return 'grass or kerb';
  for (const { start, end, width } of WORLD_REALM_PATHS) {
    const [ax, az] = [start[0], start.length === 3 ? start[2] : start[1]] as [number, number];
    const [bx, bz] = [end[0], end.length === 3 ? end[2] : end[1]] as [number, number];
    const [ex, ez] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    if (Math.hypot(x - ax - ex * t, z - az - ez * t) < width / 2 + m) return 'path';
  }
  return null;
}

describe('the yard concrete has long cracks and no net (finPaving)', () => {
  it('lays every crack and patch on poured concrete only', () => {
    const mends = yardConcreteMends();
    expect(mends.length).toBeGreaterThan(11);
    for (const m of mends) {
      const spots = m.along ?? [
        [m.x - m.width / 2, m.z - m.length / 2],
        [m.x + m.width / 2, m.z + m.length / 2],
        [m.x, m.z],
      ];
      for (const [x, z] of spots) expect(otherGround(x, z), `${m.kind} ${x}, ${z}`).toBeNull();
    }
    expect(mends.some((m) => m.kind === 'craze')).toBe(false);
  });

  it('winds the ribbons face up, like the straight mends', () => {
    const geometry = buildMendGeometry(groundMends());
    const at = geometry.getAttribute('position');
    const index = geometry.index!;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k));
      const up =
        (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) -
        (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
      expect(up).toBeGreaterThan(0);
    }
  });

  it('gives the sound surface its own name, so no old copy is used', () => {
    const sound = generateTarmacSurface(32);
    setVisualTerm('artfinPaving', 0);
    expect(generateTarmacSurface(32)).not.toBe(sound);
  });
});
