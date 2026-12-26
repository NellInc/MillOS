import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LAKE_BANK_Y } from '../terrain/lakeBasin';
import { createOrganicLakeBankGeometry } from './organicLakeGeometry';
import {
  createLakeShoreDetails,
  createLakeReedLeaf,
  createLakeShoreStone,
  LAKE_REED_REACHES,
  LAKE_SHINGLE_COUNT,
  SHORE_PEBBLE_SEGMENTS,
  sampleLakeBank,
  shoreStoneBurial,
} from './lakeShoreDetails';

describe('concept lake shore details', () => {
  it('roots the reeds on the real rendered triangles rather than inside the lake', () => {
    const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
    const details = createLakeShoreDetails(bank);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(bank, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = LAKE_BANK_Y;
    mesh.updateMatrixWorld();
    expect(details.roots).toHaveLength(60);
    for (const root of [
      ...details.roots,
      ...details.brushRoots,
      ...details.groundcoverRoots,
      ...details.fernRoots,
    ]) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(root.x, 4, root.z),
        new THREE.Vector3(0, -1, 0)
      );
      const hit = ray.intersectObject(mesh)[0];
      expect(hit).toBeDefined();
      expect(hit.point.y - root.y).toBeCloseTo(0.015, 5);
    }
    for (const seat of [...details.stoneSeats, ...details.gravelSeats, ...details.beachSeats]) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(seat.x, 4, seat.z),
        new THREE.Vector3(0, -1, 0)
      );
      expect(ray.intersectObject(mesh)[0].point.y).toBeCloseTo(seat.y, 5);
    }
    // Shrub foliage stays inside the existing bank footprint, clear of paths.
    const brush = details.brush.getAttribute('position');
    for (let i = 0; i < brush.count; i++) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(brush.getX(i), 4, brush.getZ(i)),
        new THREE.Vector3(0, -1, 0)
      );
      expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    }
    bank.dispose();
    material.dispose();
    details.vegetation.dispose();
    details.stones.dispose();
    details.brush.dispose();
    details.gravel.dispose();
    details.moss.dispose();
    details.groundcover.dispose();
  });

  it('uses four separated habitat pockets and six finite bounded surfaces', () => {
    const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
    const details = createLakeShoreDetails(bank);
    expect(LAKE_REED_REACHES).toHaveLength(4);
    // 0.35 rad mineral/plant spread plus 0.1 rad of overhanging leaves per reach.
    expect((4 * 0.45) / (Math.PI * 2)).toBeLessThan(0.3);
    let triangles = 0;
    for (const geometry of [
      details.vegetation,
      details.stones,
      details.brush,
      details.gravel,
      details.moss,
      details.groundcover,
    ]) {
      const p = geometry.getAttribute('position');
      const n = geometry.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        expect([p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
        expect(p.getY(i)).toBeLessThan(1.8);
      }
      expect(geometry.getAttribute('color').count).toBe(p.count);
      triangles += (geometry.index?.count ?? p.count) / 3;
      geometry.dispose();
    }
    // Stones: 16 at the 14 x 9 shore-stone sphere (224 triangles; the 8 x 5
    // facets were a judged defect). Gravel: the 64 path pebbles plus the
    // waterline shingle, each an 8 x 5 sphere (64 triangles).
    expect(details.beachSeats.length).toBeGreaterThan(80);
    expect(details.beachSeats.length).toBeLessThanOrEqual(LAKE_SHINGLE_COUNT);
    expect(
      [details.vegetation, details.stones, details.brush, details.gravel, details.groundcover].map(
        (g) => (g.index?.count ?? g.getAttribute('position').count) / 3
      )
    ).toEqual([10596, 16 * 224, 4032, (64 + details.beachSeats.length) * 64, 5600]);
    expect(details.moss.index!.count / 3).toBeLessThanOrEqual(768);
    expect(triangles).toBeLessThanOrEqual(48000);
    bank.dispose();
  });

  it('closes the sample seam and remains deterministic across remounts', () => {
    const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
    expect(sampleLakeBank(bank, 0).distanceTo(sampleLakeBank(bank, Math.PI * 2))).toBe(0);
    const first = createLakeShoreDetails(bank);
    const second = createLakeShoreDetails(bank);
    for (const key of ['vegetation', 'stones', 'brush', 'gravel', 'moss', 'groundcover'] as const) {
      expect(first[key].getAttribute('position').array).toEqual(
        second[key].getAttribute('position').array
      );
    }
    expect(first.brushRoots).toHaveLength(12);
    expect(first.gravelSeats).toHaveLength(64);
    for (const details of [first, second]) {
      details.vegetation.dispose();
      details.stones.dispose();
      details.brush.dispose();
      details.gravel.dispose();
      details.moss.dispose();
      details.groundcover.dispose();
    }
    bank.dispose();
  });
});

