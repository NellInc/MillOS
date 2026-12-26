// The farm's round for bran with B24 on: what it takes from others, and what stays open.
// ART B24: goes when B24 is on for good, but for the ways past its solids.
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B24'));
const { FARM_BRAN_SHARE, FIELD_GATE, merchantBran, WHEAT_CLEANER_SOLID } =
  await import('../constants/branLayout');
const { hallWalkingSolidAt } = await import('../constants/hallWalkingSolids');
const { PERIMETER_FENCE_RUNS } = await import('../utils/walkingObstacles');
const { createValleyTraffic } = await import('./vehicles/valleyTraffic');

it('shares the bran out once, to the merchant and the farm', () => {
  expect(merchantBran(4000) + 4000 * FARM_BRAN_SHARE).toBe(4000);
});

it('opens the front railing for the field gate and nowhere else', () => {
  const front = PERIMETER_FENCE_RUNS.filter(([a, b]) => a[1] === 85 && b[1] === 85 && a[0] > 0);
  expect(front.map(([a, b]) => [a[0], b[0]])).toEqual([
    [32, FIELD_GATE.from],
    [FIELD_GATE.to, 95],
  ]);
});

it("does not drive the farm's one tractor twice, and sends another car in its place", () => {
  const kinds = createValleyTraffic(1).vehicles.map(({ kind }) => kind);
  expect(kinds).not.toContain('tractor');
  expect(kinds).toHaveLength(7);
});

it('leaves a way on both sides of the wheat cleaner', () => {
  const { minX, maxX, minZ, maxZ } = WHEAT_CLEANER_SOLID;
  expect(hallWalkingSolidAt((minX + maxX) / 2, (minZ + maxZ) / 2)?.id).toBe('wheat-cleaner');
  for (let z = minZ - 1; z <= maxZ + 1; z += 0.25) {
    expect(hallWalkingSolidAt(minX - 0.65, z)).toBeNull();
    expect(hallWalkingSolidAt(maxX + 0.5, z)).toBeNull();
  }
});

// Every marked walk, staffed place and way out in the hall is still open with the cleaner in it.
await import('../constants/hallWalkingWays.test');
// The valley road is as busy as before and as safe: a third bay at the station, one more car.
await import('./vehicles/valleyTraffic.test');
