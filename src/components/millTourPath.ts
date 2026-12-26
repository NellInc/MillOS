import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { create } from 'zustand';
import { SITE_LAYOUT } from '../constants/siteLayout';
import { artOn } from '../runtime/artSwitches';

// Separate takes, never a spline through intervening walls. Each truck is
// measured in metres along the local horizontal camera axis.
const views = SITE_LAYOUT.cameras;
/** Over the crop to the windmill and the hall: the view the opening film ends on. */
const WHEAT = {
  name: 'wheat',
  view: { position: [74.5, 3.3, 178.5], target: [58, 7.5, 115] },
  truck: 3,
  push: 2,
  fov: 38,
} as const;
export const MILL_SHOTS = [
  ...(artOn('F1') ? [WHEAT] : []), // ART F1: always, when F1 is on for good
  { name: 'hall', view: views.interior, truck: 4, push: 3, fov: 51 },
  {
    name: 'mills',
    // Track the front of R.M. 101 from the aisle beside the operator.
    view: { position: [-19.9, 2.25, 35.8], target: [-24, 1.55, 30] },
    truck: -1.75,
    push: 1.2,
    fov: 37,
  },
  { name: 'square', view: views.square, truck: 2.5, push: 1.4, fov: 47 },
  { name: 'meadow', view: views.paddock, truck: -2.4, push: 1.5, fov: 38 },
  {
    name: 'lake',
    view: { position: [110, 2.5, 112], target: [121, 1.6, 123] },
    truck: 2.8,
    push: 1.2,
    fov: 43,
  },
  { name: 'castle', view: views.castle, truck: -15, push: 8, fov: 33 },
] as const;
export const SHOT_SECONDS = 8;

interface TourState {
  shot: number;
  playing: boolean;
  start: number;
  lens: boolean;
}

// The playhead belongs to this viewing only. No saved camera or tier changes.
export const useMillTour = create<TourState>(() => ({
  shot: -1,
  playing: false,
  start: 0,
  lens: true,
}));
export function cueMillShot(shot: number, playing: boolean, start = 0, lens = true) {
  const valid = Number.isInteger(shot) && shot >= 0 && shot < MILL_SHOTS.length;
  useMillTour.setState({
    shot: valid ? shot : -1,
    playing: valid && playing,
    start: Number.isFinite(start) ? Math.max(0, Math.min(SHOT_SECONDS, start)) : 0,
    lens,
  });
}

export const tourShutter = new Matrix4();
export const tourFocus = { value: 1 };
const target = new Vector3();
const forward = new Vector3();
const right = new Vector3();

export function frameMillShot(camera: PerspectiveCamera, index: number, seconds: number) {
  const { view, truck, push, fov } = MILL_SHOTS[index];
  const t = Math.max(0, Math.min(seconds / SHOT_SECONDS, 1));
  const eased = t * t * (3 - 2 * t);
  target.fromArray(view.target);
  camera.position.fromArray(view.position);
  forward.subVectors(target, camera.position).normalize();
  right.set(-forward.z, 0, forward.x).normalize();
  camera.position
    .addScaledVector(right, truck * (eased - 0.5))
    .addScaledVector(forward, push * eased);
  camera.lookAt(target);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera.position.distanceTo(target);
}

// Sample an actual 180-degree shutter at 24 fps, independent of frame rate.
// The exposure never crosses an edit or borrows a previous gameplay frame.
const previous = new PerspectiveCamera();
export function exposeMillShot(
  camera: PerspectiveCamera,
  index: number,
  time: number,
  moving: boolean
) {
  tourFocus.value = frameMillShot(camera, index, time);
  previous.aspect = camera.aspect;
  previous.near = camera.near;
  previous.far = camera.far;
  previous.zoom = camera.zoom;
  frameMillShot(previous, index, Math.max(0, time - (moving ? 1 / 48 : 0)));
  tourShutter
    .multiplyMatrices(previous.projectionMatrix, previous.matrixWorldInverse)
    .multiply(camera.matrixWorld)
    .multiply(camera.projectionMatrixInverse);
}
