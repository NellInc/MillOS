import { beforeAll, describe, expect, it, vi } from 'vitest';
import { END_OF_LINE_FOOTPRINTS } from '../components/conveyors/endOfLineLayout';
import {
  FORKLIFT_MOBILITY_EXTRA_CLEARANCE,
  FORKLIFT_PEDESTRIAN_CORRIDOR,
} from '../simulation/vehicles/forkliftWork';

type XZ = readonly [number, number];

/** The modules that read the switch once, loaded again with it on or off. */
async function load(on: boolean) {
  vi.resetModules();
  const terms = await import('../runtime/visualTerms');
  await import('../runtime/artSwitches');
  terms.setVisualTerm('artB18', on ? 1 : 0);
  return {
    lab: await import('./flourLab'),
    access: await import('./accessibilityLayout'),
    life: await import('../simulation/communityLife'),
    walls: await import('../utils/walkingObstacles'),
    rooms: await import('../components/facilities/facilityLayout'),
    obstacles: await import('./factoryObstacles'),
    site: await import('./siteLayout'),
    crew: await import('./forkliftCrewLayout'),
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;

const toSegment = ([x, z]: XZ, a: readonly number[], b: readonly number[]) => {
  const dx = b[0] - a[0],
    dz = b[2] - a[2];
  const t = Math.max(
    0,
    Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))
  );
  return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t);
};

describe('the flour laboratory, switched off', () => {
  it('leaves the bench, the tea table, the rooms and the walls as they were', async () => {
    const off = await load(false);
    expect(off.lab.FLOUR_LAB_ON).toBe(false);
    expect(off.access.QC_BENCH.post).toEqual([-20, 0, 1.75]);
    expect(off.access.QC_BREAK_TABLE.place).toEqual([-23.6, 0, 5.85]);
    expect(off.rooms.STAFF_ROOM.tables.map((t) => t.id)).toEqual([
      'staff-table-south',
      'staff-table-north',
    ]);
    expect(off.walls.walkingObstacleBlocks(-22.4, 0.5, 0.1)).toBe(false);
    const person = off.life.COMMUNITY_ROSTER.find((p) => p.id === off.lab.FLOUR_TESTER)!;
    expect(person.phase).toBe(1.15);
    expect(person.stops).toHaveLength(6);
  }, 60_000);
});

