import * as THREE from 'three';
import { expect, it } from 'vitest';
import {
  CRATE,
  RIDERS,
  SIEVE,
  TUB,
  wheatCleanerBins,
  wheatCleanerSieve,
  wheatCleanerStand,
  wheatCleanerWheat,
  writeRider,
} from './wheatCleanerShape';

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;

it('is one plain shape from across the hall, and within one batch near by (B24)', () => {
  const [near, far] = [true, false].map((n) => [wheatCleanerStand(n), wheatCleanerSieve(n)]);
  near.push(wheatCleanerBins());
  expect(far.reduce((sum, g) => sum + triangles(g), 0)).toBeLessThan(1600);
  expect(near.reduce((sum, g) => sum + triangles(g), 0)).toBeLessThan(20000);
  for (const g of [...near, ...far])
    expect(Array.from(g.attributes.position.array).every(Number.isFinite)).toBe(true);
});

it('stands on the floor, and lets the wheat run on with the line only', () => {
  const stand = wheatCleanerStand(true);
  expect(stand.boundingBox!.min.y).toBeCloseTo(0, 2);
  const wheat = wheatCleanerWheat();
  const run = wheat.geometry.getAttribute('stockRun');
  const before = Array.from(run.array);
  wheat.run(0);
  expect(Array.from(run.array)).toEqual(before);
  wheat.run(0.3);
  expect(run.getY(0)).toBeGreaterThan(0);
});

it('drops straw in the crate and stones in the tub, from over the wire', () => {
  const at = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  let [inCrate, inTub] = [0, 0];
  for (let gone = 0; gone < 8; gone += 0.003)
    for (const i of [0, 5, RIDERS.straws, RIDERS.straws + 3]) {
      at.setFromMatrixPosition(writeRider(i, gone, matrix));
      // On the wire until past the sieve's end, then down.
      if (at.z < SIEVE.z + SIEVE.half * 0.8) expect(Math.abs(at.x)).toBeLessThan(SIEVE.wide);
      if (at.y > 1.15) continue;
      if (i < RIDERS.straws) {
        if (at.z > CRATE.z - CRATE.deep) inCrate += 1;
      } else if (Math.hypot(at.x - TUB.x, at.z - TUB.z) < TUB.radius) inTub += 1;
    }
  expect(inCrate).toBeGreaterThan(0);
  expect(inTub).toBeGreaterThan(0);
});
