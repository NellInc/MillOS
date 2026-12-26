import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { setVisualTerm } from '../../runtime/visualTerms';
import { paintGroundMends } from '../../textures/groundMends';
import { buildMendGeometry, LEAF_MOST, strewGround } from './GroundFine';
import { WEIGHBRIDGE_DECK } from '../exterior/Weighbridge';
import {
  WEIGHED,
  groundMends,
  looseGroundHere,
  readLooseGround,
  type LooseGround,
} from './groundFineLayout';
import { DROP_YARD_MENDS } from './dropYardWear';
import { yardConcreteMends } from './yardCracks';
import { YARD_BEDS, shippingLaneDistance } from './yardGroundLayout';

const pools = () =>
  [1400, LEAF_MOST].map(
    (most) => new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), most)
  ) as [THREE.InstancedMesh, THREE.InstancedMesh];

afterEach(() => void setVisualTerm('artD20', 0));

describe('cracks, mends and what lies loose (D13)', () => {
  it('mends the road and the yard’s lanes by chance, and other ground only where it is drawn', () => {
    setVisualTerm('artD20', 0);
    const drawn = [...yardConcreteMends(), ...DROP_YARD_MENDS];
    const onRoad = (x: number, z: number) =>
      (Math.abs(z) > 105 && x * Math.sign(z) > 12 && x * Math.sign(z) < 28) ||
      drawn.some((m) => m.x === x && m.z === z);
    expect(groundMends().every(({ x, z }) => onRoad(x, z))).toBe(true);
    setVisualTerm('artD20', 1);
    const all = groundMends();
    expect(all.length).toBeGreaterThan(40);
    expect(new Set(all.map(({ kind }) => kind)).size).toBe(4);
    for (const { x, z } of all)
      if (!onRoad(x, z))
        expect(
          z > 0 ? shippingLaneDistance(x, z, true) : shippingLaneDistance(-x, -z, false)
        ).toBeLessThan(0);
    // The same mends every time, and one flat sheet for all of them.
    expect(groundMends()).toEqual(all);
    const geometry = buildMendGeometry(all);
    // Two triangles for each, and for each length of a crack that has a line of its own.
    expect(geometry.index!.count).toBe(
      all.reduce((sum, { along }) => sum + 6 * (along ? along.length - 1 : 1), 0)
    );
    const [a, b, c] = [0, 1, 2].map((i) =>
      new THREE.Vector3().fromBufferAttribute(
        geometry.getAttribute('position') as THREE.BufferAttribute,
        geometry.index!.getX(i)
      )
    );
    expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
  });

  it('breaks no ground under the weighbridge', () => {
    const { centreX, halfWidth, minZ, maxZ, joint, surround } = WEIGHBRIDGE_DECK;
    const round = joint + surround;
    expect(WEIGHED.minX).toBeCloseTo(centreX - halfWidth - round, 6);
    expect(WEIGHED.maxX).toBeCloseTo(centreX + halfWidth + round, 6);
    expect(WEIGHED.minZ).toBeCloseTo(minZ - round, 6);
    expect(WEIGHED.maxZ).toBeCloseTo(maxZ + round, 6);
    setVisualTerm('artD20', 1);
    const { array } = buildMendGeometry(groundMends()).getAttribute('position');
    for (let i = 0; i < array.length; i += 3) {
      const [x, z] = [array[i], array[i + 2]];
      const on = x > WEIGHED.minX && x < WEIGHED.maxX && z > WEIGHED.minZ && z < WEIGHED.maxZ;
      expect(on, `${x}, ${z}`).toBe(false);
    }
  });

  it('fades every mend out inside its own cell of the sheet', () => {
    const data = paintGroundMends();
    const alpha = (x: number, y: number) => data[(y * 1024 + x) * 4 + 3];
    for (let i = 0; i < 1024; i += 1)
      for (const y of [0, 512, 639, 640, 767]) {
        expect(alpha(i, y)).toBeLessThan(24);
      }
    for (let y = 0; y < 768; y += 1)
      for (const x of [0, 1023]) {
        expect(alpha(x, y)).toBeLessThan(24);
      }
  });

  it('gathers litter along edges and leaves the lanes and beds clean', () => {
    setVisualTerm('artD20', 1);
    const at: LooseGround = { amount: 0, leaves: 0, grain: 0, edge: 0 };
    const mean = (points: [number, number][]) =>
      points.reduce((sum, [x, z]) => sum + readLooseGround(x, z, at).amount, 0) / points.length;
    const along = Array.from({ length: 60 }, (_, i) => i * 0.2);
    const kerb = mean(along.map((t) => [12.05, 120 + t]));
    const lane = mean(along.map((t) => [17, 120 + t]));
    expect(kerb).toBeGreaterThan(lane * 5);
    const bed = YARD_BEDS[0];
    expect(readLooseGround((bed.minX + bed.maxX) / 2, (bed.minZ + bed.maxZ) / 2, at).amount).toBe(
      0
    );
    expect(looseGroundHere(0, 0)).toBe(false);
    expect(looseGroundHere(-190, 20)).toBe(false);
  });

  it('strews within its pools, all of it near, and finds the same stones on coming back', () => {
    const [grit, leaves] = pools();
    strewGround(13, 140, grit, leaves);
    const first = [
      grit.count,
      leaves.count,
      ...grit.instanceMatrix.array.slice(0, grit.count * 16),
    ];
    expect(grit.count).toBeGreaterThan(60);
    const place = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < grit.count; i += 1) {
      grit.getMatrixAt(i, matrix);
      place.setFromMatrixPosition(matrix);
      expect(Math.hypot(place.x - 13, place.z - 140)).toBeLessThan(5);
      expect(place.y).toBeLessThan(0);
      expect(matrix.determinant()).toBeGreaterThan(0);
    }
    for (let i = 1; i < 40; i += 1) strewGround(13 - i * 0.4, 140 - i * 0.4, grit, leaves);
    strewGround(13, 140, grit, leaves);
    expect([
      grit.count,
      leaves.count,
      ...grit.instanceMatrix.array.slice(0, grit.count * 16),
    ]).toEqual(first);
    for (const [x, z] of [
      [-9.6, -61],
      [9, -60],
      [-20, 56],
      [-39.8, 55],
    ]) {
      strewGround(x, z, grit, leaves);
      expect(grit.count).toBeLessThan(1400);
      expect(leaves.count).toBeLessThan(LEAF_MOST);
    }
  });

  it('has leaves enough beside the planted beds, where most gather', () => {
    setVisualTerm('artD20', 1);
    const [grit, leaves] = pools();
    let most = 0;
    for (const { minX, maxX, minZ, maxZ } of YARD_BEDS)
      for (let z = minZ; z <= maxZ; z += 3)
        for (const x of [minX - 0.6, maxX + 0.6]) {
          strewGround(x, z, grit, leaves);
          most = Math.max(most, leaves.count);
        }
    expect(most).toBeGreaterThan(300);
    expect(most).toBeLessThan(LEAF_MOST);
  });
});
