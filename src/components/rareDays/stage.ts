/**
 * The scenery of a rare day comes and goes while nobody is looking (art E18): out of
 * the picture, or so far off that it is a few pixels. A jump of the clock, a game that
 * has just been opened and a picture page put it there at once.
 */
import * as THREE from 'three';
import { rareDayIsHeld } from '../../runtime/rareDay';

const view = new THREE.Frustum();
const seen = new THREE.Matrix4();
const eye = new THREE.Vector3();

export interface Stage {
  readonly shown: boolean;
  step(wanted: boolean, camera: THREE.Camera, cut: boolean): boolean;
}

/** `place` may be moved between steps; `far` is where a change can no longer be seen. */
export function createStage(place: THREE.Sphere, far: number): Stage {
  let shown = false;
  let opened = false;
  return {
    get shown() {
      return shown;
    },
    step(wanted, camera, cut) {
      if (wanted === shown) {
        opened = true;
        return shown;
      }
      if (opened && !cut && !rareDayIsHeld()) {
        camera.getWorldPosition(eye);
        seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        view.setFromProjectionMatrix(seen, camera.coordinateSystem, camera.reversedDepth);
        if (eye.distanceTo(place.center) < far + place.radius && view.intersectsSphere(place))
          return shown;
      }
      opened = true;
      shown = wanted;
      return shown;
    },
  };
}
