import type { DepthOfFieldEffect } from 'postprocessing';
import { Vector3, type Camera } from 'three';

/**
 * WHAT DEPTH OF FIELD KEEPS SHARP.
 *
 * `nearest` and `range` are metres. The focus is never nearer than `nearest`, and is there
 * when the view turns round nothing: on foot and in a seat. What is `range` before or behind
 * it gets all of `softness`, the blur's radius in pixels on a picture 1080 lines high.
 *
 * The range is long because the mill's front stands 45 m before the point the overview turns
 * round, and the library draws whatever is blurred by a pixel or more from a picture 480
 * lines high. So the mill, the hall or the village is sharp and the country behind it soft.
 *
 * Until 26 December 2026 the numbers were 0.02, 0.15 and 0.2. The library takes them for
 * 2 cm, 15 cm and a fifth of a pixel, so everything near and far was out of focus alike.
 */
export const FOCUS = { nearest: 12, range: 200, softness: 3 } as const;

const ahead = new Vector3();
const toTarget = new Vector3();

/**
 * From the air the focus is on what the view turns round. The opening film flies past that
 * point, so how far off it is is taken along the line of sight, and the focus glides.
 */
export function holdFocus(
  focus: DepthOfFieldEffect | null,
  camera: Camera,
  controls: unknown
): void {
  if (!focus) return;
  const target = (controls as { target?: Vector3 } | null)?.target;
  const far = target
    ? toTarget.subVectors(target, camera.position).dot(camera.getWorldDirection(ahead))
    : 0;
  focus.cocMaterial.focusDistance = Math.max(far, FOCUS.nearest);
  focus.bokehScale = (FOCUS.softness * focus.resolution.baseHeight) / 1080;
}