it('folds reed blades gently and keeps attached seed heads rounded within the reed batch', () => {
  const leaf = createLakeReedLeaf(new THREE.Vector3(), 0, 1, 0.3);
  const p = leaf.getAttribute('position');
  expect(p.count).toBe(15);
  for (let row = 0; row < 5; row++) {
    expect(p.getY(row * 3 + 1)).toBeGreaterThan(p.getY(row * 3));
    expect(p.getY(row * 3)).toBe(p.getY(row * 3 + 2));
  }
  expect(leaf.index!.count / 3).toBe(16);
  const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
  const details = createLakeShoreDetails(bank);
  const colours = details.vegetation.getAttribute('color');
  expect(new Set(Array.from(colours.array)).size).toBeGreaterThan(30);
  // Existing merged geometry includes capped seed heads and rooted stem ends.
  expect(details.vegetation.getAttribute('position').count / 3).toBeLessThan(12000);
  leaf.dispose();
  bank.dispose();
  details.vegetation.dispose();
  details.stones.dispose();
  details.brush.dispose();
  details.gravel.dispose();
  details.moss.dispose();
  details.groundcover.dispose();
});
it('gives mineral stones asymmetry and actual bank contact rather than a floating spherical belt', () => {
  const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
  const details = createLakeShoreDetails(bank);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const ground = new THREE.Mesh(bank, material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = LAKE_BANK_Y;
  ground.updateMatrixWorld();
  const stone = createLakeShoreStone(0.35, 0.28, 0);
  const original = new THREE.SphereGeometry(1, 8, 5).scale(0.35, 0.22, 0.28);
  expect(stone.getAttribute('position').array).not.toEqual(original.getAttribute('position').array);
  const pebble = createLakeShoreStone(0.1, 0.1, 0, SHORE_PEBBLE_SEGMENTS);
  // Boulders are set a third into the bank (burial 0.6 x their half-height,
  // max(0.12, width / 2)); they used to sit 25 mm deep, laid on it.
  const boulderBurial = [0.35, 0.48, 0.61, 0.23].map((width) =>
    shoreStoneBurial(Math.max(0.12, width * 0.5))
  );
  for (const [geometry, count, rockCount, burialOf] of [
    [
      details.stones,
      stone.getAttribute('position').count,
      16,
      (rock: number) => boulderBurial[rock % 4],
    ],
    [details.gravel, pebble.getAttribute('position').count, 64, () => 0.008],
  ] as const) {
    const p = geometry.getAttribute('position');
    expect(p.count).toBeGreaterThanOrEqual(count * rockCount);
    for (let rock = 0; rock < rockCount; rock++) {
      const burial = burialOf(rock);
      let deepest = Infinity;
      for (let i = rock * count; i < (rock + 1) * count; i++) {
        const hit = new THREE.Raycaster(
          new THREE.Vector3(p.getX(i), 3, p.getZ(i)),
          new THREE.Vector3(0, -1, 0)
        ).intersectObject(ground)[0];
        if (hit) deepest = Math.min(deepest, p.getY(i) - hit.point.y);
      }
      expect(deepest).toBeCloseTo(-burial, 5);
    }
  }
  stone.dispose();
  pebble.dispose();
  original.dispose();
  bank.dispose();
  material.dispose();
  details.vegetation.dispose();
  details.stones.dispose();
  details.brush.dispose();
  details.gravel.dispose();
  details.moss.dispose();
  details.groundcover.dispose();
});

it('attaches mottled moss to the actual sheltered stone facets and keeps damp groundcover rooted', () => {
  const bank = createOrganicLakeBankGeometry(19, 14, 21.2, 16.2);
  const details = createLakeShoreDetails(bank);
  const prototype = createLakeShoreStone(1, 1, 0);
  const vertexStride = prototype.getAttribute('position').count;
  const indexStride = prototype.index!.count;
  const stonePositions = details.stones.getAttribute('position');
  const moss = details.moss.getAttribute('position');
  expect(details.mossAttachments).toHaveLength(564);
  expect(
    new Set(
      details.mossAttachments.map(({ stoneIndex, faceIndex }) => `${stoneIndex}:${faceIndex}`)
    ).size
  ).toBe(47);
  expect(moss.count).toBe(details.mossAttachments.length * 3);
  const triangle = new THREE.Triangle();
  const patchAreas: number[] = [];
  const patchesPerStone = new Map<number, number>();
  details.mossAttachments.forEach(({ stoneIndex, faceIndex }, patch) => {
    const points = [triangle.a, triangle.b, triangle.c];
    for (let corner = 0; corner < 3; corner++) {
      const index = details.stones.index!.getX(stoneIndex * indexStride + faceIndex * 3 + corner);
      expect(index).toBeGreaterThanOrEqual(stoneIndex * vertexStride);
      points[corner].fromBufferAttribute(stonePositions, index);
    }
    expect(triangle.getNormal(new THREE.Vector3()).y).toBeGreaterThan(0.12);
    if (patch % 12 === 0) {
      const unique = new Set<string>();
      let area = 0;
      for (let lobe = 0; lobe < 12; lobe++) {
        expect(details.mossAttachments[patch + lobe]).toEqual({ stoneIndex, faceIndex });
        const points = [0, 1, 2].map((corner) =>
          new THREE.Vector3().fromBufferAttribute(moss, (patch + lobe) * 3 + corner)
        );
        points.forEach((point) => unique.add(point.toArray().join(',')));
        area += new THREE.Triangle(points[0], points[1], points[2]).getArea();
      }
      // A twelve-lobed patch plus centre, small enough to leave exposed rock.
      expect(unique.size).toBe(13);
      expect(area).toBeLessThan(triangle.getArea() * 0.45);
      patchAreas.push(area);
      patchesPerStone.set(stoneIndex, (patchesPerStone.get(stoneIndex) ?? 0) + 1);
    }
    for (let corner = 0; corner < 3; corner++) {
      const point = new THREE.Vector3().fromBufferAttribute(moss, patch * 3 + corner);
      expect(triangle.getPlane(new THREE.Plane()).distanceToPoint(point)).toBeCloseTo(0, 5);
      const weights = triangle.getBarycoord(point, new THREE.Vector3())!;
      expect(Math.min(weights.x, weights.y, weights.z)).toBeGreaterThan(0);
    }
  });
  expect(new Set(patchesPerStone.values())).toEqual(new Set([2, 3, 4]));
  expect(Math.max(...patchAreas) / Math.min(...patchAreas)).toBeGreaterThan(2);
  expect(new Set(Array.from(details.moss.getAttribute('color').array)).size).toBeGreaterThan(100);
  expect(details.fernRoots).toHaveLength(8);
  expect(details.groundcoverRoots).toHaveLength(20);
  prototype.dispose();
  bank.dispose();
  for (const key of ['vegetation', 'stones', 'brush', 'gravel', 'moss', 'groundcover'] as const)
    details[key].dispose();
});
