import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

/**
 * The hall with a bank of three machines to each numbered mill (B11), beside
 * the hall without it. Working if the plant cannot tell the two apart, no way
 * through the hall is narrower with the banks in it, and the drawn parts meet.
 */
async function load(terms: string) {
  vi.resetModules();
  window.history.replaceState(null, '', terms);
  const [
    bank,
    places,
    site,
    obstacles,
    dressing,
    egress,
    community,
    roll,
    ports,
    columns,
    walks,
    letters,
  ] = await Promise.all([
    import('./millBank'),
    import('./incidentPlaces'),
    import('./siteLayout'),
    import('./factoryObstacles'),
    import('../components/infrastructure/hallDressingLayout'),
    import('../systems/accessibleEgress'),
    import('../simulation/communityLife'),
    import('../components/machines/MillBanks'),
    import('../components/flow/bankSightPorts'),
    import('../components/machines/millBankGeometry'),
    import('../components/game/walkDirections'),
    import('../components/machines/millBankLettering'),
  ]);
  return {
    ...bank,
    ...places,
    ...site,
    ...obstacles,
    ...dressing,
    ...egress,
    ...community,
    ...roll,
    ...ports,
    ...columns,
    ...letters,
    canJoin: walks.canJoin,
    routes: walks.WALK_ROUTES,
  };
}
type Hall = Awaited<ReturnType<typeof load>>;
type Point = readonly [number, number];
let plain: Hall;
let banked: Hall;
beforeAll(async () => {
  plain = await load('/?terms=none');
  banked = await load('/?terms=none,B11');
}, 120_000);

interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
const gap = ([x, z]: Point, b: Box) =>
  Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));

/** Every way through the hall that has a line of its own, closed loops closed. */
function ways(hall: Hall): [string, Point[]][] {
  const flat = (points: readonly (readonly [number, number, number])[]): Point[] =>
    points.map(([x, , z]) => [x, z]);
  const { forklifts } = hall.SITE_LAYOUT.routes;
  return [
    ...Object.values(forklifts).map(({ id, points }): [string, Point[]] => [
      id,
      flat([...points, points[0]]),
    ]),
    ...hall.STEP_FREE_EGRESS.map(({ zoneId, route }): [string, Point[]] => [
      zoneId,
      route.map(([x, z]): Point => [x, z]),
    ]),
    [
      'walkway west',
      [
        [-37, -43],
        [-37, 43],
      ],
    ],
    [
      'walkway east',
      [
        [37, -43],
        [37, 43],
      ],
    ],
    [
      'walkway front',
      [
        [-36, 39],
        [36, 39],
      ],
    ],
    [
      'walkway back',
      [
        [-36, -39],
        [36, -39],
      ],
    ],
  ];
}

/** The nearest standing thing to any point of a way, up to 4 m: no way here is wider than that. */
function room(hall: Hall, way: readonly Point[]) {
  const solids: Box[] = [
    ...hall.createMachineObstacles(0),
    ...hall.hallDressingSolids().filter(({ minY }) => minY < 2.2),
  ];
  let least = 4;
  for (let i = 1; i < way.length; i += 1) {
    const [a, b] = [way[i - 1], way[i]];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
    for (let s = 0; s <= steps; s += 1) {
      const at: Point = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps];
      for (const solid of solids) least = Math.min(least, gap(at, solid));
    }
  }
  return least;
}

