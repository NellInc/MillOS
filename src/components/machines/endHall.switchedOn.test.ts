// The machines' last faults inside the hall (`endHall`), and the tests of what they
// touch once more with it on.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=endHall,B1,B2,B19'));
await import('../facilities/facilityLayout.test');
await import('../infrastructure/zoneWayfindingSigns.test');
await import('../infrastructure/oldMill/oldMill.test');
await import('../infrastructure/OptimizedFactoryInfrastructure.test');
await import('../infrastructure/packingFlour.test');
await import('../facilities/facilityAccess.test');
await import('../scenery/selfCoplanarFaces.test');
await import('./machineFinishGeometry.test');
await import('./machinePartGeometry.test');
await import('./sifterSuspension.test');
await import('./sifterOutletMotion.test');
await import('./galvanisedSilo.test');

const { createHandPackerGeometry, HAND_PACKERS, handSackPosition, SCALE_PLATE, SPOUT_LIP } =
  await import('./handPacker');
const { getHandSack, HAND_SACK_BAND, HAND_SACK_SIZE } = await import('./handSack');
const { createCanePairGeometry, createSifterGantryGeometry } = await import('./sifterHang');
const { FIGURE_CELLS, loadPieces, sackPieces } = await import('./MachineFigures');
const { LENS_GLOW, litLens } = await import('./StackLampLight');
const { guardSpan } = await import('./wheelGuard');
const { counterCell } = await import('./PackerCounters');
const { buildZoneSignFixings } = await import('../infrastructure/OptimizedFactoryInfrastructure');
const soft = await import('../facilities/softThings');

const sound = (g: THREE.BufferGeometry) => {
  for (const name of ['position', 'normal'] as const)
    expect([...g.getAttribute(name).array].every(Number.isFinite), `${g.name} ${name}`).toBe(true);
};

describe('a hand packer', () => {
  it('stands on its plate, inside the outline of the cabinet it replaces', () => {
    expect(HAND_PACKERS).toBe(true);
    const g = createHandPackerGeometry();
    sound(g);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(min.y).toBeGreaterThan(0.17);
    expect(Math.max(-min.x, max.x)).toBeLessThan(1.25);
    // The scale is the furthest thing forward, and clear of the guard posts.
    expect(max.z).toBeLessThan(1.7);
    expect((g.index?.count ?? 0) / 3).toBeLessThan(11_000);
  });

  it('casts its shadow with the big pieces alone, and they reach its whole outline', () => {
    const g = createHandPackerGeometry();
    const { casting } = g.userData as { casting: number };
    expect(casting % 3).toBe(0);
    expect(casting / 3).toBeLessThan(3_000);
    const at = g.getAttribute('position');
    const box = new THREE.Box3();
    const corner = new THREE.Vector3();
    for (let i = 0; i < casting; i++)
      box.expandByPoint(corner.fromBufferAttribute(at, g.index!.getX(i)));
    g.computeBoundingBox();
    expect(g.boundingBox!.min.distanceTo(box.min)).toBeLessThan(0.3);
    expect(g.boundingBox!.max.distanceTo(box.max)).toBeLessThan(0.3);
  });

  it('has its sack on the scale and the spout in its mouth', () => {
    const sack = getHandSack('strong');
    sound(sack);
    const [, y] = handSackPosition([0, 0, 0]);
    const at = sack.getAttribute('position');
    let foot = Infinity;
    let narrow = Infinity;
    let wide = 0;
    for (let i = 0; i < at.count; i++) {
      const up = y + at.getY(i) * HAND_SACK_SIZE[1];
      const out = Math.hypot(at.getX(i) * HAND_SACK_SIZE[0], at.getZ(i) * HAND_SACK_SIZE[2]);
      foot = Math.min(foot, up);
      wide = Math.max(wide, Math.abs(at.getX(i)) * HAND_SACK_SIZE[0]);
      if (Math.abs(up - SCALE_PLATE.y - HAND_SACK_BAND.y) < HAND_SACK_BAND.high)
        narrow = Math.min(narrow, out);
    }
    expect(foot - SCALE_PLATE.y).toBeGreaterThanOrEqual(0);
    expect(foot - SCALE_PLATE.y).toBeLessThan(0.006);
    // Broad below, and drawn in round the pipe without entering it.
    expect(wide * 2).toBeGreaterThan(0.5);
    expect(narrow).toBeGreaterThan(0.08);
    expect(narrow).toBeLessThan(HAND_SACK_BAND.radius + 0.012);
    expect(SPOUT_LIP).toBeLessThan(SCALE_PLATE.y + HAND_SACK_BAND.y);
  });
});

