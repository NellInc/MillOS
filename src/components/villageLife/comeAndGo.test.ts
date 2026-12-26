// Nobody comes or goes before the eyes of whoever stands near (endLife).
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createComings } from './comeAndGo';

function looking(away: number, at: boolean) {
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 500);
  camera.position.set(0, 1.7, away);
  camera.lookAt(0, 1, at ? 0 : away * 2);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
}
const comings = () => {
  const comes = createComings(new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.2));
  comes(true, 12, looking(10, true), true);
  return comes;
};

it('stays while a player nearby looks on, however late it gets', () => {
  const comes = comings();
  expect(comes(false, 17, looking(10, true), false)).toBe(true);
  expect(comes(false, 23, looking(10, true), false)).toBe(true);
  expect(comes(false, 23, looking(10, false), false)).toBe(false);
});

it('leaves a view of the whole village half an hour late', () => {
  const comes = comings();
  expect(comes(false, 17, looking(85, true), false)).toBe(true);
  expect(comes(false, 17.4, looking(85, true), false)).toBe(true);
  expect(comes(false, 17.6, looking(85, true), false)).toBe(false);
});

it('is there at once when the clock is put to another hour', () => {
  const comes = comings();
  expect(comes(false, 22, looking(10, true), true)).toBe(false);
  expect(comes(true, 12, looking(10, true), true)).toBe(true);
});
