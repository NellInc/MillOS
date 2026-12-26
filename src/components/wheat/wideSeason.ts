/**
 * The year as the wide fields show it (E7). Nobody is seen to cut them or to sow
 * them, so gold turning to stubble, and furrows to a seed bed, wait until no
 * camera has a field in view. Somebody who never looks away sees the change come
 * over the field little by little. Any other change comes at once.
 */
import * as THREE from 'three';
import { VALLEY_YEAR, valleyYears } from '../../runtime/valleyYear';
import {
  createValleySeason,
  sampleValleySeason,
  WHEAT_STARTS,
  type ValleySeason,
  type WheatState,
} from '../../simulation/valleySeason';
import { wideFieldEdges } from './wideFields';

/** The two changes that take no time, by the state they leave. */
const SUDDEN: Partial<Record<WheatState, WheatState>> = { gold: 'stubble', ploughed: 'green' };
/** Share of the year that one of them waits at most: some four hours of 72. */
export const PATIENCE = 0.06;
/** And the share in which it then comes before their eyes: most of an hour. */
export const BEFORE_THE_EYE = 0.012;

export interface WideYear extends ValleySeason {
  /** How much of a sudden change shows already, 0 to 1, while the old state is still named. */
  turned: number;
}
export type WideSeason = (camera: THREE.Camera) => Readonly<WideYear>;

/** For a frame loop: returns one shared object, and does no work while the clock stands. */
export function createWideSeason(
  years: () => number = valleyYears,
  pinned: () => boolean = () => VALLEY_YEAR.value >= 0
): WideSeason {
  const shown: WideYear = { ...createValleySeason(), turned: 0 },
    next = createValleySeason();
  let at = NaN;
  // From under the lawn to well over the ears, on the slope of the furthest field.
  const boxes = wideFieldEdges().map(
    ({ bounds: { minX, maxX, minZ, maxZ } }) =>
      new THREE.Box3(new THREE.Vector3(minX, -4, minZ), new THREE.Vector3(maxX, 14, maxZ))
  );
  const frustum = new THREE.Frustum(),
    view = new THREE.Matrix4();
  const seen = (camera: THREE.Camera) => {
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(view, camera.coordinateSystem, camera.reversedDepth);
    for (const box of boxes) if (frustum.intersectsBox(box)) return true;
    return false;
  };
  return (camera) => {
    const now = years();
    if (now === at) return shown;
    if (!Number.isNaN(at) && !pinned()) {
      const { position, wheat } = sampleValleySeason(now, next);
      const late = (position - WHEAT_STARTS[wheat.state] - PATIENCE) / BEFORE_THE_EYE;
      if (wheat.state === SUDDEN[shown.wheat.state] && late < 1 && seen(camera)) {
        shown.turned = Math.max(0, late);
        // Down to the height of stubble; or up out of nothing.
        shown.wheat.height =
          shown.wheat.state === 'gold' ? 1 - 0.85 * shown.turned : wheat.height * shown.turned;
        return shown;
      }
    }
    at = now;
    shown.turned = 0;
    sampleValleySeason(now, shown);
    return shown;
  };
}