it('shows what the machine is doing, and always in the same number of pieces', () => {
  expect(sackPieces(70)).toHaveLength(sackPieces(0).length);
  expect(loadPieces(100)).toHaveLength(loadPieces(0).length);
  const cells = loadPieces(74).map((piece) => piece[4]);
  expect(cells.slice(1, 5)).toEqual([
    counterCell(74, 2),
    counterCell(74, 3),
    counterCell(74, 4),
    FIGURE_CELLS.percent,
  ]);
  const bar = (load: number) => loadPieces(load).find((p) => p[4] === FIGURE_CELLS.lit)![2];
  expect(bar(50) / bar(100)).toBeCloseTo(0.5, 6);
});

it('lights the lens that the machine has lit, brighter than any paint, and the rest are dark', () => {
  for (const { on, off } of Object.values(LENS_GLOW)) {
    expect(Math.max(on.r, on.g, on.b)).toBeGreaterThan(1);
    expect(Math.max(off.r, off.g, off.b)).toBeLessThan(0.1);
  }
  const none = new THREE.InstancedBufferAttribute(new Float32Array(9), 3);
  expect(litLens(none, 0)).toBe(-1);
});

it('hangs a sifter on canes that end in their shoes and pass clear of the trays', () => {
  const canes = createCanePairGeometry();
  sound(canes);
  canes.computeBoundingBox();
  expect(canes.boundingBox!.min.y).toBeGreaterThan(-0.56);
  expect(canes.boundingBox!.max.y).toBeLessThan(0.56);
  sound(createSifterGantryGeometry());
});

it('covers both wheels and the belt between them', () => {
  const drive = { y: 1.4, z: 0.2, radius: 0.4 };
  const motor = { y: 0.6, z: -0.5, radius: 0.15 };
  for (const { y, z, radius } of [drive, motor]) {
    const [low, high] = guardSpan(z, drive, motor)!;
    expect(low).toBeLessThan(y - radius);
    expect(high).toBeGreaterThan(y + radius);
  }
  expect(guardSpan(3, drive, motor)).toBeNull();
});

it('carries every zone sign on rails that reach a column', () => {
  const fixings = buildZoneSignFixings();
  expect(fixings.length).toBeGreaterThan(20);
  for (const { position, scale } of fixings) {
    expect([...position, ...(scale as readonly number[])].every(Number.isFinite)).toBe(true);
    expect(Math.min(...(scale as readonly number[]))).toBeGreaterThan(0);
  }
});

describe('what gives in the staff rooms', () => {
  const drawn = (build: (draw: Parameters<typeof soft.drawJugOfFlowers>[0]) => void) => {
    const box = new THREE.Box3();
    let triangles = 0;
    build((_key, g) => {
      sound(g);
      g.computeBoundingBox();
      box.union(g.boundingBox!);
      triangles += (g.index?.count ?? g.getAttribute('position').count) / 3;
    });
    return { box, triangles };
  };

  it('has a seat that is still a seat', () => {
    const g = soft.cushion([0.8, 0.16, 0.6], { sat: 0.03 });
    sound(g);
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(0.75);
    expect(size.x).toBeLessThan(0.84);
    expect(size.y).toBeLessThan(0.19);
  });

  it('hangs the curtain from its rail to just off the floor, clear of the couch', () => {
    const { box, triangles } = drawn((draw) =>
      soft.drawGatheredCurtain(draw, { at: [0, 0, 0], rail: 2.28, wide: 0.36 }, ['#fff', '#000'])
    );
    expect(box.min.y).toBeGreaterThan(0.03);
    expect(box.min.y).toBeLessThan(0.12);
    expect(box.max.y).toBeLessThanOrEqual(2.28);
    expect(box.max.x).toBeLessThan(0.11);
    expect(box.max.z - box.min.z).toBeGreaterThan(0.3);
    expect(triangles).toBeLessThan(2_000);
  });

  it('stands the jug on the table with its flowers above it', () => {
    const { box, triangles } = drawn((draw) => soft.drawJugOfFlowers(draw, [0, 0.745, 0]));
    expect(box.min.y).toBeGreaterThan(0.742);
    expect(box.max.y).toBeGreaterThan(1);
    expect(triangles).toBeLessThan(3_000);
  });
});
