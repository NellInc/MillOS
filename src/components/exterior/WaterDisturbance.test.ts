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
  const size = disturbance.image.width,
    side = size / 2;
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const i = (z * size + x) * 4,
        j = Math.floor(x / side) + 2 * Math.floor(z / side);
      if (first[i] !== 128 || first[i + 1] !== 128) counts[j]++;
      if (first[i + 2]) foam[j]++;
    }
  expect(Math.min(...counts)).toBeGreaterThan(25);
  // The light on the crests of a swimming bird's V lies in the same channel (art entry A17).
  // The pair on the east pond rests at this hour (G5): rings, but no V.
  expect(Math.max(...foam.slice(0, 3))).toBeGreaterThan(0);
  expect(foam[3]).toBeGreaterThan(50);
  updateTide(9, new THREE.Vector3(0, 100, 0));
  expect(disturbance.version).toBe(version);
  updateTide(9);
  expect(first.some((v, i) => v !== disturbance.image.data[i])).toBe(true);
  updateTide(5);
  expect(first.every((v, i) => v === disturbance.image.data[i])).toBe(true);
});

it('works out no water behind the viewer, and has it right again on the frame it comes into view', () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const look = (x: number, z: number) => {
    camera.position.set(128, 1.7, 145);
    camera.lookAt(x, 1.7, z);
    camera.updateMatrixWorld();
  };
  updateTide(30, camera.position.clone().set(128, 1.7, 145));
  const right = new Uint8Array(disturbance.image.data as Uint8Array);
  updateTide(20);
  const { version } = disturbance;
  // At the lake's own birds, 20 m off, with the back to them.
  look(128, 300);
  updateTide(30, camera.position, camera);
  expect(disturbance.version).toBe(version);
  look(128, 125);
  updateTide(30, camera.position, camera);
  const now = disturbance.image.data as Uint8Array;
  expect(right.every((v, i) => v === now[i])).toBe(true);
});