describe('the switch', () => {
  it('leaves the hall as it was while it is off', () => {
    expect(plain.MILL_BANKS_ON).toBe(false);
    expect(plain.MILL_BANK_PARTS).toBeNull();
    const { rollerMill } = plain.SITE_LAYOUT.machineDimensions;
    expect(plain.millFloorSize(rollerMill)).toBe(rollerMill);
    const ports = [{ route: { family: 'intake' } }] as never;
    expect(plain.bankSightPorts(ports)).toBe(ports);
    for (const { id, position } of plain.SITE_LAYOUT.machines.rollerMills) {
      const box = plain.createMachineObstacles(0).find((o) => o.id === id)!;
      expect(box.maxX - box.minX).toBeCloseTo(rollerMill[0], 6);
      expect(plain.incidentPlace('bearing_overheat', id)[2]).toBe(position[2]);
    }
    expect(plain.HALL_PROPS.some(({ id }) => id === 'cart-rm101')).toBe(true);
    expect(plain.HALL_HOSES).toHaveLength(2);
  });

  it('changes nothing the plant reads: four mills, their names, places and sizes', () => {
    expect(banked.MILL_BANKS_ON).toBe(true);
    expect(banked.SITE_LAYOUT).toEqual(plain.SITE_LAYOUT);
    expect(banked.COMMUNITY_ROSTER).toEqual(plain.COMMUNITY_ROSTER);
    expect(banked.MILL_BANK_PLACES.map(({ id }) => id)).toEqual([
      'rm-101',
      'rm-102',
      'rm-103',
      'rm-104',
    ]);
    const others = (hall: Hall) => hall.createMachineObstacles(0).filter((o) => !/^rm-/.test(o.id));
    expect(others(banked)).toEqual(others(plain));
  });

  it('has each of the twelve machines answer for its own numbered mill', () => {
    const mills = banked.SITE_LAYOUT.machines.rollerMills as never;
    expect(banked.millStandOwners(mills).map(({ id }) => id)).toEqual(
      ['rm-101', 'rm-102', 'rm-103', 'rm-104'].flatMap((id) => [id, id, id])
    );
  });
});

describe('the ways through the hall', () => {
  it('leaves every forklift route, walkway and way out as wide as it was', () => {
    const before = new Map(ways(plain).map(([id, way]) => [id, room(plain, way)]));
    const after = ways(banked).map(([id, way]) => [id, room(banked, way)] as const);
    expect(after).toHaveLength(before.size);
    for (const [id, clear] of after)
      expect(clear, id).toBeGreaterThanOrEqual(before.get(id)! - 1e-9);
  });

  it('stands each bank inside the rails, clear of its neighbours and of the painted lanes', () => {
    const places = banked.MILL_BANK_PLACES;
    // The rails between the mills and the aisles stand at x -30 and 23, 0.18 thick.
    expect(places[0].minX).toBeGreaterThan(-30 + 0.09 + 0.9);
    expect(places[3].maxX).toBeLessThan(23 - 0.09 - 0.15);
    for (let i = 1; i < places.length; i += 1)
      expect(places[i].minX - places[i - 1].maxX).toBeGreaterThan(4);
  });

  it('leaves room to go between the banks, on foot and on wheels', () => {
    const between: (readonly Point[])[] = [
      [
        [-24, 33],
        [18, 33],
      ],
      banked.routes.lift,
      banked.routes.millAisle,
      [
        [-3, 33],
        [-3, 27],
      ],
      [
        [-24, 27],
        [18, 27],
      ],
    ];
    for (const path of between)
      for (const chair of [false, true])
        for (let i = 1; i < path.length; i += 1) {
          const [a, b] = [path[i - 1], path[i]];
          const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 11);
          const at = (k: number): [number, number] => [
            a[0] + ((b[0] - a[0]) * k) / parts,
            a[1] + ((b[1] - a[1]) * k) / parts,
          ];
          for (let k = 0; k < parts; k += 1)
            expect(banked.canJoin(at(k), at(k + 1), false, chair, 128), `${a} to ${b}`).toBe(true);
        }
  });

  it('clears the floor round each bank of racks, benches and loads', () => {
    for (const place of banked.MILL_BANK_PLACES)
      for (const solid of banked.hallDressingSolids())
        if (solid.onFloor)
          expect(
            solid.maxX > place.minX - 1.2 &&
              solid.minX < place.maxX + 1.2 &&
              solid.maxZ > place.minZ - 1.5 &&
              solid.minZ < place.maxZ + 3,
            `${solid.id} by ${place.id}`
          ).toBe(false);
  });

  it('keeps the spill kit, and an incident in front where it can be reached', () => {
    expect(banked.HALL_PROPS.some(({ id }) => id === 'spill-kit-milling')).toBe(true);
    for (const place of banked.MILL_BANK_PLACES) {
      const [x, , z] = banked.incidentPlace('bearing_overheat', place.id);
      // The beacon's ring on the floor is 1.25 m in radius, and clears the plinth.
      expect(gap([x, z], place)).toBeGreaterThan(1.25);
      expect(gap([x, z], place)).toBeLessThan(1.5);
      // Clear of whoever stands at the controls.
      expect(Math.hypot(x - place.operator.x, z - place.operator.z)).toBeGreaterThan(2);
    }
  });
});

