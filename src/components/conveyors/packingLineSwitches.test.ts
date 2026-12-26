import { describe, expect, it, vi } from 'vitest';
import { CONVEYOR_LAYOUT, SITE_LAYOUT } from '../../constants/siteLayout';
import '../../test/blankPictures';

/** The modules that read the switches once, loaded again with both on or both off. */
async function load(on: boolean) {
  vi.resetModules();
  const terms = await import('../../runtime/visualTerms');
  await import('../../runtime/artSwitches');
  for (const name of ['artA13', 'artB2']) terms.setVisualTerm(name, on ? 1 : 0);
  return {
    line: await import('../ConveyorSystem'),
    obstacles: await import('../../constants/factoryObstacles'),
    hall: await import('../infrastructure/OptimizedFactoryInfrastructure'),
    world: await import('../../simulation/vehicles/forkliftManualWorld'),
    lane: await import('../../simulation/vehicles/forkliftManualDrive'),
    runtime: await import('../../simulation/logisticsRuntime'),
  };
}

const main = CONVEYOR_LAYOUT.main;
const beltFrom = main.position[2] - 1.1;
const beltTo = main.position[2] + 1.1;

describe('the packing line behind its switches', () => {
  it('is today’s line with A13 and B2 off', async () => {
    const { line, obstacles, hall } = await load(false);
    expect(line.IDLER_ROLLER_COUNT).toBe(61);
    expect(line.idlerRollerX(0)).toBe(-12);
    expect(obstacles.createConveyorObstacles().some(({ id }) => id.startsWith('sack-'))).toBe(
      false
    );
    const [west, east] = hall.buildSafetyRails();
    expect([west.scale[2], east.scale[2]]).toEqual([9, 9]);
  }, 120_000);

  it('fills the roller bed to the sack table and leaves nothing standing in the belt', async () => {
    const { line, obstacles, hall } = await load(true);
    const count = line.IDLER_ROLLER_COUNT;
    expect(line.idlerRollerX(0)).toBeCloseTo(-14.8, 5);
    expect(line.idlerRollerX(count - 1)).toBeCloseTo(14.4, 5);
    expect(line.idlerRollerX(count - 1) + 0.15).toBeLessThan(14.92);
    expect(
      obstacles.createConveyorObstacles().filter(({ id }) => id.endsWith('spur'))
    ).toHaveLength(2);
    for (const { position, scale } of hall.buildSafetyRails()) {
      const overBelt =
        position[2] - scale[2] / 2 < beltTo &&
        position[2] + scale[2] / 2 > beltFrom &&
        Math.abs(position[0] - main.position[0]) < main.length / 2;
      expect(overBelt, `barrier at x ${position[0]}, z ${position[2]}`).toBe(false);
    }
  }, 120_000);

  it('lets a forklift left behind the sack arm find its own way back to its lane', async () => {
    const { world, lane, runtime } = await load(true);
    const { plan } = runtime.drivenLogisticsRoute(
      'shipping',
      SITE_LAYOUT.routes.forklifts.shipping.points
    );
    for (const [x, z, heading] of [
      [-16, 34.3, Math.PI / 2],
      [-21, 35, Math.PI / 2],
      [-24, 38, 0],
      [-19.5, 40.6, Math.PI],
    ]) {
      let vehicle = lane.createManualForkliftState({ x, z, heading });
      let laneReturn = lane.createLaneReturnState();
      let step: ReturnType<typeof lane.stepLaneReturn> | null = null;
      for (let t = 0; t < 70 && (step?.rejoinDistance ?? null) === null; t += 1 / 20) {
        step = lane.stepLaneReturn(plan, vehicle, laneReturn, {
          loaded: false,
          deltaSeconds: 1 / 20,
          blocked: (px, pz, r) => world.manualStaticBlocked(px, pz, r, 0, 128),
          halted: false,
          detour: world.dockPlatformDetour,
        });
        ({ vehicle, laneReturn } = step);
      }
      expect(step?.rejoinDistance, `from ${x}, ${z}`).not.toBeNull();
      expect(step?.towed).toBe(false);
    }
  }, 120_000);
});
