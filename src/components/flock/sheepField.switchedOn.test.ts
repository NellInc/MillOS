import { expect, it, vi } from 'vitest';
import { FOLD, SHEEP_FENCE } from '../../constants/sheepField';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import '../../test/blankPictures';

// With G4 on the sheep live in their field and nowhere else.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=G4'));

it('the farm yard gives up its four sheep, and the field gives up its long tufts', async () => {
  const { createFarm } = await import('../../simulation/farmDay');
  const farm = createFarm();
  expect(farm.herds.sheep).toHaveLength(0);
  expect(farm.herds.cow.length).toBeGreaterThan(0);

  const { FARM_CLUTTER } = await import('../FarmArea');
  const { clutterPlacements } = await import('../scenery/InstancedFoliage');
  const [fx, , fz] = SITE_LAYOUT.landmarks.farm.position;
  const tufts = clutterPlacements({ ...FARM_CLUTTER, density: 1 }).map(({ x, z }) => [
    fx - x,
    fz - z,
  ]);
  expect(tufts.length).toBeGreaterThan(50);
  for (const [x, z] of tufts)
    expect(
      x > SHEEP_FENCE.minX + 0.75 &&
        x < SHEEP_FENCE.maxX - 0.75 &&
        z > SHEEP_FENCE.minZ + 0.75 &&
        z < SHEEP_FENCE.maxZ - 0.75,
      `${x} ${z}`
    ).toBe(false);
  expect(FARM_CLUTTER.accepts!(fx - FOLD.maxX, fz - 134)).toBe(false);
}, 60_000);

it('its rails stop a walker, and there is a way in at the gate and on into the fold', async () => {
  const { walkingObstacleAt } = await import('../../utils/walkingObstacles');
  const FOOT = 0.3;
  const blocked = (x: number, z: number) => Boolean(walkingObstacleAt(x, z, FOOT));
  for (const [x, z] of [
    [79, SHEEP_FENCE.minZ],
    [SHEEP_FENCE.maxX, 140],
    [90, SHEEP_FENCE.maxZ],
    [SHEEP_FENCE.minX, 140],
    [75, FOLD.maxZ],
  ])
    expect(blocked(x, z), `${x} ${z}`).toBe(true);
  const way = [
    [84, 129.2],
    [84, 134.6],
    [80.4, 134.1],
    [76.4, 134],
  ];
  for (let k = 1; k < way.length; k++)
    for (let t = 0; t <= 1; t += 0.05) {
      const [x, z] = [0, 1].map((i) => way[k - 1][i] + (way[k][i] - way[k - 1][i]) * t);
      expect(blocked(x, z), `${x} ${z}`).toBe(false);
    }
});
