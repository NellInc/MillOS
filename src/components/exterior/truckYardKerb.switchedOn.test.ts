import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SPLAT_BOUNDS } from '../terrain/terrainTypes';

// The lorry yards' own kerb, and the ground cut sharp under it, with finPaving on.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=finPaving'));

let kerb: typeof import('./perimeterKerbLayout');
let splat: typeof import('../terrain/splatMapGenerator');
let entrance: typeof import('../../constants/frontEntrance');
let realm: typeof import('../../constants/publicRealmLayout');
let yard: typeof import('../truckbay/yardGroundLayout');
beforeAll(async () => {
  kerb = await import('./perimeterKerbLayout');
  splat = await import('../terrain/splatMapGenerator');
  entrance = await import('../../constants/frontEntrance');
  realm = await import('../../constants/publicRealmLayout');
  yard = await import('../truckbay/yardGroundLayout');
});

type Box = { centre: number[]; size: number[] };
const kerbs = (): Box[] => kerb.buildPerimeterKerbRuns().map((run) => kerb.kerbRunBoxes(run).kerb);
/** Metres from a point to the nearest raised kerb, in plan. */
const toKerb = (x: number, z: number, boxes: Box[]) =>
  Math.min(
    ...boxes.map(({ centre, size }) =>
      Math.hypot(
        Math.max(0, Math.abs(x - centre[0]) - size[0] / 2),
        Math.max(0, Math.abs(z - centre[2]) - size[2] / 2)
      )
    )
  );

describe('the lorry yards are kerbed (finPaving)', () => {
  it('can be followed from the fence round to the road without a gap', () => {
    const boxes = kerbs();
    for (let z = 90.7; z < 110.4; z += 0.5)
      for (const x of [30.43, -30.43])
        for (const turn of [1, -1]) expect(toKerb(x * turn, z * turn, boxes)).toBe(0);
    for (const x of [-30, -20, -5, 5, 11, 29, 30.2]) expect(toKerb(x, 110.43, boxes)).toBe(0);
    // It meets the perimeter's kerb at the corner, on both sides of the west one.
    expect(toKerb(-30.6, 90.43, boxes)).toBeLessThan(0.01);
    expect(toKerb(-30.43, 90.6, boxes)).toBeLessThan(0.01);
  });

  it('bars no path, no lorry and no trailer on its line', () => {
    const boxes = kerbs();
    for (const { start, end, width } of realm.WORLD_REALM_PATHS)
      for (let t = 0; t <= 1; t += 0.01) {
        const x = start[0] + (end[0] - start[0]) * t;
        const z = start[1] + (end[1] - start[1]) * t;
        if (Math.abs(x) < 40 && Math.abs(z) < 115)
          expect(toKerb(x, z, boxes), `${x}, ${z}`).toBeGreaterThan(width / 2 - 0.01);
      }
    for (let x = -30; x < 31; x += 0.25)
      for (let z = 89; z < 111; z += 0.25)
        if (yard.shippingLaneDistance(x, z) < 0 || (x > 12 && x < 28 && z > 105)) {
          expect(toKerb(x, z, boxes), `${x}, ${z}`).toBeGreaterThan(0);
          expect(toKerb(-x, -z, boxes), `${-x}, ${-z}`).toBeGreaterThan(0);
        }
  });

  const kerbsWith = async (terms: string) => {
    window.history.replaceState(null, '', `/?terms=${terms}`);
    vi.resetModules();
    const { buildPerimeterKerbRuns } = await import('./perimeterKerbLayout');
    return buildPerimeterKerbRuns().map((run) => kerb.kerbRunBoxes(run).kerb);
  };

  it('runs along the front line up to the way in, on both sides of it', async () => {
    const { pathDistance, pathPoints, PATH_FORK, PATH_WIDTH } = entrance;
    const path = pathPoints();
    // The brick path and its fork (B23), or the walk that was there before.
    for (const [terms, west, east] of [
      ['finPaving,B23', 32, PATH_FORK.maxX],
      ['finPaving,-B23', 33.4, 35.2],
    ] as const) {
      const boxes = await kerbsWith(terms);
      for (let x = 30.3; x < 42; x += 0.02) {
        const bricks =
          (x > west && x < east) ||
          (terms === 'finPaving,B23' && pathDistance(x, 90.3, path) < PATH_WIDTH / 2);
        if (bricks) expect(toKerb(x, 90.3, boxes), `${terms} ${x}`).toBeGreaterThan(0);
        else expect(toKerb(x, 90.3, boxes), `${terms} ${x}`).toBeLessThan(0.04);
      }
    }
  });

  it('leaves the front door its brick path (B23)', async () => {
    const boxes = await kerbsWith('finPaving,B23');
    // Corners and all: people walk the straight lines between.
    const line = entrance.PATH_LINE;
    for (let i = 1; i < line.length; i += 1)
      for (let t = 0; t <= 1; t += 0.02) {
        const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t;
        const z = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t;
        expect(toKerb(x, z, boxes), `${x}, ${z}`).toBeGreaterThan(0.6);
      }
  });

  it('grows its tufts on the grass side, off every path, and not many of them', async () => {
    const { kerbTufts } = await import('./kerbTufts');
    let count = 0;
    kerbTufts((_kind, x, z, _seed, _water, height) => {
      count += 1;
      expect(kerb.inPerimeterKerbFootprint(x, z, 0.05), `${x}, ${z}`).toBe(false);
      expect(realm.onRealmWalk(x, z, 0.4), `${x}, ${z}`).toBe(false);
      expect(height).toBeLessThan(0.65);
    });
    expect(count).toBeGreaterThan(150);
    expect(count).toBeLessThan(900);
  });

  it.each([512, 1024])('has no paving left on the grass behind it at %i', (size) => {
    const data = splat.generateSplatMap(splat.MILLOS_TERRAIN_REGIONS, size, SPLAT_BOUNDS).image
      .data as Uint8Array;
    const paved = (x: number, z: number) => {
      const u = ((x - SPLAT_BOUNDS.minX) / (SPLAT_BOUNDS.maxX - SPLAT_BOUNDS.minX)) * size - 0.5;
      const v = ((z - SPLAT_BOUNDS.minZ) / (SPLAT_BOUNDS.maxZ - SPLAT_BOUNDS.minZ)) * size - 0.5;
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const at = (a: number, b: number) => data[(b * size + a) * 4 + 1] / 255;
      const [s, t] = [u - i, v - j];
      return (
        (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) +
        (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t
      );
    };
    let most = 0;
    for (let z = 91.8; z < 110; z += 0.7) most = Math.max(most, paved(30.58, z), paved(-30.58, z));
    for (let x = -30; x < 10; x += 0.7) most = Math.max(most, paved(x, 110.58));
    expect(most).toBeLessThan(0.05);
  });
});
