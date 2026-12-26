/**
 * With the hall's furniture solid (A24), every marked walk, way out, staffed
 * place and forklift lane is still open, in the hall every player gets.
 * Walked with the player's own mover, on foot and on wheels, both ways.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { palletLineSolids } from './palletLineLayout';
import type { RealmPoint } from './publicRealmLayout';

type Point = readonly [number, number];

describe('the hall', () => {
  let hall: Awaited<ReturnType<typeof load>>;
  async function load() {
    vi.resetModules();
    window.history.replaceState({}, '', '/');
    const [solids, walks, banks, spawn, walk, egress, incidents, site, world, crew, mover] =
      await Promise.all([
        import('./hallWalkingSolids'),
        import('./hallWalks'),
        import('./millBank'),
        import('../utils/firstPersonSpawn'),
        import('../components/game/walkDirections'),
        import('../systems/accessibleEgress'),
        import('./incidentPlaces'),
        import('./siteLayout'),
        import('../simulation/vehicles/forkliftManualWorld'),
        import('./forkliftCrewLayout'),
        import('../utils/stepFreeNavigation'),
      ]);
    const step = (at: { x: number; y: number; z: number }, dx: number, dz: number) =>
      mover.moveWalkingPosition(at, dx, dz, 128, true, 1.65, spawn.walkingCollides);
    return {
      step,
      ...solids,
      ...walks,
      ...banks,
      ...spawn,
      ...walk,
      ...egress,
      ...incidents,
      ...site,
      ...world,
      ...crew,
    };
  }
  beforeAll(async () => {
    hall = await load();
  }, 120_000);

  /** The first leg, if any, that somebody following these corners cannot walk. */
  function stopped(path: readonly Point[], chairs = [false, true]): string | null {
    for (const chair of chairs)
      for (let i = 1; i < path.length; i += 1)
        for (const [a, b] of [
          [path[i - 1], path[i]],
          [path[i], path[i - 1]],
        ]) {
          const parts = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 11));
          const at = (k: number): RealmPoint => [
            a[0] + ((b[0] - a[0]) * k) / parts,
            a[1] + ((b[1] - a[1]) * k) / parts,
          ];
          for (let k = 0; k < parts; k += 1)
            if (!hall.canJoin(at(k), at(k + 1), false, chair, 128))
              return `${at(k)} to ${at(k + 1)}, ${chair ? 'on wheels' : 'on foot'}`;
        }
    return null;
  }

  it('leaves every marked walk open', () => {
    for (const [name, walk] of Object.entries(hall.HALL_WALKS))
      expect(stopped(walk), name).toBeNull();
    for (const [i, path] of hall.PALLET_WALKS.paths.entries())
      expect(stopped(path), `pallet walk ${i}`).toBeNull();
    for (const [i, run] of hall.PALLET_WALKS.watching.entries())
      expect(stopped(run), `watching place ${i}`).toBeNull();
    // With a hand's breadth to spare: a walk that only just fits stops whoever drifts.
    for (const [name, walk] of Object.entries(hall.WALK_ROUTES))
      for (let i = 1; i < walk.length; i += 1) {
        const [a, b] = [walk[i - 1], walk[i]];
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
        for (let k = 0; k <= steps; k += 1) {
          const [x, z] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
          expect(hall.hallWalkingSolidAt(x, z, 0.45)?.id, `${name} at ${x}, ${z}`).toBeUndefined();
        }
      }
  });

  it('leaves the way to every beacon and every way out open', () => {
    for (const path of hall.INCIDENT_FLOOR_PATHS) expect(stopped(path), path.join(' ')).toBeNull();
    for (const { zoneId, route, refuge } of hall.STEP_FREE_EGRESS) {
      expect(stopped(route), zoneId).toBeNull();
      expect(hall.walkingCollides(...refuge), `${zoneId} refuge`).toBe(false);
    }
  });

  it('starts every beacon’s way on a marked walk', () => {
    const runs: (readonly Point[])[] = [...Object.values(hall.HALL_WALKS), hall.WALK_ROUTES.mills];
    const on = (p: Point) =>
      runs.some((run) =>
        run.some((b, i) => {
          const a = run[i - 1];
          return a && Math.abs(apart(a, p) + apart(p, b) - apart(a, b)) < 1e-4;
        })
      );
    const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (const { id, position } of hall.SITE_LAYOUT.machines.rollerMills) {
      const { path } = hall.incidentApproach('bearing_overheat', id)!;
      const [x, , z] = hall.incidentPlace('bearing_overheat', id);
      expect(on(path[0]), `${id} at ${position[0]}`).toBe(true);
      expect(apart(path[path.length - 1], [x, z]), id).toBeLessThan(3.5);
    }
    for (const { id } of hall.SITE_LAYOUT.machines.packers)
      expect(on(hall.incidentApproach('packaging_shortage', id)!.path[0]), id).toBe(true);
  });

  it('never closes in anybody it lets stand', () => {
    // Every half metre of the hall: free to stand on means free to leave.
    const STEP = 0.25;
    const { minX, maxX, minZ, maxZ } = hall.SITE_LAYOUT.factory.bounds;
    const wide = Math.floor((maxX - minX) / STEP) + 1;
    const deep = Math.floor((maxZ - minZ) / STEP) + 1;
    const at = (i: number, j: number): Point => [minX + i * STEP, minZ + j * STEP];
    const reached = new Uint8Array(wide * deep);
    const stack: Point[] = [[Math.round((37 - minX) / STEP), Math.round((42 - minZ) / STEP)]];
    while (stack.length) {
      const [i, j] = stack.pop()!;
      if (i < 0 || j < 0 || i >= wide || j >= deep || reached[j * wide + i]) continue;
      if (hall.walkingCollides(...at(i, j))) continue;
      reached[j * wide + i] = 1;
      stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
    const shut: string[] = [];
    let free = 0;
    for (let j = 6; j < deep - 6; j += 1)
      for (let i = 6; i < wide - 6; i += 1) {
        if (hall.walkingCollides(...at(i, j))) continue;
        free += 1;
        if (!reached[j * wide + i]) shut.push(at(i, j).join());
      }
    expect(free).toBeGreaterThan(70_000);
    expect(shut).toEqual([]);
  });

  // In quarters: all of it at once took GitHub's machine 117 s.
  it.each([0, 1, 2, 3])(
    'puts nobody down in a corner they cannot leave (quarter %i of the hall)',
    (quarter) => {
      const { hallWalkingSolids, findFreeWalkingSpawn, walkingCollides, canWalkAway } = hall;
      const solids = hallWalkingSolids();
      expect(solids.length).toBeGreaterThan(20);
      for (const { id, minX, maxX, minZ, maxZ } of solids.filter((_, i) => i % 4 === quarter)) {
        const [x, z] = findFreeWalkingSpawn((minX + maxX) / 2, (minZ + maxZ) / 2, 128);
        expect(walkingCollides(x, z), id).toBe(false);
        expect(canWalkAway(x, z, 128), id).toBe(true);
      }
    },
    120_000
  );

  it('puts nobody on wheels down in a corner they cannot leave', () => {
    for (const { stand, bench } of hall.FORKLIFT_CREW_SITES)
      for (const [x, , z] of [stand, bench]) {
        const [sx, sz] = hall.findFreeWalkingSpawn(x, z, 128, true);
        expect(hall.canWalkAway(sx, sz, 128, 60, true)).toBe(true);
      }
  }, 120_000);

  it('keeps both forklift lanes clear of everything new', () => {
    for (const { points } of Object.values(hall.SITE_LAYOUT.routes.forklifts))
      for (let i = 1; i < points.length; i += 1) {
        const [a, b] = [points[i - 1], points[i]];
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.1);
        for (let k = 0; k <= steps; k += 1) {
          const x = a[0] + ((b[0] - a[0]) * k) / steps;
          const z = a[2] + ((b[2] - a[2]) * k) / steps;
          // A forklift turning on the spot sweeps 1.35 m.
          expect(hall.hallWalkingSolidAt(x, z, 1)?.id, `${x}, ${z}`).toBeUndefined();
        }
      }
  });

  it('stops a driven forklift at every barrier, from either side', () => {
    for (const { id, minX, maxX, minZ, maxZ } of hall.hallBarrierSolids())
      for (const side of [-1, 1]) {
        const half = (maxX - minX) / 2;
        // The end banks of mills (B11) stand 1.2 m off the west rail's middle and 0.2 m
        // off the east one's, no room for a forklift: there it is asked south of the bank.
        const besideBank =
          hall.MILL_BANKS_ON && id === (side > 0 ? 'aisle-barrier-2' : 'aisle-barrier-3');
        const z = besideBank ? minZ + 1 : (minZ + maxZ) / 2;
        const at = (out: number) =>
          hall.manualStaticBlocked((minX + maxX) / 2 + side * (half + out), z, 0.6, 0, 128);
        expect(at(0.5), `${id} from ${side}`).toBe(true);
        expect(at(0.7), `beside ${id} from ${side}`).toBe(false);
      }
  });

  it('stops somebody walking at a barrier, a desk, a stack and a rack from either side', () => {
    const { hallWalkingSolids } = hall;
    for (const id of [
      'aisle-barrier-0',
      'aisle-barrier-1',
      'aisle-barrier-2',
      'aisle-barrier-3',
      'exit-railing-front',
      'inspection-desk',
      'sacks-west-1',
      'carton-rack',
      'pallet-lift',
    ]) {
      const solid = [...hallWalkingSolids(), ...palletLineSolids()].find((s) => s.id === id)!;
      expect(solid, id).toBeDefined();
      const alongX = solid.maxX - solid.minX < solid.maxZ - solid.minZ;
      const [cx, cz] = [(solid.minX + solid.maxX) / 2, (solid.minZ + solid.maxZ) / 2];
      for (const side of [-1, 1]) {
        const at = {
          x: alongX ? cx + side * ((solid.maxX - solid.minX) / 2 + 0.6) : cx,
          y: 1.65,
          z: alongX ? cz : cz + side * ((solid.maxZ - solid.minZ) / 2 + 0.6),
        };
        for (let i = 0; i < 90; i += 1)
          hall.step(at, alongX ? -side * 0.03 : 0.004, alongX ? 0.004 : -side * 0.03);
        const gap = alongX
          ? side * (at.x - cx) - (solid.maxX - solid.minX) / 2
          : side * (at.z - cz) - (solid.maxZ - solid.minZ) / 2;
        expect(gap, `${id} from ${side}`).toBeGreaterThan(0.39);
      }
    }
  });
});

describe('with A24 off', () => {
  it('nothing in the hall is new to the walker or the forklift', async () => {
    vi.resetModules();
    window.history.replaceState({}, '', '/?terms=none');
    const { hallWalkingSolids } = await import('./hallWalkingSolids');
    const { walkingCollides } = await import('../utils/firstPersonSpawn');
    const { HALL_WALKS } = await import('./hallWalks');
    const inside = hallWalkingSolids().filter(({ minX, maxX, minZ, maxZ }) =>
      walkingCollides((minX + maxX) / 2, (minZ + maxZ) / 2)
    );
    expect(hallWalkingSolids().length - inside.length).toBeGreaterThan(120);
    expect(HALL_WALKS.lift).toEqual([
      [-21, 33],
      [-21, 10],
      [16, 10],
    ]);
  }, 120_000);
});
