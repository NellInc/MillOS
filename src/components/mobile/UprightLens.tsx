import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from 'three';
import { uprightZoom } from './uprightZoom';

/**
 * Keeps the overview wide on a phone held upright. The camera rig owns the
 * field of view and the flights between views, so this works on the zoom over
 * it and gives it back when the phone turns or the player walks. Mounted after
 * CameraController, so a flight's new lens is met in the same frame.
 * Working if every view and flight shows the hall upright, and landscape draws
 * exactly as before.
 */
export function UprightLens(): null {
  const camera = useThree((state) => state.camera);
  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const zoom = uprightZoom(camera.fov, camera.aspect);
    if (Math.abs(camera.zoom - zoom) < 1e-4) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  });
  useEffect(
    () => () => {
      camera.zoom = 1;
      camera.updateProjectionMatrix();
    },
    [camera]
  );
  return null;
}
