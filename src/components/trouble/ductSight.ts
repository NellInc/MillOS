import { artOn } from '../../runtime/artSwitches';
import { useChronicleStore } from '../../stores/chronicleStore';
import type { CrisisState } from '../../stores/gameSimulationStore';
import { fireStage, SEAT } from './smoulder';

const DUCT_FIRE = artOn('B7') && artOn('B21');

/**
 * Where to look while the duct burns under the roof (B7), or null while it does not. The
 * plant's stop for it names no machine, so the people in the hall looked at the nearest one.
 */
export function ductFireInSight(crisis: Pick<CrisisState, 'active' | 'type'>): typeof SEAT | null {
  if (!DUCT_FIRE || !crisis.active) return null;
  return fireStage(useChronicleStore.getState().chronicle.fire, crisis) === 'none' ? null : SEAT;
}
