import * as THREE from 'three';
import { expect, it } from 'vitest';
import { disturbance, updateTide } from './WaterDisturbance';

it('reconstructs bird rings and aerated landing from a held water clock without history dependence', () => {
  const image = () => new Uint8Array(disturbance.image.data as Uint8Array);
  updateTide(5);
  const first = image();
  const version = disturbance.version;
  updateTide(5.001);
  expect(disturbance.version).toBe(version);
  const counts = [0, 0, 0, 0],
    foam = [0, 0, 0, 0];
  for (let z = 0; z < 256; z++)
    for (let x = 0; x < 256; x++) {
      const i = (z * 256 + x) * 4,
        j = (x >> 7) + 2 * (z >> 7);
      if (first[i] !== 128 || first[i + 1] !== 128) counts[j]++;
      if (first[i + 2]) foam[j]++;
    }
  expect(Math.min(...counts)).toBeGreaterThan(25);
  expect(foam.slice(0, 3)).toEqual([0, 0, 0]);
  expect(foam[3]).toBeGreaterThan(50);
  updateTide(9, new THREE.Vector3(0, 100, 0));
  expect(disturbance.version).toBe(version);
  updateTide(9);
  expect(first.some((v, i) => v !== disturbance.image.data[i])).toBe(true);
  updateTide(5);
  expect(first.every((v, i) => v === disturbance.image.data[i])).toBe(true);
});
