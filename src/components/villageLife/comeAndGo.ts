/**
 * Somebody comes out, or goes home, while nobody is looking (`rareDays/stage.ts`). In a
 * view of the whole village that would be never, so whoever is half an hour late there
 * and only a few pixels tall goes all the same.
 */
import * as THREE from 'three';
import { createStage } from '../rareDays/stage';

/** Within this a change would be noticed, and so nobody makes one in the picture. */
const SEEN = 150;
const SMALL = 62;
const LATE = 0.5;
const eye = new THREE.Vector3();

export function createComings(place: THREE.Sphere) {
  const stage = createStage(place, SEEN);
  let due = NaN;
  return (wanted: boolean, hour: number, camera: THREE.Camera, cut: boolean): boolean => {
    if (wanted !== stage.shown && !(hour >= due)) due = hour;
    const late = hour - due > LATE && camera.getWorldPosition(eye).distanceTo(place.center) > SMALL;
    const shown = stage.step(wanted, camera, cut || late);
    if (shown === wanted) due = NaN;
    return shown;
  };
}