describe('the flour laboratory, switched on', () => {
  let on: Loaded;
  let way: { x: number; z: number; walking: boolean }[];
  const samples = 1600;
  beforeAll(async () => {
    on = await load(true);
    const me = on.life.COMMUNITY_ROSTER.find((p) => p.id === on.lab.FLOUR_TESTER)!;
    way = Array.from({ length: samples }, (_, i) => {
      const at = on.life.sampleCommunityPerson(me, (i / samples) * 4);
      return { x: at.position[0], z: at.position[2], walking: at.activity === 'walking' };
    });
  }, 60_000);

  it('takes tea in the staff room, and nothing to eat or drink stays on the hall floor', () => {
    const { interior } = on.rooms.STAFF_ROOM;
    const { centre, radius, place } = on.access.QC_BREAK_TABLE;
    expect(centre[0] - radius).toBeGreaterThan(interior.minX);
    expect(centre[0] + radius).toBeLessThan(interior.maxX);
    expect(centre[2] - radius).toBeGreaterThan(interior.minZ);
    expect(centre[2] + radius).toBeLessThan(interior.maxZ);
    expect(way.some((p) => Math.hypot(p.x - place[0], p.z - place[2]) < 0.05)).toBe(true);
  });

  it('keeps one side of the tea table free of chairs, with room to roll up to it', () => {
    const { place, centre } = on.lab.STAFF_TEA_TABLE;
    const seats = on.rooms.FACILITY_SEATS.filter((s) => s.room === 'staff-room');
    for (const seat of seats)
      expect(
        Math.hypot(seat.position[0] - place[0], seat.position[2] - place[2]),
        seat.id
      ).toBeGreaterThan(0.95);
    // Straight in from the door side, a wheelchair wide, up to the footplate.
    for (let x = place[0] - 1.3; x <= place[0] - 0.15; x += 0.05)
      expect(on.walls.walkingObstacleBlocks(x, centre[2], 0.38), `${x}`).toBe(false);
  });

  it('has a doorway and a turning circle for a wheelchair, and walls that stop the player', () => {
    const { door, turning, minZ, wall } = on.lab.FLOUR_LAB;
    expect(door.halfWidth * 2).toBeGreaterThanOrEqual(1);
    for (let z = minZ - 0.9; z <= turning.z; z += 0.05)
      expect(on.walls.walkingObstacleBlocks(door.x, z, 0.45), `${z}`).toBe(false);
    for (const solid of on.lab.flourLabSolids()) {
      const dx = Math.max(solid.minX - turning.x, 0, turning.x - solid.maxX);
      const dz = Math.max(solid.minZ - turning.z, 0, turning.z - solid.maxZ);
      expect(Math.hypot(dx, dz), solid.id).toBeGreaterThanOrEqual(turning.radius);
    }
    expect(on.walls.walkingObstacleBlocks(door.x + 1.5, minZ + wall / 2, 0.1)).toBe(true);
    expect(on.walls.walkingObstacleBlocks(-22.4, 1.5, 0.1)).toBe(true);
  });

  it('goes a clear, level way between the two', () => {
    const fixtures = [
      ...on.obstacles.createMachineObstacles(0),
      ...on.obstacles.createConveyorObstacles(),
      ...on.obstacles.DOCK_PLATFORM_OBSTACLES,
      ...END_OF_LINE_FOOTPRINTS,
    ];
    const r = 0.36;
    const near = (p: XZ, q: readonly number[]) => Math.hypot(p[0] - q[0], p[1] - q[2]) < 0.65;
    for (const { x, z } of way) {
      // Knees go under the bench and under the table.
      if (near([x, z], on.lab.FLOUR_LAB.post) || near([x, z], on.lab.STAFF_TEA_TABLE.place))
        continue;
      const label = `${x.toFixed(2)}, ${z.toFixed(2)}`;
      expect(on.walls.walkingObstacleBlocks(x, z, r), label).toBe(false);
      expect(
        fixtures.some((b) => x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ),
        label
      ).toBe(false);
    }
    for (const [, y] of on.lab.FLOUR_LAB_TO_TEA) expect(y).toBeLessThan(0.02);
  });

  it('makes no forklift wait and crosses no crew strip', () => {
    const strip = FORKLIFT_PEDESTRIAN_CORRIDOR + FORKLIFT_MOBILITY_EXTRA_CLEARANCE;
    for (const { x, z } of way) {
      for (const route of Object.values(on.site.SITE_LAYOUT.routes.forklifts))
        for (let i = 0; i < route.points.length; i++)
          expect(
            toSegment([x, z], route.points[i], route.points[(i + 1) % route.points.length]),
            route.id
          ).toBeGreaterThan(strip + 0.5);
      for (const site of on.crew.FORKLIFT_CREW_SITES)
        expect(toSegment([x, z], site.stand, site.bench)).toBeGreaterThan(8);
    }
  });

  it('meets nobody on the way, at any hour of the loop', () => {
    // The three who come to the same table for tea are held apart by constants/teaBreak.test.ts.
    const atTea = [
      on.lab.FLOUR_TESTER,
      'mill-operator-west',
      'mill-operator-east',
      'mill-engineer',
    ];
    const others = on.life.COMMUNITY_ROSTER.filter(
      (p) => p.district === 'mill' && !atTea.includes(p.id)
    );
    for (const other of others) {
      let closest = Infinity;
      for (let i = 0; i < samples; i += 4) {
        const at = on.life.sampleCommunityPerson(other, (i / samples) * 4).position;
        closest = Math.min(closest, Math.hypot(at[0] - way[i].x, at[2] - way[i].z));
      }
      // The technician is the one she goes to: she pours her flour into the sieve he holds (C13).
      expect(closest, other.id).toBeGreaterThan(other.id === 'mill-quality' ? 0.75 : 2);
    }
  });
});
