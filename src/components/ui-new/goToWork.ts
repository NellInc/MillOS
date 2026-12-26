import { workGoal, workSight } from '../../chronicle/workSites';
import { useUIStore } from '../../stores/uiStore';
import { dispatchFocusMachine, dispatchWalkTo } from '../../utils/millosNavigation';
import { useCameraStore } from '../CameraController';

/**
 * Take the player to a finished work. In the overview the camera flies to its
 * machine, as Inspect does, or to its place. On foot the player stays where
 * they are and the walk's directions lead there.
 */
export function goToWork(id: string): void {
  const sight = workSight(id);
  if (!sight) return;
  if (useUIStore.getState().fpsMode) {
    dispatchWalkTo(workGoal(id));
    // The line goes with the press; without this the walk's keys go nowhere.
    document
      .querySelector<HTMLCanvasElement>('canvas[data-millos-fps-entry="true"]')
      ?.focus({ preventScroll: true });
  } else if ('machine' in sight) dispatchFocusMachine(sight.machine);
  else useCameraStore.getState().focusOn([...sight.view.position], [...sight.view.target]);
}