describe('the drawn bank', () => {
  const bounds = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    return g.boundingBox!;
  };

  it('joins three real-size machines on one plinth', () => {
    const { MILL_BANK, MILL_BANK_PARTS } = banked;
    const stand = bounds(MILL_BANK_PARTS!.stand);
    const frame = bounds(MILL_BANK_PARTS!.frame);
    // Shoulder to shoulder: each fills its pitch to within a hand's width.
    const length = stand.max.x - stand.min.x;
    expect(length).toBeGreaterThan(MILL_BANK.pitch - 0.1);
    expect(length).toBeLessThan(MILL_BANK.pitch + 0.02);
    // The feed neck meets the port the plant's pipes already use.
    expect(stand.max.y).toBeCloseTo(MILL_BANK.feed.y, 1);
    expect(stand.min.y).toBeGreaterThan(0);
    expect(stand.min.y).toBeLessThanOrEqual(MILL_BANK.plinth.top + 1e-6);
    expect(frame.max.x - frame.min.x).toBeLessThanOrEqual(MILL_BANK.plinth.length + 0.02);
    // Nothing reaches further than the body a player meets.
    const box = banked.createMachineObstacles(0).find(({ id }) => id === 'rm-102')!;
    const [x, , z] = banked.SITE_LAYOUT.machines.rollerMills[1].position;
    for (const part of [stand, frame, bounds(MILL_BANK_PARTS!.controls)]) {
      expect(z + part.max.z).toBeLessThan(box.maxZ + 0.02);
      expect(z + part.min.z).toBeGreaterThan(box.minZ - 0.02);
    }
    expect(x + frame.max.x).toBeLessThan(box.maxX + 0.02);
  });

  it('ends each machine in one paint, for a cutaway of the next one bares that end', () => {
    // Two paints in one plane show through each other in squares and stripes.
    for (const [glazed, mid] of [
      [false, false],
      [true, false],
      [true, true],
    ]) {
      const g = banked.createMillStandGeometry(false, glazed, mid).toNonIndexed();
      const { min, max } = bounds(g);
      const p = g.getAttribute('position');
      const c = g.getAttribute('color');
      for (const [side, end] of [
        [-1, -min.x],
        [1, max.x],
      ]) {
        const paints = new Set<string>();
        for (let i = 0; i < p.count; i += 3)
          if ([0, 1, 2].every((k) => side * p.getX(i + k) > end - 0.001))
            paints.add([c.getX(i), c.getY(i), c.getZ(i)].join());
        expect(paints.size, `glazed ${glazed}, mid ${mid}, side ${side}`).toBe(1);
      }
    }
  });

  it('writes each bank’s own number inside its two boards', () => {
    const { MILL_BANK, createMillBankNumbers } = banked;
    const { front, west } = MILL_BANK.plates;
    for (const { id } of banked.SITE_LAYOUT.machines.rollerMills) {
      const g = createMillBankNumbers([{ id, position: [0, 0, 0] }])!;
      const { min, max } = bounds(g);
      expect(max.x, id).toBeCloseTo(front.x + front.width / 2, 2);
      expect(max.y, id).toBeCloseTo(front.y + front.height / 2, 2);
      expect(min.y, id).toBeCloseTo(west.y - west.height / 2, 2);
      // The letters stand proud of their board, and none runs over its edge.
      const p = g.getAttribute('position');
      let widest = 0;
      for (let i = 0; i < p.count; i += 1)
        if (p.getX(i) > -1 && p.getZ(i) > front.z + 0.03)
          widest = Math.max(widest, Math.abs(p.getX(i) - front.x));
      expect(widest, id).toBeGreaterThan(front.width * 0.25);
      expect(widest, id).toBeLessThan(front.width / 2 - 0.08);
    }
    expect(createMillBankNumbers([{ id: 'mill', position: [0, 0, 0] }])).toBeNull();
  });

  it('brings the feed down in bold columns that meet the glass, or the machines without it', () => {
    const { MILL_BANK, createMillFeedColumnsGeometry } = banked;
    // The posts that carry the duct stand on the machines, either side of each column.
    const foot = (g: THREE.BufferGeometry, x: number) => {
      const p = g.getAttribute('position');
      let least = Infinity;
      for (let i = 0; i < p.count; i += 1)
        if (Math.abs(p.getX(i) - x) < 0.5) least = Math.min(least, p.getY(i));
      return least;
    };
    const glazed = createMillFeedColumnsGeometry(true, true);
    const plainFeed = createMillFeedColumnsGeometry(false, true);
    for (const x of MILL_BANK.offsets) {
      expect(foot(glazed, x)).toBeCloseTo(MILL_BANK.column.bottom, 1);
      expect(foot(plainFeed, x)).toBeCloseTo(MILL_BANK.feed.y, 1);
    }
    // Bold: over half a metre through, against the plant's 0.38 m pipe.
    expect(MILL_BANK.column.radius * 2).toBeGreaterThan(0.38 * 1.4);
    expect(bounds(glazed).max.x).toBeLessThan(banked.MILL_BANK_HALF_LENGTH);
  });

  it('shows the plant’s own reading in each of the three glasses', () => {
    const port = {
      route: { family: 'intake' },
      machineId: 'rm-103',
      position: new THREE.Vector3(4, 2.636, 30),
      kgPerSecond: 1.5,
      maizeFraction: 0.2,
    };
    const three = banked.bankSightPorts([port as never]);
    expect(three.map(({ position }) => position.x).sort((a, b) => a - b)).toEqual([1.1, 4, 6.9]);
    port.kgPerSecond = 0;
    expect(three.map(({ kgPerSecond }) => kgPerSecond)).toEqual([0, 0, 0]);
    const out = { ...port, route: { family: 'lift' } } as never;
    expect(banked.bankSightPorts([out])).toEqual([out]);
  });

  it('can be packed with the hall’s other still parts, and stays within its budget', () => {
    const { MILL_BANK_PARTS: parts, createMillFeedColumnsGeometry } = banked;
    const columns = createMillFeedColumnsGeometry(true, true);
    const count = (g: THREE.BufferGeometry) =>
      (g.index?.count ?? g.getAttribute('position').count) / 3;
    for (const g of [...Object.values(parts!), columns]) {
      expect(g.index?.count ?? g.getAttribute('position').count).toBeLessThanOrEqual(24_000);
      expect(g.getAttribute('position').count).toBeLessThanOrEqual(32_767);
      for (const value of g.getAttribute('position').array)
        if (!Number.isFinite(value)) throw new Error('a corner at no place');
    }
    const hall =
      12 * count(parts!.stand) +
      4 * (count(parts!.frame) + count(parts!.controls) + count(columns)) +
      16 * count(parts!.wheel);
    expect(hall).toBeLessThan(75_000);
  });

  it('turns the belt wheels with the rolls, and stands still when they do', () => {
    const wheels = new THREE.InstancedMesh(
      banked.MILL_BANK_PARTS!.wheel,
      undefined,
      4 * banked.MILL_BANK_WHEEL_COUNT
    );
    const mill = banked.SITE_LAYOUT.machines.rollerMills[2] as never;
    const pose = (spin: number) => {
      banked.writeMillBankPose(null, wheels, 2, mill, 0, spin);
      return [...wheels.instanceMatrix.array];
    };
    const at = pose(1);
    expect(pose(1)).toEqual(at);
    expect(pose(1.2)).not.toEqual(at);
  });
});
