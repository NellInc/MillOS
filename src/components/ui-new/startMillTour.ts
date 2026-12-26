import { useCameraStore } from '../CameraController';
import { cueMillShot } from '../millTourPath';

/** Starts the valley tour at its first shot, for Settings and the More menu. It cannot start on foot: the caller says so. */
export function startMillTour(reducedMotion: boolean): void {
  useCameraStore.getState().cancelAnimation();
  cueMillShot(0, !reducedMotion);
}
