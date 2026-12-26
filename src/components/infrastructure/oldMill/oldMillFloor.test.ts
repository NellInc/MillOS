import { expect, it, vi } from 'vitest';

// Layout is read once, as the page loads, so the switch goes in the address first.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B20'));

// The hall's own rules, asked again with the old mill on the floor: clear of the
// forklifts' routes and painted aisles, of every walking circuit, of the
// machines, gallery steel, spouting and each other.
import '../hallDressingLayout.test';
import { hallDressingSolids } from '../hallDressingLayout';
import { OLD_MILL_SOLIDS, STAIR } from '../../../constants/oldMillLayout';
import { STEP_FREE_EGRESS } from '../../../systems/accessibleEgress';
import { walkingObstacleBlocks } from '../../../utils/walkingObstacles';

it('puts every piece of the old mill in front of those rules', () => {
  const ids = hallDressingSolids().map(({ id }) => id);
  for (const { id } of OLD_MILL_SOLIDS) expect(ids).toContain(id);
  expect(ids).toContain('old-mill-line-shaft');
});

it('stops a walker at the iron and lets them in at the foot of the stair', () => {
  for (const { id, minX, maxX, minZ, maxZ } of OLD_MILL_SOLIDS)
    expect(walkingObstacleBlocks((minX + maxX) / 2, (minZ + maxZ) / 2), id).toBe(true);
  // From the aisle, round the wheel's rail, to the first tread.
  for (let x = -28.5; x <= STAIR.x - 0.32; x += 0.1)
    expect(walkingObstacleBlocks(x, STAIR.z - 0.75), `x ${x}`).toBe(false);
  // Past the wheel and the stones, and between the stones and the quiet room's back wall.
  for (let z = 11.5; z <= 21; z += 0.1)
    expect(walkingObstacleBlocks(-28.1, z), `z ${z}`).toBe(false);
  for (let x = -28.1; x <= -20.5; x += 0.1)
    expect(walkingObstacleBlocks(x, 11.5), `x ${x} behind`).toBe(false);
});

it('leaves every step-free way out as wide as it was, and the lift forecourt alone', () => {
  for (const { zoneId, route, refuge } of STEP_FREE_EGRESS)
    route.slice(1).forEach((to, i) => {
      const from = route[i];
      const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.25);
      for (let s = 0; s <= steps; s++)
        for (const { id, minX, maxX, minZ, maxZ } of OLD_MILL_SOLIDS) {
          const x = from[0] + ((to[0] - from[0]) * s) / steps,
            z = from[1] + ((to[1] - from[1]) * s) / steps;
          const clear = (px: number, pz: number) =>
            Math.hypot(Math.max(minX - px, 0, px - maxX), Math.max(minZ - pz, 0, pz - maxZ));
          expect(clear(x, z), `${zoneId} / ${id}`).toBeGreaterThan(1.5);
          expect(clear(...refuge), `${zoneId} refuge / ${id}`).toBeGreaterThan(1.5);
        }
    });
  expect(walkingObstacleBlocks(16, 10, 0.75)).toBe(false);
});
