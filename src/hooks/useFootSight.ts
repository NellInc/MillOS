import { useEffect } from 'react';
import { PerspectiveCamera, type Camera } from 'three';
import { SEAT_SIGHT_NEAR } from '../constants/forkliftSeatView';
import { FOOT_SIGHT_NEAR } from '../constants/renderLayers';
import { useArtSwitch } from '../runtime/useArtSwitch';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';

/**
 * Eyes, not a crane: on foot, in a cab and on the 42 the view begins 20 cm
 * from the eye (A20). The orbit camera's 80 cm cut open whatever a visitor bent
 * down to look at: a hen, a frog, a colleague's face. In a forklift's seat it
 * begins closer still (D2), or it cuts the guard's posts and the driver's arms.
 *
 * Call it after the walk's own spawn effect. Effects are undone in the order
 * they were made, so the lift has already given its near plane back when this
 * one gives the orbit camera its own.
 *
 * Working if the orbit view always has `CAMERA_DEPTH.near` again, however the
 * walk ended (useFootSight.test.tsx).
 */
export function useFootSight(camera: Camera): void {
  const on = useArtSwitch('A20');
  // ART D2: the switch goes when D2 is on for good
  const nearerInSeat = useArtSwitch('D2');
  useEffect(() => {
    if (!on || !(camera instanceof PerspectiveCamera)) return;
    const orbitNear = camera.near;
    const seated = () => useForkliftDriveStore.getState().drivenId !== null;
    const look = (inSeat: boolean) => {
      const near = nearerInSeat && inSeat ? SEAT_SIGHT_NEAR : FOOT_SIGHT_NEAR;
      camera.near = Math.min(orbitNear, near);
      camera.updateProjectionMatrix();
    };
    let sat = seated();
    look(sat);
    // Followed here and not by a hook: taking the seat must not draw the whole walk again.
    const stop = useForkliftDriveStore.subscribe(() => {
      if (seated() !== sat) look((sat = !sat));
    });
    return () => {
      stop();
      camera.near = orbitNear;
      camera.updateProjectionMatrix();
    };
  }, [on, nearerInSeat, camera]);
}
