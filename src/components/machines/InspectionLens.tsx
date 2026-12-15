import { useEffect, useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { PerspectiveCamera } from 'three';
import { useCameraStore } from '../CameraController';
import { borrowInspectionLens, type MachineInspectionCameraPose } from './machineInspectionCamera';

// Farm models can resolve their world transform only after the group is mounted.
type Framing = MachineInspectionCameraPose | (() => MachineInspectionCameraPose | null);
const resolve = (pose: Framing) => (typeof pose === 'function' ? pose() : pose);

function WalkingLens({ pose }: { pose: Framing }) {
  const {
    camera,
    size: { width, height },
  } = useThree();
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || width <= 0 || height <= 0) return;
    const framing = resolve(pose);
    if (framing) return borrowInspectionLens(camera, framing, width, height);
  }, [camera, pose, width, height]);
  return null;
}

/** A walk returns the borrowed eye directly. It must never queue an orbit flight. */
export function InspectionLens({ pose, fromWalk }: { pose: Framing; fromWalk: boolean }) {
  useEffect(() => {
    if (fromWalk) return;
    const framing = resolve(pose);
    if (!framing) return;
    const { eye, target, fov } = framing;
    useCameraStore.getState().focusOn(eye, target);
    useCameraStore.setState({ targetFov: fov });
    const owned = useCameraStore.getState().targetPosition;
    // A newer preset or a flight the player started owns its own target.
    return () => {
      useCameraStore.getState().releaseFocus(owned);
    };
  }, [fromWalk, pose]);
  return fromWalk ? <WalkingLens pose={pose} /> : null;
}
